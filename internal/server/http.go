package server

import (
	"encoding/json"
	"errors"
	"io"
	"io/fs"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/gorilla/websocket"
)

type Config struct {
	DBPath        string
	AdminPassword string
	CookieSecure  bool
	PublicOrigin  string
	CORSOrigins   string
	StaticDir     string
	StaticFS      fs.FS
	Voice         VoiceConfigEnv
}

type App struct {
	cfg       Config
	store     *Store
	limiter   *RateLimiter
	hub       *Hub
	startedAt time.Time
	upgrader  websocket.Upgrader
	stopCh    chan struct{}
}

func NewApp(cfg Config) (*App, error) {
	store, err := OpenStore(cfg.DBPath, cfg.AdminPassword)
	if err != nil {
		return nil, err
	}
	limiter := NewRateLimiter()
	hub := NewHub(store, limiter)
	app := &App{
		cfg:       cfg,
		store:     store,
		limiter:   limiter,
		hub:       hub,
		startedAt: time.Now(),
		stopCh:    make(chan struct{}),
	}
	app.upgrader = websocket.Upgrader{
		ReadBufferSize:  4096,
		WriteBufferSize: 4096,
		CheckOrigin: func(r *http.Request) bool {
			return app.isOriginAllowed(r)
		},
	}

	go func() {
		ticker := time.NewTicker(30 * time.Second)
		defer ticker.Stop()
		for {
			select {
			case <-ticker.C:
				app.hub.Sweep()
				app.limiter.Sweep()
				app.store.CleanupSessions()
			case <-app.stopCh:
				return
			}
		}
	}()

	return app, nil
}

func (a *App) Close() {
	select {
	case <-a.stopCh:
	default:
		close(a.stopCh)
	}
	a.hub.CloseAll()
	_ = a.store.Close()
}

func (a *App) isOriginAllowed(r *http.Request) bool {
	origin := r.Header.Get("Origin")
	if origin == "" {
		return true
	}
	// Desktop Wails3 webviews use wails://wails.localhost or http://wails.localhost
	if strings.HasPrefix(origin, "wails://") ||
		origin == "http://wails.localhost" ||
		strings.HasPrefix(origin, "http://wails.localhost:") ||
		origin == "https://wails.localhost" {
		return true
	}
	// Check explicitly configured CORS_ORIGINS
	if a.cfg.CORSOrigins != "" {
		for _, item := range strings.Split(a.cfg.CORSOrigins, ",") {
			o := strings.TrimSpace(item)
			if o == "*" || o == origin {
				return true
			}
		}
	}
	if a.cfg.PublicOrigin != "" && origin == a.cfg.PublicOrigin {
		return true
	}
	u, err := url.Parse(origin)
	if err != nil {
		return false
	}
	if strings.EqualFold(u.Host, r.Host) {
		return true
	}
	// Allow local dev origins (Vite / Wails dev server)
	host := u.Hostname()
	return host == "localhost" || host == "127.0.0.1"
}

func (a *App) tokenFromRequest(r *http.Request) (token string, viaBearer bool) {
	auth := r.Header.Get("Authorization")
	if strings.HasPrefix(auth, "Bearer ") {
		t := strings.TrimSpace(strings.TrimPrefix(auth, "Bearer "))
		if t != "" {
			return t, true
		}
	}
	if c, err := r.Cookie("session"); err == nil && c.Value != "" {
		return c.Value, false
	}
	return "", false
}

func (a *App) currentUser(r *http.Request) *User {
	tok, _ := a.tokenFromRequest(r)
	return a.store.UserByToken(tok)
}

func (a *App) clientIP(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

func (a *App) setSessionCookie(w http.ResponseWriter, token string) {
	http.SetCookie(w, &http.Cookie{
		Name:     "session",
		Value:    token,
		Path:     "/",
		MaxAge:   7 * 86400,
		HttpOnly: true,
		Secure:   a.cfg.CookieSecure,
		SameSite: http.SameSiteStrictMode,
	})
}

func (a *App) clearSessionCookie(w http.ResponseWriter) {
	http.SetCookie(w, &http.Cookie{
		Name:     "session",
		Value:    "",
		Path:     "/",
		MaxAge:   -1,
		HttpOnly: true,
		Secure:   a.cfg.CookieSecure,
		SameSite: http.SameSiteStrictMode,
	})
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func writeErr(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]string{"error": msg})
}

func decodeJSONLimit(r *http.Request, dst any, limit int64) error {
	defer r.Body.Close()
	limited := io.LimitReader(r.Body, limit)
	dec := json.NewDecoder(limited)
	if err := dec.Decode(dst); err != nil {
		return err
	}
	return nil
}

func decodeJSON(r *http.Request, dst any) error {
	return decodeJSONLimit(r, dst, 8192)
}

func (a *App) Handler() http.Handler {
	mux := http.NewServeMux()

	mux.HandleFunc("GET /api/health", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, map[string]any{
			"ok":      true,
			"version": "2.0.4",
			"site":    a.store.PublicSettings().SiteName,
		})
	})

	mux.HandleFunc("GET /api/me", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		writeJSON(w, http.StatusOK, map[string]any{
			"user":     a.store.OwnProfile(a.currentUser(r)),
			"settings": a.store.PublicSettings(),
		})
	})

	mux.HandleFunc("PATCH /api/me", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		user := a.currentUser(r)
		if user == nil {
			writeErr(w, http.StatusUnauthorized, "请先登录")
			return
		}
		if !a.limiter.Allow("profile:"+strconv.FormatInt(user.ID, 10), 30, time.Minute) {
			writeErr(w, http.StatusTooManyRequests, "修改太频繁，请稍后重试")
			return
		}
		var req struct {
			Username  *string `json:"username"`
			Nickname  *string `json:"nickname"`
			Avatar    *string `json:"avatar"`
			Bio       *string `json:"bio"`
			FlagColor *string `json:"flagColor"`
		}
		if err := decodeJSONLimit(r, &req, 200*1024); err != nil {
			writeErr(w, http.StatusBadRequest, "请求格式不正确或内容过大")
			return
		}
		updated, err := a.store.UpdateUserProfile(user.ID, ProfileUpdate{
			Username:  req.Username,
			Nickname:  req.Nickname,
			Avatar:    req.Avatar,
			Bio:       req.Bio,
			FlagColor: req.FlagColor,
		})
		if err != nil {
			var apiErr *APIError
			if errors.As(err, &apiErr) {
				writeErr(w, apiErr.Status, apiErr.Message)
				return
			}
			writeErr(w, http.StatusInternalServerError, "保存资料失败")
			return
		}
		a.hub.SyncUserProfile(updated)
		writeJSON(w, http.StatusOK, map[string]any{"user": updated})
	})

	mux.HandleFunc("POST /api/me/password", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		user := a.currentUser(r)
		if user == nil {
			writeErr(w, http.StatusUnauthorized, "请先登录")
			return
		}
		if !a.limiter.Allow("password:"+strconv.FormatInt(user.ID, 10), 15, time.Minute) {
			writeErr(w, http.StatusTooManyRequests, "操作太频繁，请稍后重试")
			return
		}
		var req struct {
			CurrentPassword string `json:"currentPassword"`
			Password        string `json:"password"`
		}
		if err := decodeJSON(r, &req); err != nil || !ValidPassword(req.CurrentPassword) || !ValidPassword(req.Password) {
			writeErr(w, http.StatusBadRequest, "密码需为 8–128 位")
			return
		}
		if req.CurrentPassword == req.Password {
			writeErr(w, http.StatusBadRequest, "新密码不能与当前密码相同")
			return
		}
		account, err := a.store.FindUserByID(user.ID)
		if err != nil || account == nil || account.Disabled {
			writeErr(w, http.StatusUnauthorized, "账号状态异常")
			return
		}
		if !VerifyPassword(req.CurrentPassword, account.Salt, account.Password) {
			writeErr(w, http.StatusBadRequest, "当前密码不正确")
			return
		}
		ok, err := a.store.UpdateUserPassword(account.ID, account.Password, req.Password)
		if err != nil {
			writeErr(w, http.StatusInternalServerError, "修改失败")
			return
		}
		if !ok {
			writeErr(w, http.StatusConflict, "密码已被修改，请重新登录")
			return
		}
		a.store.DeleteUserSessions(account.ID)
		a.hub.DisconnectUserSockets(account.ID)
		newToken, err := a.store.CreateSession(account.ID)
		if err != nil {
			a.clearSessionCookie(w)
			writeErr(w, http.StatusInternalServerError, "密码已更新，请重新登录")
			return
		}
		if account.Role == "admin" {
			a.store.AddAudit(account.Username, "修改管理员密码", "")
		}
		a.setSessionCookie(w, newToken)
		writeJSON(w, http.StatusOK, map[string]any{"ok": true, "token": newToken})
	})

	mux.HandleFunc("GET /api/rooms", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		if a.currentUser(r) == nil {
			writeErr(w, http.StatusUnauthorized, "请先登录")
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"rooms": a.hub.PublicRooms(),
		})
	})

	mux.HandleFunc("GET /api/leaderboard", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		user := a.currentUser(r)
		if user == nil {
			writeErr(w, http.StatusUnauthorized, "请先登录")
			return
		}
		level := r.URL.Query().Get("level")
		res, err := a.store.ReadLeaderboard(level, user.ID)
		if err != nil {
			writeErr(w, http.StatusBadRequest, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, res)
	})

	mux.HandleFunc("GET /api/voice/config", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		user := a.currentUser(r)
		if user == nil {
			writeErr(w, http.StatusUnauthorized, "请先登录")
			return
		}
		if !a.hub.InRoom(user.ID) {
			writeErr(w, http.StatusForbidden, "请先加入游戏房间")
			return
		}
		if !a.limiter.Allow("voice-config:"+strconv.FormatInt(user.ID, 10), 30, time.Minute) {
			writeErr(w, http.StatusTooManyRequests, "请稍后重试")
			return
		}
		cfg, err := BuildICEConfig(user.ID, a.cfg.Voice, time.Now())
		if err != nil {
			writeErr(w, http.StatusServiceUnavailable, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, cfg)
	})

	mux.HandleFunc("POST /api/register", func(w http.ResponseWriter, r *http.Request) {
		if !a.limiter.Allow("auth:"+a.clientIP(r), 30, time.Minute) {
			writeErr(w, http.StatusTooManyRequests, "操作太频繁，请一分钟后重试")
			return
		}
		var req struct {
			Username   string `json:"username"`
			Nickname   string `json:"nickname"`
			Avatar     string `json:"avatar"`
			Password   string `json:"password"`
			InviteCode string `json:"inviteCode"`
		}
		if err := decodeJSONLimit(r, &req, 200*1024); err != nil {
			writeErr(w, http.StatusBadRequest, "请求格式不正确")
			return
		}
		user, err := a.store.RegisterInvitedUser(req.Username, req.Nickname, req.Avatar, req.Password, req.InviteCode)
		if err != nil {
			var apiErr *APIError
			if errors.As(err, &apiErr) {
				writeErr(w, apiErr.Status, apiErr.Message)
				return
			}
			writeErr(w, http.StatusInternalServerError, "服务暂时不可用")
			return
		}
		token, err := a.store.CreateSession(user.ID)
		if err != nil {
			writeErr(w, http.StatusInternalServerError, "创建会话失败")
			return
		}
		a.setSessionCookie(w, token)
		writeJSON(w, http.StatusCreated, map[string]any{"user": user, "token": token})
	})

	mux.HandleFunc("POST /api/login", func(w http.ResponseWriter, r *http.Request) {
		if !a.limiter.Allow("auth:"+a.clientIP(r), 30, time.Minute) {
			writeErr(w, http.StatusTooManyRequests, "操作太频繁，请一分钟后重试")
			return
		}
		var req struct {
			Username string `json:"username"`
			Password string `json:"password"`
		}
		if err := decodeJSON(r, &req); err != nil {
			writeErr(w, http.StatusBadRequest, "请求格式不正确")
			return
		}
		req.Username = strings.TrimSpace(req.Username)
		if !ValidName(req.Username) || !ValidPassword(req.Password) {
			writeErr(w, http.StatusBadRequest, "用户名 2–16 字，密码 8–128 位")
			return
		}
		account, err := a.store.FindUserByUsername(req.Username)
		if err != nil {
			writeErr(w, http.StatusInternalServerError, "服务暂时不可用")
			return
		}
		salt, pass := "", ""
		if account != nil {
			salt, pass = account.Salt, account.Password
		}
		if !VerifyPassword(req.Password, salt, pass) || account == nil {
			writeErr(w, http.StatusUnauthorized, "用户名或密码不正确")
			return
		}
		current, _ := a.store.FindUserByID(account.ID)
		if current == nil || current.Disabled || current.Password != account.Password {
			writeErr(w, http.StatusUnauthorized, "账号已禁用或密码已变更")
			return
		}
		token, err := a.store.CreateSession(account.ID)
		if err != nil {
			writeErr(w, http.StatusInternalServerError, "创建会话失败")
			return
		}
		a.setSessionCookie(w, token)
		profile := a.store.OwnProfile(&User{
			ID:        current.ID,
			Username:  current.Username,
			Nickname:  current.Nickname,
			Avatar:    current.Avatar,
			Bio:       current.Bio,
			Role:      current.Role,
			FlagColor: current.FlagColor,
			CreatedAt: current.CreatedAt,
		})
		writeJSON(w, http.StatusOK, map[string]any{"user": profile, "token": token})
	})

	mux.HandleFunc("POST /api/logout", func(w http.ResponseWriter, r *http.Request) {
		tok, _ := a.tokenFromRequest(r)
		a.store.DeleteSession(tok)
		a.hub.DisconnectToken(tok)
		a.clearSessionCookie(w)
		writeJSON(w, http.StatusOK, map[string]any{"ok": true})
	})

	// Admin endpoints
	a.registerAdminRoutes(mux)

	// WebSocket endpoint
	mux.HandleFunc("GET /ws", func(w http.ResponseWriter, r *http.Request) {
		conn, err := a.upgrader.Upgrade(w, r, nil)
		if err != nil {
			return
		}
		tok, _ := a.tokenFromRequest(r)
		a.hub.ServeClient(conn, tok)
	})

	// Static SPA serving
	mux.HandleFunc("/", a.serveStatic)

	return a.middleware(mux)
}

func (a *App) requireAdmin(w http.ResponseWriter, r *http.Request) *User {
	w.Header().Set("Cache-Control", "no-store")
	actor := a.currentUser(r)
	if actor == nil {
		writeErr(w, http.StatusUnauthorized, "请先登录")
		return nil
	}
	if actor.Role != "admin" {
		writeErr(w, http.StatusForbidden, "需要管理员权限")
		return nil
	}
	if !a.limiter.Allow("admin:"+strconv.FormatInt(actor.ID, 10), 120, time.Minute) {
		writeErr(w, http.StatusTooManyRequests, "操作太频繁，请稍后重试")
		return nil
	}
	return actor
}

func (a *App) registerAdminRoutes(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/admin/overview", func(w http.ResponseWriter, r *http.Request) {
		if a.requireAdmin(w, r) == nil {
			return
		}
		online, membership, rooms := a.hub.OnlineSnapshot()
		writeJSON(w, http.StatusOK, map[string]any{
			"stats": map[string]any{
				"users":  a.store.CountUsers(),
				"online": len(online),
				"rooms":  len(rooms),
				"uptime": int64(time.Since(a.startedAt).Seconds()),
			},
			"settings": a.store.GetSettings(),
			"users":    a.store.ListUsers(online, membership),
			"rooms":    rooms,
			"audit":    a.store.ListAudit(30),
		})
	})

	mux.HandleFunc("POST /api/admin/users", func(w http.ResponseWriter, r *http.Request) {
		actor := a.requireAdmin(w, r)
		if actor == nil {
			return
		}
		var req struct {
			Username string `json:"username"`
			Nickname string `json:"nickname"`
			Password string `json:"password"`
		}
		if err := decodeJSON(r, &req); err != nil {
			writeErr(w, http.StatusBadRequest, "请求格式不正确")
			return
		}
		id, err := a.store.CreatePlayerByAdmin(req.Username, req.Nickname, req.Password)
		if err != nil {
			var apiErr *APIError
			if errors.As(err, &apiErr) {
				writeErr(w, apiErr.Status, apiErr.Message)
				return
			}
			writeErr(w, http.StatusInternalServerError, "创建失败")
			return
		}
		if u := a.currentUser(r); u == nil || u.Role != "admin" {
			writeErr(w, http.StatusUnauthorized, "登录已失效")
			return
		}
		a.store.AddAudit(actor.Username, "创建账号", req.Username)
		writeJSON(w, http.StatusCreated, map[string]any{"ok": true, "id": id})
	})

	lookupTarget := func(w http.ResponseWriter, r *http.Request) *FullUser {
		id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
		if err != nil || id < 1 {
			writeErr(w, http.StatusBadRequest, "无效的账号")
			return nil
		}
		target, err := a.store.FindUserByID(id)
		if err != nil || target == nil {
			writeErr(w, http.StatusNotFound, "账号不存在")
			return nil
		}
		if target.Role == "admin" {
			writeErr(w, http.StatusBadRequest, "管理员账号不可禁用、删除或在此重置密码")
			return nil
		}
		return target
	}

	mux.HandleFunc("PATCH /api/admin/users/{id}", func(w http.ResponseWriter, r *http.Request) {
		actor := a.requireAdmin(w, r)
		if actor == nil {
			return
		}
		target := lookupTarget(w, r)
		if target == nil {
			return
		}
		var req struct {
			Disabled *bool `json:"disabled"`
		}
		if err := decodeJSON(r, &req); err != nil || req.Disabled == nil {
			writeErr(w, http.StatusBadRequest, "无效的账号状态")
			return
		}
		if err := a.store.SetUserDisabled(target.ID, *req.Disabled); err != nil {
			writeErr(w, http.StatusInternalServerError, "操作失败")
			return
		}
		action := "启用账号"
		if *req.Disabled {
			action = "禁用账号"
			a.hub.RevokeUser(target.ID)
		}
		a.store.AddAudit(actor.Username, action, target.Username)
		writeJSON(w, http.StatusOK, map[string]any{"ok": true})
	})

	mux.HandleFunc("POST /api/admin/users/{id}/password", func(w http.ResponseWriter, r *http.Request) {
		actor := a.requireAdmin(w, r)
		if actor == nil {
			return
		}
		target := lookupTarget(w, r)
		if target == nil {
			return
		}
		var req struct {
			Password string `json:"password"`
		}
		if err := decodeJSON(r, &req); err != nil || !ValidPassword(req.Password) {
			writeErr(w, http.StatusBadRequest, "密码需为 8–128 位")
			return
		}
		ok, err := a.store.ResetPlayerPassword(target.ID, req.Password)
		if err != nil {
			writeErr(w, http.StatusInternalServerError, "重置失败")
			return
		}
		if !ok {
			writeErr(w, http.StatusNotFound, "账号不存在")
			return
		}
		a.hub.RevokeUser(target.ID)
		a.store.AddAudit(actor.Username, "重置密码", target.Username)
		writeJSON(w, http.StatusOK, map[string]any{"ok": true})
	})

	mux.HandleFunc("DELETE /api/admin/users/{id}", func(w http.ResponseWriter, r *http.Request) {
		actor := a.requireAdmin(w, r)
		if actor == nil {
			return
		}
		target := lookupTarget(w, r)
		if target == nil {
			return
		}
		a.hub.RevokeUser(target.ID)
		if err := a.store.DeleteUser(target.ID); err != nil {
			writeErr(w, http.StatusInternalServerError, "删除失败")
			return
		}
		a.store.AddAudit(actor.Username, "删除账号", target.Username)
		writeJSON(w, http.StatusOK, map[string]any{"ok": true})
	})

	mux.HandleFunc("DELETE /api/admin/rooms/{code}", func(w http.ResponseWriter, r *http.Request) {
		actor := a.requireAdmin(w, r)
		if actor == nil {
			return
		}
		code := r.PathValue("code")
		if !a.hub.CloseRoom(code) {
			writeErr(w, http.StatusNotFound, "房间已关闭")
			return
		}
		a.store.AddAudit(actor.Username, "关闭房间", code)
		writeJSON(w, http.StatusOK, map[string]any{"ok": true})
	})

	mux.HandleFunc("PUT /api/admin/settings", func(w http.ResponseWriter, r *http.Request) {
		actor := a.requireAdmin(w, r)
		if actor == nil {
			return
		}
		var req Settings
		if err := decodeJSON(r, &req); err != nil {
			writeErr(w, http.StatusBadRequest, "请求格式不正确")
			return
		}
		req.SiteName = strings.TrimSpace(req.SiteName)
		req.Announcement = strings.TrimSpace(req.Announcement)
		if req.SiteName == "" || len([]rune(req.SiteName)) > 30 ||
			len([]rune(req.Announcement)) > 300 ||
			req.MaxRooms < 1 || req.MaxRooms > 500 {
			writeErr(w, http.StatusBadRequest, "站点名 1–30 字，公告最多 300 字，房间上限 1–500")
			return
		}
		if _, ok := Levels[req.DefaultLevel]; !ok {
			writeErr(w, http.StatusBadRequest, "无效的默认难度")
			return
		}
		if err := a.store.SaveSettings(req); err != nil {
			writeErr(w, http.StatusInternalServerError, "保存失败")
			return
		}
		a.hub.PublishSettings(a.store.PublicSettings())
		a.store.AddAudit(actor.Username, "更新系统设置", "")
		writeJSON(w, http.StatusOK, map[string]any{"ok": true, "settings": req})
	})

	mux.HandleFunc("POST /api/admin/password", func(w http.ResponseWriter, r *http.Request) {
		actor := a.requireAdmin(w, r)
		if actor == nil {
			return
		}
		var req struct {
			CurrentPassword string `json:"currentPassword"`
			Password        string `json:"password"`
		}
		if err := decodeJSON(r, &req); err != nil || !ValidPassword(req.CurrentPassword) || !ValidPassword(req.Password) {
			writeErr(w, http.StatusBadRequest, "密码需为 8–128 位")
			return
		}
		account, _ := a.store.FindUserByID(actor.ID)
		if account == nil || !VerifyPassword(req.CurrentPassword, account.Salt, account.Password) {
			writeErr(w, http.StatusBadRequest, "当前密码不正确")
			return
		}
		ok, err := a.store.UpdateAdminPassword(account.ID, account.Password, req.Password)
		if err != nil {
			writeErr(w, http.StatusInternalServerError, "修改失败")
			return
		}
		if !ok {
			writeErr(w, http.StatusConflict, "密码已被修改，请重新登录")
			return
		}
		a.hub.RevokeUser(account.ID)
		a.store.AddAudit(actor.Username, "修改管理员密码", "")
		a.clearSessionCookie(w)
		writeJSON(w, http.StatusOK, map[string]any{"ok": true})
	})
}

func (a *App) middleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "same-origin")
		w.Header().Set("Permissions-Policy", "microphone=(self), camera=()")

		origin := r.Header.Get("Origin")
		if origin != "" && a.isOriginAllowed(r) {
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Set("Vary", "Origin")
			w.Header().Set("Access-Control-Allow-Credentials", "true")
			w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
			w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization")
		}
		if r.Method == http.MethodOptions {
			if origin != "" && !a.isOriginAllowed(r) {
				writeErr(w, http.StatusForbidden, "请求来源不被允许")
				return
			}
			w.WriteHeader(http.StatusNoContent)
			return
		}
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			_, viaBearer := a.tokenFromRequest(r)
			if !viaBearer && !a.isOriginAllowed(r) {
				writeErr(w, http.StatusForbidden, "请求来源不被允许")
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}

func (a *App) serveStatic(w http.ResponseWriter, r *http.Request) {
	if strings.HasPrefix(r.URL.Path, "/api/") {
		writeErr(w, http.StatusNotFound, "接口不存在")
		return
	}
	if a.cfg.StaticFS != nil {
		clean := strings.TrimPrefix(filepath.ToSlash(filepath.Clean(r.URL.Path)), "/")
		if clean == "." || clean == "" {
			clean = "index.html"
		}
		if f, err := a.cfg.StaticFS.Open(clean); err == nil {
			info, statErr := f.Stat()
			_ = f.Close()
			if statErr == nil && !info.IsDir() {
				http.FileServer(http.FS(a.cfg.StaticFS)).ServeHTTP(w, r)
				return
			}
		}
		// SPA fallback to index.html
		if data, err := fs.ReadFile(a.cfg.StaticFS, "index.html"); err == nil {
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write(data)
			return
		}
		http.NotFound(w, r)
		return
	}
	staticDir := a.cfg.StaticDir
	if staticDir == "" {
		writeErr(w, http.StatusNotFound, "Not Found")
		return
	}
	clean := filepath.Clean(strings.TrimPrefix(r.URL.Path, "/"))
	if clean == "." || clean == "" {
		clean = "index.html"
	}
	full := filepath.Join(staticDir, clean)
	absRoot, _ := filepath.Abs(staticDir)
	absFull, _ := filepath.Abs(full)
	if !strings.HasPrefix(absFull, absRoot) {
		writeErr(w, http.StatusForbidden, "Forbidden")
		return
	}
	info, err := os.Stat(absFull)
	if err == nil && !info.IsDir() {
		http.ServeFile(w, r, absFull)
		return
	}
	// SPA fallback to index.html for client-side routes (/admin, etc.)
	indexFile := filepath.Join(absRoot, "index.html")
	if _, err := os.Stat(indexFile); err == nil {
		http.ServeFile(w, r, indexFile)
		return
	}
	http.NotFound(w, r)
}
