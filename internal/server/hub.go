package server

import (
	"encoding/json"
	"errors"
	"fmt"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/gorilla/websocket"
)

type RoomEvent struct {
	ID   string `json:"id"`
	Text string `json:"text"`
	At   int64  `json:"at"`
}

type MemberSnapshot struct {
	ID        int64  `json:"id"`
	Username  string `json:"username"`
	Nickname  string `json:"nickname"`
	Avatar    string `json:"avatar"`
	Bio       string `json:"bio,omitempty"`
	Role      string `json:"role"`
	Score     int    `json:"score"`
	Online    bool   `json:"online"`
	FlagColor string `json:"flagColor"`
}

type RoomSnapshot struct {
	Code        string             `json:"code"`
	Host        int64              `json:"host"`
	ReviveLimit int                `json:"reviveLimit"`
	Game        PublicGameView     `json:"game"`
	Events      []RoomEvent        `json:"events"`
	Voice       []VoiceParticipant `json:"voice"`
	Members     []MemberSnapshot   `json:"members"`
}

type AdminRoomRow struct {
	Code       string `json:"code"`
	Host       string `json:"host"`
	HostAvatar string `json:"hostAvatar,omitempty"`
	Level      string `json:"level"`
	Status     string `json:"status"`
	Members    int    `json:"members"`
	Round      int    `json:"round"`
}

type roomMember struct {
	User      User
	Score     int
	FlagColor string
	Clients   map[*Client]struct{}
	OfflineAt *time.Time
}

type Room struct {
	ID           string
	Code         string
	Host         int64
	ReviveLimit  int
	Game         *Game
	Contributors map[int64]bool
	Members      map[int64]*roomMember
	Events       []RoomEvent
	UpdatedAt    time.Time
}

type wsInbound struct {
	ID    string          `json:"id,omitempty"`
	Event string          `json:"event"`
	Data  json.RawMessage `json:"data,omitempty"`
}

type wsOutbound struct {
	Ack   string `json:"ack,omitempty"`
	Event string `json:"event,omitempty"`
	OK    bool   `json:"ok,omitempty"`
	Error string `json:"error,omitempty"`
	Data  any    `json:"data,omitempty"`
}

type Client struct {
	hub     *Hub
	conn    *websocket.Conn
	send    chan []byte
	mu      sync.RWMutex
	token   string
	user    *User
	room    string
	voiceID string
	closed  bool
}

func (c *Client) sendJSON(msg wsOutbound) {
	raw, err := json.Marshal(msg)
	if err != nil {
		return
	}
	c.mu.RLock()
	closed := c.closed
	c.mu.RUnlock()
	if closed {
		return
	}
	select {
	case c.send <- raw:
	default:
	}
}

func (c *Client) close() {
	c.mu.Lock()
	if c.closed {
		c.mu.Unlock()
		return
	}
	c.closed = true
	close(c.send)
	c.mu.Unlock()
	_ = c.conn.Close()
}

type Hub struct {
	store   *Store
	limiter *RateLimiter

	mu         sync.Mutex
	clients    map[*Client]struct{}
	rooms      map[string]*Room
	membership map[int64]string
	voice      map[string]*voiceEntry
}

func NewHub(store *Store, limiter *RateLimiter) *Hub {
	return &Hub{
		store:      store,
		limiter:    limiter,
		clients:    make(map[*Client]struct{}),
		rooms:      make(map[string]*Room),
		membership: make(map[int64]string),
		voice:      make(map[string]*voiceEntry),
	}
}

func (h *Hub) ServeClient(conn *websocket.Conn, initialToken string) {
	conn.SetReadLimit(16384)
	client := &Client{
		hub:   h,
		conn:  conn,
		send:  make(chan []byte, 64),
		token: initialToken,
	}

	// Authenticate immediately if cookie/token already provided.
	if initialToken != "" {
		if user := h.store.UserByToken(initialToken); user != nil {
			h.attachAuthenticatedClient(client, user, initialToken)
		}
	}

	go h.writePump(client)
	h.readPump(client)
}

func (h *Hub) attachAuthenticatedClient(c *Client, user *User, token string) {
	h.mu.Lock()
	c.token = token
	c.user = user
	h.clients[c] = struct{}{}
	code := h.membership[user.ID]
	room := h.rooms[code]
	if room != nil {
		_ = h.joinLocked(c, room)
	} else {
		c.room = ""
		c.sendJSON(wsOutbound{Event: "left"})
		c.sendJSON(wsOutbound{Event: "rooms", Data: h.publicRoomsLocked()})
	}
	h.mu.Unlock()
}

func (h *Hub) writePump(c *Client) {
	ticker := time.NewTicker(25 * time.Second)
	defer func() {
		ticker.Stop()
		_ = c.conn.Close()
	}()
	for {
		select {
		case msg, ok := <-c.send:
			_ = c.conn.SetWriteDeadline(time.Now().Add(10 * time.Second))
			if !ok {
				_ = c.conn.WriteMessage(websocket.CloseMessage, []byte{})
				return
			}
			if err := c.conn.WriteMessage(websocket.TextMessage, msg); err != nil {
				return
			}
		case <-ticker.C:
			_ = c.conn.SetWriteDeadline(time.Now().Add(10 * time.Second))
			if err := c.conn.WriteMessage(websocket.PingMessage, nil); err != nil {
				return
			}
		}
	}
}

func (h *Hub) readPump(c *Client) {
	defer func() {
		h.onDisconnect(c)
		c.close()
	}()
	_ = c.conn.SetReadDeadline(time.Now().Add(65 * time.Second))
	c.conn.SetPongHandler(func(string) error {
		_ = c.conn.SetReadDeadline(time.Now().Add(65 * time.Second))
		return nil
	})
	for {
		_, payload, err := c.conn.ReadMessage()
		if err != nil {
			return
		}
		_ = c.conn.SetReadDeadline(time.Now().Add(65 * time.Second))
		var msg wsInbound
		if err := json.Unmarshal(payload, &msg); err != nil {
			continue
		}
		h.handleMessage(c, msg)
	}
}

func (h *Hub) handleMessage(c *Client, msg wsInbound) {
	reply := func(data any, err error) {
		if msg.ID == "" {
			return
		}
		if err != nil {
			c.sendJSON(wsOutbound{Ack: msg.ID, OK: false, Error: err.Error()})
			return
		}
		c.sendJSON(wsOutbound{Ack: msg.ID, OK: true, Data: data})
	}

	if msg.Event == "ping" {
		reply(map[string]any{"ts": time.Now().UnixMilli()}, nil)
		return
	}

	if msg.Event == "auth" {
		var req struct {
			Token string `json:"token"`
		}
		_ = json.Unmarshal(msg.Data, &req)
		tok := strings.TrimSpace(req.Token)
		if tok == "" {
			tok = c.token
		}
		user := h.store.UserByToken(tok)
		if user == nil {
			reply(nil, errors.New("请先登录"))
			c.close()
			return
		}
		h.attachAuthenticatedClient(c, user, tok)
		reply(map[string]any{"user": h.store.OwnProfile(user)}, nil)
		return
	}

	// Revalidate session against DB on every action.
	actor := h.store.UserByToken(c.token)
	if actor == nil {
		h.mu.Lock()
		h.removeVoiceClientLocked(c, "登录已失效，语音已关闭")
		h.mu.Unlock()
		reply(nil, errors.New("登录已过期，请重新登录"))
		c.close()
		return
	}

	// Voice events have their own rate limits & rules.
	if strings.HasPrefix(msg.Event, "voice:") {
		h.handleVoiceMessage(c, actor, msg, reply)
		return
	}

	if h.store.GetSettings().Maintenance && actor.Role != "admin" && msg.Event != "leave" {
		reply(nil, errors.New("系统维护中，请稍后再玩"))
		return
	}
	if !h.limiter.Allow(fmt.Sprintf("play:%d", actor.ID), 80, 10*time.Second) {
		reply(nil, errors.New("操作太快，请稍候"))
		return
	}

	switch msg.Event {
	case "create":
		var req struct {
			Level string `json:"level"`
		}
		_ = json.Unmarshal(msg.Data, &req)
		if req.Level == "" {
			req.Level = h.store.GetSettings().DefaultLevel
		}
		game, err := CreateGame(req.Level, 1)
		if err != nil {
			reply(nil, err)
			return
		}
		h.mu.Lock()
		c.user = actor
		if len(h.rooms) >= h.store.GetSettings().MaxRooms {
			h.mu.Unlock()
			reply(nil, errors.New("房间数量已达上限"))
			return
		}
		h.detachUserLocked(actor.ID)
		var code string
		for {
			code, err = RandomCode(6)
			if err != nil {
				h.mu.Unlock()
				reply(nil, err)
				return
			}
			if _, exists := h.rooms[code]; !exists {
				break
			}
		}
		roomID, _ := RandomHex(16)
		game.MaxRevives = 1
		room := &Room{
			ID:           roomID,
			Code:         code,
			Host:         actor.ID,
			ReviveLimit:  1,
			Game:         game,
			Contributors: make(map[int64]bool),
			Members:      make(map[int64]*roomMember),
			Events:       make([]RoomEvent, 0, 30),
			UpdatedAt:    time.Now(),
		}
		h.rooms[code] = room
		err = h.joinLocked(c, room)
		h.mu.Unlock()
		if err != nil {
			reply(nil, err)
			return
		}
		reply(map[string]any{"code": code}, nil)

	case "join":
		var req struct {
			Code string `json:"code"`
		}
		_ = json.Unmarshal(msg.Data, &req)
		code := strings.ToUpper(strings.TrimSpace(req.Code))
		if code == "" {
			reply(nil, errors.New("请输入房间码"))
			return
		}
		h.mu.Lock()
		c.user = actor
		room := h.rooms[code]
		if room == nil {
			h.mu.Unlock()
			reply(nil, errors.New("房间不存在或已关闭"))
			return
		}
		err := h.joinLocked(c, room)
		h.mu.Unlock()
		reply(map[string]any{"code": code}, err)

	case "leave":
		h.mu.Lock()
		h.detachUserLocked(actor.ID)
		h.mu.Unlock()
		reply(map[string]any{"ok": true}, nil)

	case "action":
		var req struct {
			Type  string `json:"type"`
			Index int    `json:"index"`
			Round int    `json:"round"`
		}
		if err := json.Unmarshal(msg.Data, &req); err != nil {
			reply(nil, errors.New("无效的操作"))
			return
		}
		h.mu.Lock()
		code := h.membership[actor.ID]
		room := h.rooms[code]
		if room == nil {
			h.mu.Unlock()
			reply(nil, errors.New("请先加入房间"))
			return
		}
		if req.Round != room.Game.Round {
			h.mu.Unlock()
			reply(nil, errors.New("棋盘已更新，请重试"))
			return
		}
		memberColor := DefaultFlagColor()
		if m := room.Members[actor.ID]; m != nil && ValidFlagColor(m.FlagColor) {
			memberColor = m.FlagColor
		}
		res, err := room.Game.ActBy(req.Type, req.Index, actor.ID, memberColor)
		if err != nil {
			h.mu.Unlock()
			reply(nil, err)
			return
		}
		sound := ""
		if res != nil {
			room.Contributors[actor.ID] = true
			if m := room.Members[actor.ID]; m != nil {
				m.Score += res.Opened
			}
			if res.Revived {
				remaining := room.Game.MaxRevives - room.Game.RevivesUsed
				if remaining < 0 {
					remaining = 0
				}
				room.Game.LastRevive = &ReviveNotice{
					By:        actor.DisplayName(),
					Used:      room.Game.RevivesUsed,
					Max:       room.Game.MaxRevives,
					Remaining: remaining,
					At:        time.Now().UnixMilli(),
				}
			}
			h.addEventLocked(room, fmt.Sprintf("%s %s", actor.DisplayName(), res.Text))
			if room.Game.Status == "won" || room.Game.Status == "lost" {
				scores := make(map[int64]int, len(room.Members))
				for uid, m := range room.Members {
					scores[uid] = m.Score
				}
				contribs := make(map[int64]bool, len(room.Contributors))
				for uid, v := range room.Contributors {
					contribs[uid] = v
				}
				h.store.RecordRound(room.ID, room.Game, scores, contribs)
			}
			if room.Game.Status == "won" {
				h.addEventLocked(room, "所有安全格已揭开，合作胜利！")
			}
			sound = res.Sound
			h.broadcastRoomLocked(room)
		}
		h.mu.Unlock()
		if sound != "" {
			reply(map[string]any{"sound": sound}, nil)
		} else {
			reply(map[string]any{"sound": nil}, nil)
		}

	case "flag_color":
		var req struct {
			Color string `json:"color"`
		}
		if err := json.Unmarshal(msg.Data, &req); err != nil {
			reply(nil, errors.New("无效的旗子颜色"))
			return
		}
		color := strings.TrimSpace(req.Color)
		if !ValidFlagColor(color) {
			reply(nil, errors.New("请选择有效的旗子颜色"))
			return
		}
		h.mu.Lock()
		code := h.membership[actor.ID]
		room := h.rooms[code]
		if room == nil || room.Members[actor.ID] == nil {
			h.mu.Unlock()
			reply(nil, errors.New("请先加入房间"))
			return
		}
		member := room.Members[actor.ID]
		for uid, other := range room.Members {
			if uid != actor.ID && other.FlagColor == color {
				h.mu.Unlock()
				reply(nil, fmt.Errorf("该旗子颜色已被 %s 使用", other.User.DisplayName()))
				return
			}
		}
		changed := member.FlagColor != color
		member.FlagColor = color
		member.User.FlagColor = color
		for cl := range h.clients {
			if cl.user != nil && cl.user.ID == actor.ID {
				cl.user.FlagColor = color
			}
		}
		if changed {
			room.Game.UpdatePlayerFlagColor(actor.ID, color)
			h.addEventLocked(room, fmt.Sprintf("%s 将旗子颜色设为%s", actor.DisplayName(), FlagColorName(color)))
			h.broadcastRoomLocked(room)
		}
		h.mu.Unlock()
		_ = h.store.SetUserFlagColor(actor.ID, color)
		reply(map[string]any{"color": color}, nil)

	case "revive_limit":
		var req struct {
			Count int `json:"count"`
		}
		if err := json.Unmarshal(msg.Data, &req); err != nil {
			reply(nil, errors.New("无效的复活次数"))
			return
		}
		h.mu.Lock()
		code := h.membership[actor.ID]
		room := h.rooms[code]
		if room == nil {
			h.mu.Unlock()
			reply(nil, errors.New("请先加入房间"))
			return
		}
		if room.Host != actor.ID {
			h.mu.Unlock()
			reply(nil, errors.New("只有房主可以设置复活次数"))
			return
		}
		maxAllowed := len(room.Members)
		if req.Count < 0 {
			h.mu.Unlock()
			reply(nil, errors.New("复活次数不能小于 0"))
			return
		}
		if req.Count > maxAllowed {
			h.mu.Unlock()
			reply(nil, fmt.Errorf("复活次数不能超过当前房间人数（%d 人）", maxAllowed))
			return
		}
		changed := room.ReviveLimit != req.Count || room.Game.MaxRevives != req.Count
		room.ReviveLimit = req.Count
		room.Game.MaxRevives = req.Count
		if changed {
			h.addEventLocked(room, fmt.Sprintf("%s 将可复活次数设为 %d 次", actor.DisplayName(), req.Count))
			h.broadcastRoomLocked(room)
		}
		h.mu.Unlock()
		reply(map[string]any{"count": req.Count}, nil)

	case "restart":
		var req struct {
			Level string `json:"level"`
		}
		_ = json.Unmarshal(msg.Data, &req)
		h.mu.Lock()
		code := h.membership[actor.ID]
		room := h.rooms[code]
		if room == nil {
			h.mu.Unlock()
			reply(nil, errors.New("请先加入房间"))
			return
		}
		if room.Host != actor.ID {
			h.mu.Unlock()
			reply(nil, errors.New("只有房主可以开始新一局"))
			return
		}
		lvl := req.Level
		if lvl == "" {
			lvl = room.Game.Level
		}
		nextGame, err := CreateGame(lvl, room.Game.Round+1)
		if err != nil {
			h.mu.Unlock()
			reply(nil, err)
			return
		}
		if room.ReviveLimit > len(room.Members) {
			room.ReviveLimit = len(room.Members)
		}
		if room.ReviveLimit < 0 {
			room.ReviveLimit = 0
		}
		nextGame.MaxRevives = room.ReviveLimit
		room.Game = nextGame
		room.Contributors = make(map[int64]bool)
		for _, m := range room.Members {
			m.Score = 0
		}
		h.addEventLocked(room, fmt.Sprintf("%s 开始了新一局 · %s", actor.DisplayName(), nextGame.Name))
		h.broadcastRoomLocked(room)
		h.mu.Unlock()
		reply(map[string]any{"ok": true}, nil)

	default:
		reply(nil, errors.New("未知事件"))
	}
}

func (h *Hub) handleVoiceMessage(c *Client, actor *User, msg wsInbound, reply func(any, error)) {
	isSignal := msg.Event == "voice:signal"
	if msg.Event != "voice:leave" {
		key := fmt.Sprintf("voice-control:%d", actor.ID)
		max := 40
		if isSignal {
			key = fmt.Sprintf("voice-signal:%d", actor.ID)
			max = 400
		}
		if !h.limiter.Allow(key, max, 10*time.Second) {
			reply(nil, errors.New("语音操作过于频繁"))
			return
		}
	}

	h.mu.Lock()
	defer h.mu.Unlock()

	switch msg.Event {
	case "voice:join":
		var req struct {
			Code    string `json:"code"`
			Attempt string `json:"attempt"`
		}
		_ = json.Unmarshal(msg.Data, &req)
		room := h.rooms[req.Code]
		if req.Code == "" || h.membership[actor.ID] != req.Code || room == nil || room.Members[actor.ID] == nil || c.room != req.Code {
			reply(nil, errors.New("只能加入当前房间的语音"))
			return
		}
		if !voiceAttemptRe.MatchString(req.Attempt) {
			reply(nil, errors.New("无效的语音请求"))
			return
		}
		if existing, ok := h.voice[c.voiceID]; ok {
			if existing.attempt != req.Attempt {
				reply(nil, errors.New("当前页面已加入语音，请先退出"))
				return
			}
			reply(map[string]any{"self": existing.id, "participants": h.voiceListLocked(req.Code)}, nil)
			return
		}
		for _, p := range h.voice {
			if p.userID == actor.ID {
				reply(nil, errors.New("此账号已在另一端加入语音"))
				return
			}
		}
		id, err := RandomHex(12)
		if err != nil {
			reply(nil, err)
			return
		}
		h.voice[id] = &voiceEntry{
			id:       id,
			attempt:  req.Attempt,
			code:     req.Code,
			userID:   actor.ID,
			username: actor.Username,
			nickname: actor.Nickname,
			avatar:   actor.Avatar,
			muted:    false,
			client:   c,
		}
		c.voiceID = id
		h.publishVoiceLocked(req.Code)
		reply(map[string]any{"self": id, "participants": h.voiceListLocked(req.Code)}, nil)

	case "voice:leave":
		var req struct {
			Attempt string `json:"attempt"`
		}
		_ = json.Unmarshal(msg.Data, &req)
		if existing, ok := h.voice[c.voiceID]; ok && (req.Attempt == "" || existing.attempt == req.Attempt) {
			h.removeVoiceClientLocked(c, "已退出语音")
		}
		reply(map[string]any{"ok": true}, nil)

	case "voice:mute":
		var req struct {
			ID    string `json:"id"`
			Muted bool   `json:"muted"`
		}
		if err := json.Unmarshal(msg.Data, &req); err != nil {
			reply(nil, errors.New("无效的麦克风状态"))
			return
		}
		existing := h.voice[c.voiceID]
		if !h.validVoiceParticipantLocked(existing) || existing.id != req.ID {
			reply(nil, errors.New("请先加入语音"))
			return
		}
		existing.muted = req.Muted
		h.publishVoiceLocked(existing.code)
		reply(map[string]any{"ok": true}, nil)

	case "voice:signal":
		var req struct {
			ID     string              `json:"id"`
			To     string              `json:"to"`
			Signal *VoiceSignalPayload `json:"signal"`
		}
		if err := json.Unmarshal(msg.Data, &req); err != nil {
			reply(nil, errors.New("无效的语音信令"))
			return
		}
		sender := h.voice[c.voiceID]
		target := h.voice[req.To]
		if !h.validVoiceParticipantLocked(sender) || sender.id != req.ID ||
			!h.validVoiceParticipantLocked(target) || sender.id == target.id || sender.code != target.code {
			reply(nil, errors.New("语音连接对象不在当前房间"))
			return
		}
		cleanSig, err := validateVoiceSignal(req.Signal)
		if err != nil {
			reply(nil, err)
			return
		}
		target.client.sendJSON(wsOutbound{
			Event: "voice:signal",
			Data: map[string]any{
				"from":   sender.id,
				"to":     target.id,
				"signal": cleanSig,
			},
		})
		reply(map[string]any{"ok": true}, nil)
	}
}

func (h *Hub) validVoiceParticipantLocked(p *voiceEntry) bool {
	if p == nil || p.client == nil {
		return false
	}
	if _, alive := h.clients[p.client]; !alive {
		return false
	}
	if h.membership[p.userID] != p.code {
		return false
	}
	room := h.rooms[p.code]
	if room == nil || room.Members[p.userID] == nil {
		return false
	}
	return h.store.UserByToken(p.client.token) != nil
}

func (h *Hub) voiceListLocked(code string) []VoiceParticipant {
	out := make([]VoiceParticipant, 0)
	for _, p := range h.voice {
		if p.code == code {
			out = append(out, VoiceParticipant{
				ID:       p.id,
				UserID:   p.userID,
				Username: p.username,
				Nickname: p.nickname,
				Avatar:   p.avatar,
				Muted:    p.muted,
			})
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID < out[j].ID })
	return out
}

func (h *Hub) publishVoiceLocked(code string) {
	room := h.rooms[code]
	if room == nil {
		return
	}
	payload := wsOutbound{
		Event: "voice:state",
		Data: map[string]any{
			"code":         code,
			"participants": h.voiceListLocked(code),
		},
	}
	for _, m := range room.Members {
		for cl := range m.Clients {
			cl.sendJSON(payload)
		}
	}
}

func (h *Hub) removeVoiceClientLocked(c *Client, reason string) {
	if c.voiceID == "" {
		return
	}
	id := c.voiceID
	entry, ok := h.voice[id]
	if !ok {
		c.voiceID = ""
		return
	}
	delete(h.voice, id)
	c.voiceID = ""
	c.sendJSON(wsOutbound{
		Event: "voice:ended",
		Data:  map[string]any{"id": id, "reason": reason},
	})
	h.publishVoiceLocked(entry.code)
}

func (h *Hub) removeVoiceUserLocked(userID int64, reason string) {
	var targets []*Client
	for _, p := range h.voice {
		if p.userID == userID {
			targets = append(targets, p.client)
		}
	}
	for _, cl := range targets {
		h.removeVoiceClientLocked(cl, reason)
	}
}

func (h *Hub) addEventLocked(room *Room, text string) {
	id, _ := RandomHex(6)
	ev := RoomEvent{ID: id, Text: text, At: time.Now().UnixMilli()}
	room.Events = append([]RoomEvent{ev}, room.Events...)
	if len(room.Events) > 30 {
		room.Events = room.Events[:30]
	}
}

func (h *Hub) snapshotLocked(room *Room) RoomSnapshot {
	members := make([]MemberSnapshot, 0, len(room.Members))
	for _, m := range room.Members {
		members = append(members, MemberSnapshot{
			ID:        m.User.ID,
			Username:  m.User.Username,
			Nickname:  m.User.Nickname,
			Avatar:    NormalizeAvatar(m.User.Avatar, m.User.Username),
			Bio:       m.User.Bio,
			Role:      m.User.Role,
			Score:     m.Score,
			Online:    len(m.Clients) > 0,
			FlagColor: m.FlagColor,
		})
	}
	sort.Slice(members, func(i, j int) bool {
		if members[i].ID == room.Host {
			return true
		}
		if members[j].ID == room.Host {
			return false
		}
		if members[i].Score != members[j].Score {
			return members[i].Score > members[j].Score
		}
		return members[i].ID < members[j].ID
	})
	return RoomSnapshot{
		Code:        room.Code,
		Host:        room.Host,
		ReviveLimit: room.ReviveLimit,
		Game:        room.Game.Public(),
		Events:      room.Events,
		Voice:       h.voiceListLocked(room.Code),
		Members:     members,
	}
}

func (h *Hub) publicRoomsLocked() []AdminRoomRow {
	rooms := make([]AdminRoomRow, 0, len(h.rooms))
	for _, r := range h.rooms {
		hostName := ""
		hostAvatar := ""
		if hm := r.Members[r.Host]; hm != nil {
			hostName = hm.User.DisplayName()
			hostAvatar = NormalizeAvatar(hm.User.Avatar, hm.User.Username)
		}
		rooms = append(rooms, AdminRoomRow{
			Code:       r.Code,
			Host:       hostName,
			HostAvatar: hostAvatar,
			Level:      r.Game.Name,
			Status:     r.Game.Status,
			Members:    len(r.Members),
			Round:      r.Game.Round,
		})
	}
	sort.Slice(rooms, func(i, j int) bool {
		if rooms[i].Members != rooms[j].Members {
			return rooms[i].Members > rooms[j].Members
		}
		return rooms[i].Code < rooms[j].Code
	})
	return rooms
}

func (h *Hub) broadcastLobbyRoomsLocked() {
	msg := wsOutbound{Event: "rooms", Data: h.publicRoomsLocked()}
	for cl := range h.clients {
		if cl.user != nil && cl.room == "" {
			cl.sendJSON(msg)
		}
	}
}

func (h *Hub) PublicRooms() []AdminRoomRow {
	h.mu.Lock()
	defer h.mu.Unlock()
	return h.publicRoomsLocked()
}

func (h *Hub) broadcastRoomLocked(room *Room) {
	room.UpdatedAt = time.Now()
	msg := wsOutbound{Event: "room", Data: h.snapshotLocked(room)}
	for _, m := range room.Members {
		for cl := range m.Clients {
			cl.sendJSON(msg)
		}
	}
	h.broadcastLobbyRoomsLocked()
}

func assignFlagColorLocked(room *Room, preferred string) string {
	used := make(map[string]bool, len(room.Members))
	for _, m := range room.Members {
		if m.FlagColor != "" {
			used[m.FlagColor] = true
		}
	}
	if ValidFlagColor(preferred) && !used[preferred] {
		return preferred
	}
	for _, opt := range FlagColors {
		if !used[opt.Key] {
			return opt.Key
		}
	}
	return DefaultFlagColor()
}

func (h *Hub) joinLocked(c *Client, room *Room) error {
	user := c.user
	if user == nil {
		return errors.New("请先登录")
	}
	if _, exists := room.Members[user.ID]; !exists && len(room.Members) >= 8 {
		return errors.New("房间已满，最多 8 人")
	}
	if curCode := h.membership[user.ID]; curCode != "" && curCode != room.Code {
		h.detachUserLocked(user.ID)
	}
	member := room.Members[user.ID]
	if member == nil {
		color := assignFlagColorLocked(room, user.FlagColor)
		member = &roomMember{
			User:      *user,
			Score:     0,
			FlagColor: color,
			Clients:   make(map[*Client]struct{}),
		}
		room.Members[user.ID] = member
		h.addEventLocked(room, fmt.Sprintf("%s 加入了房间", user.DisplayName()))
	} else {
		member.User = *user
	}
	h.membership[user.ID] = room.Code
	// Sync all sockets belonging to this account into the same room.
	for cl := range h.clients {
		if cl.user != nil && cl.user.ID == user.ID {
			member.Clients[cl] = struct{}{}
			cl.room = room.Code
		}
	}
	member.OfflineAt = nil
	h.broadcastRoomLocked(room)
	return nil
}

func (h *Hub) detachUserLocked(userID int64) {
	h.removeVoiceUserLocked(userID, "已离开房间，语音已关闭")
	code := h.membership[userID]
	room := h.rooms[code]
	if room == nil {
		delete(h.membership, userID)
		return
	}
	member := room.Members[userID]
	if member != nil {
		for cl := range member.Clients {
			cl.room = ""
			cl.sendJSON(wsOutbound{Event: "left"})
		}
		delete(room.Members, userID)
	}
	delete(h.membership, userID)
	if len(room.Members) == 0 {
		delete(h.rooms, code)
		h.broadcastLobbyRoomsLocked()
		return
	}
	if room.Host == userID {
		var bestID int64
		bestCount := -1
		for uid, m := range room.Members {
			if len(m.Clients) > bestCount {
				bestCount = len(m.Clients)
				bestID = uid
			}
		}
		room.Host = bestID
	}
	if member != nil {
		h.addEventLocked(room, fmt.Sprintf("%s 离开了房间", member.User.DisplayName()))
	}
	h.clampReviveLimitLocked(room)
	h.broadcastRoomLocked(room)
}

func (h *Hub) clampReviveLimitLocked(room *Room) {
	maxAllowed := len(room.Members)
	if room.ReviveLimit > maxAllowed {
		room.ReviveLimit = maxAllowed
		room.Game.MaxRevives = maxAllowed
		h.addEventLocked(room, fmt.Sprintf("房间人数变化，可复活次数已调整为 %d 次", maxAllowed))
	} else if room.Game.MaxRevives > maxAllowed {
		room.Game.MaxRevives = maxAllowed
	}
}

func (h *Hub) onDisconnect(c *Client) {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.removeVoiceClientLocked(c, "连接断开，语音已关闭")
	delete(h.clients, c)
	if c.user == nil {
		return
	}
	code := h.membership[c.user.ID]
	room := h.rooms[code]
	if room == nil {
		return
	}
	member := room.Members[c.user.ID]
	if member == nil {
		return
	}
	delete(member.Clients, c)
	if len(member.Clients) == 0 {
		now := time.Now()
		member.OfflineAt = &now
		h.addEventLocked(room, fmt.Sprintf("%s 暂时离线", member.User.DisplayName()))
	}
	h.broadcastRoomLocked(room)
}

// Public coordination methods for HTTP / Admin endpoints:

func (h *Hub) DisconnectToken(token string) {
	if token == "" {
		return
	}
	h.mu.Lock()
	var targets []*Client
	for cl := range h.clients {
		if cl.token == token {
			targets = append(targets, cl)
		}
	}
	h.mu.Unlock()
	for _, cl := range targets {
		cl.close()
	}
}

func (h *Hub) RevokeUser(userID int64) {
	h.store.DeleteUserSessions(userID)
	h.mu.Lock()
	h.detachUserLocked(userID)
	var targets []*Client
	for cl := range h.clients {
		if cl.user != nil && cl.user.ID == userID {
			targets = append(targets, cl)
		}
	}
	h.mu.Unlock()
	for _, cl := range targets {
		cl.close()
	}
}

// DisconnectUserSockets closes active WebSocket connections for userID without detaching them from their room.
func (h *Hub) DisconnectUserSockets(userID int64) {
	h.mu.Lock()
	var targets []*Client
	for cl := range h.clients {
		if cl.user != nil && cl.user.ID == userID {
			targets = append(targets, cl)
		}
	}
	h.mu.Unlock()
	for _, cl := range targets {
		cl.close()
	}
}

// SyncUserProfile updates cached user info on live clients, rooms, and voice entries and broadcasts changes.
func (h *Hub) SyncUserProfile(u *User) {
	if u == nil {
		return
	}
	h.mu.Lock()
	defer h.mu.Unlock()

	profileCopy := *u
	profileCopy.Avatar = NormalizeAvatar(profileCopy.Avatar, profileCopy.Username)
	profileMsg := wsOutbound{Event: "profile", Data: &profileCopy}

	for cl := range h.clients {
		if cl.user != nil && cl.user.ID == u.ID {
			cp := profileCopy
			cl.user = &cp
			cl.sendJSON(profileMsg)
		}
	}

	voiceTouched := make(map[string]bool)
	for _, p := range h.voice {
		if p.userID == u.ID {
			p.username = profileCopy.Username
			p.nickname = profileCopy.Nickname
			p.avatar = profileCopy.Avatar
			voiceTouched[p.code] = true
		}
	}
	for code := range voiceTouched {
		h.publishVoiceLocked(code)
	}

	if code := h.membership[u.ID]; code != "" {
		if room := h.rooms[code]; room != nil {
			if m := room.Members[u.ID]; m != nil {
				m.User = profileCopy
				if ValidFlagColor(profileCopy.FlagColor) && profileCopy.FlagColor != m.FlagColor {
					conflict := false
					for uid, other := range room.Members {
						if uid != u.ID && other.FlagColor == profileCopy.FlagColor {
							conflict = true
							break
						}
					}
					if !conflict {
						m.FlagColor = profileCopy.FlagColor
						room.Game.UpdatePlayerFlagColor(u.ID, profileCopy.FlagColor)
					}
				}
				h.broadcastRoomLocked(room)
			}
		}
	}
}

func (h *Hub) CloseRoom(code string) bool {
	h.mu.Lock()
	room := h.rooms[code]
	if room == nil {
		h.mu.Unlock()
		return false
	}
	ids := make([]int64, 0, len(room.Members))
	for uid := range room.Members {
		ids = append(ids, uid)
	}
	for _, uid := range ids {
		h.detachUserLocked(uid)
	}
	h.mu.Unlock()
	return true
}

func (h *Hub) PublishSettings(ps PublicSettings) {
	h.mu.Lock()
	defer h.mu.Unlock()
	msg := wsOutbound{Event: "settings", Data: ps}
	for cl := range h.clients {
		cl.sendJSON(msg)
	}
}

func (h *Hub) InRoom(userID int64) bool {
	h.mu.Lock()
	defer h.mu.Unlock()
	_, ok := h.membership[userID]
	return ok
}

func (h *Hub) OnlineSnapshot() (online map[int64]bool, membership map[int64]string, rooms []AdminRoomRow) {
	h.mu.Lock()
	defer h.mu.Unlock()
	online = make(map[int64]bool)
	for cl := range h.clients {
		if cl.user != nil {
			online[cl.user.ID] = true
		}
	}
	membership = make(map[int64]string, len(h.membership))
	for uid, code := range h.membership {
		membership[uid] = code
	}
	rooms = make([]AdminRoomRow, 0, len(h.rooms))
	for _, r := range h.rooms {
		hostName := ""
		hostAvatar := ""
		if hm := r.Members[r.Host]; hm != nil {
			hostName = hm.User.DisplayName()
			hostAvatar = NormalizeAvatar(hm.User.Avatar, hm.User.Username)
		}
		rooms = append(rooms, AdminRoomRow{
			Code:       r.Code,
			Host:       hostName,
			HostAvatar: hostAvatar,
			Level:      r.Game.Name,
			Status:     r.Game.Status,
			Members:    len(r.Members),
			Round:      r.Game.Round,
		})
	}
	sort.Slice(rooms, func(i, j int) bool { return rooms[i].Code < rooms[j].Code })
	return online, membership, rooms
}

func (h *Hub) Sweep() {
	h.mu.Lock()
	defer h.mu.Unlock()
	for _, p := range h.voice {
		if !h.validVoiceParticipantLocked(p) {
			h.removeVoiceClientLocked(p.client, "登录已失效，语音已关闭")
		}
	}
	now := time.Now()
	for _, room := range h.rooms {
		var expired []int64
		for uid, m := range room.Members {
			if len(m.Clients) == 0 && m.OfflineAt != nil && now.Sub(*m.OfflineAt) > 2*time.Minute {
				expired = append(expired, uid)
			}
		}
		for _, uid := range expired {
			h.detachUserLocked(uid)
		}
	}
}

func (h *Hub) CloseAll() {
	h.mu.Lock()
	targets := make([]*Client, 0, len(h.clients))
	for cl := range h.clients {
		targets = append(targets, cl)
	}
	h.mu.Unlock()
	for _, cl := range targets {
		cl.close()
	}
}
