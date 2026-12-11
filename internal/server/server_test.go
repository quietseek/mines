package server

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

func TestGameEngineAllLevelsAndSafety(t *testing.T) {
	for key, cfg := range Levels {
		g, err := CreateGame(key, 1)
		if err != nil {
			t.Fatalf("create %s: %v", key, err)
		}
		if len(g.Cells) != cfg.Width*cfg.Height {
			t.Fatalf("%s cells=%d want %d", key, len(g.Cells), cfg.Width*cfg.Height)
		}
		// First click at corner and verify first + neighbors have zero mines
		res, err := g.Act("reveal", 0)
		if err != nil || res == nil || g.Status == "lost" {
			t.Fatalf("%s first click failed: res=%v err=%v status=%s", key, res, err, g.Status)
		}
		if g.Cells[0].Mine {
			t.Fatalf("%s first cell should not be mine", key)
		}
		for _, n := range Neighbors(0, g.Width, g.Height) {
			if g.Cells[n].Mine {
				t.Fatalf("%s neighbor %d should not be mine", key, n)
			}
		}
		// Count total mines planted
		mines := 0
		for _, c := range g.Cells {
			if c.Mine {
				mines++
			}
		}
		if mines != cfg.Mines {
			t.Fatalf("%s mines=%d want %d", key, mines, cfg.Mines)
		}
		// Public view must mask unrevealed cells while playing
		pub := g.Public()
		if pub.Status == "playing" {
			for i, pc := range pub.Cells {
				if !pc.Open && (pc.Mine != nil || pc.Count != nil) {
					t.Fatalf("%s leaked hidden cell %d", key, i)
				}
			}
		}
	}
}

func TestScryptPasswordVerify(t *testing.T) {
	// Exact output from Node.js crypto.scrypt('CompatPass123!', '0123456789abcdef0123456789abcdef', 64)
	nodeVector := "b6679d959cbe028a9a38168bdbd405a53f25d13d0a38e8dee03949251f848571d50c54c46874e75ca769674ca9842a46388ba06ee777bdf182a4afa300c6afd2"
	if !VerifyPassword("CompatPass123!", "0123456789abcdef0123456789abcdef", nodeVector) {
		t.Fatal("failed to verify legacy Node.js scrypt hash vector")
	}

	salt, hashHex, err := PasswordRecord("SecretPass123!")
	if err != nil {
		t.Fatal(err)
	}
	if !VerifyPassword("SecretPass123!", salt, hashHex) {
		t.Fatal("expected valid password to verify")
	}
	if VerifyPassword("WrongPass123!", salt, hashHex) {
		t.Fatal("expected wrong password to fail")
	}
}

func TestVoiceICEConfig(t *testing.T) {
	cfg, err := BuildICEConfig(42, VoiceConfigEnv{
		StunURLs:   "stun:stun.cloudflare.com:3478",
		TurnURLs:   "turn:turn.example.com:3478?transport=udp",
		TurnSecret: "super-secret-turn-key-1234",
		RelayOnly:  true,
	}, time.Unix(1700000000, 0))
	if err != nil {
		t.Fatal(err)
	}
	if cfg.ICETransportPolicy != "relay" || len(cfg.ICEServers) != 2 {
		t.Fatalf("unexpected ice config: %+v", cfg)
	}
	if cfg.ICEServers[1].Username != "1700086400:42" || cfg.ICEServers[1].Credential == "" {
		t.Fatalf("unexpected turn creds: %+v", cfg.ICEServers[1])
	}
	if _, err := BuildICEConfig(42, VoiceConfigEnv{RelayOnly: true}, time.Now()); err == nil {
		t.Fatal("expected error when relay-only without TURN secret")
	}
}

func TestFullHTTPAndWebSocketFlow(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "game.sqlite")
	app, err := NewApp(Config{
		DBPath:        dbPath,
		AdminPassword: "AdminPassword123",
		Voice:         VoiceConfigEnv{StunURLs: "stun:stun.cloudflare.com:3478"},
	})
	if err != nil {
		t.Fatal(err)
	}
	defer app.Close()

	srv := httptest.NewServer(app.Handler())
	defer srv.Close()

	postJSON := func(path, token string, body any) (*http.Response, map[string]any) {
		raw, _ := json.Marshal(body)
		req, _ := http.NewRequest(http.MethodPost, srv.URL+path, bytes.NewReader(raw))
		req.Header.Set("Content-Type", "application/json")
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatalf("POST %s: %v", path, err)
		}
		defer resp.Body.Close()
		var out map[string]any
		_ = json.NewDecoder(resp.Body).Decode(&out)
		return resp, out
	}

	// 1. Login as admin
	resp, adminLogin := postJSON("/api/login", "", map[string]string{
		"username": "admin",
		"password": "AdminPassword123",
	})
	if resp.StatusCode != 200 {
		t.Fatalf("admin login status=%d body=%v", resp.StatusCode, adminLogin)
	}
	adminToken := adminLogin["token"].(string)
	adminUser := adminLogin["user"].(map[string]any)
	inviteCode := adminUser["inviteCode"].(string)
	if len(inviteCode) != 12 {
		t.Fatalf("expected 12-char inviteCode, got %q", inviteCode)
	}

	// 2. Register invited player (without invite should fail 403)
	resp, _ = postJSON("/api/register", "", map[string]string{
		"username": "alice",
		"password": "AlicePassword123",
	})
	if resp.StatusCode != 403 {
		t.Fatalf("expected 403 without invite, got %d", resp.StatusCode)
	}
	resp, aliceReg := postJSON("/api/register", "", map[string]string{
		"username":   "alice",
		"password":   "AlicePassword123",
		"inviteCode": inviteCode,
	})
	if resp.StatusCode != 201 {
		t.Fatalf("alice register status=%d body=%v", resp.StatusCode, aliceReg)
	}
	aliceToken := aliceReg["token"].(string)

	// 3. Connect two WebSockets via Bearer auth frame (Wails3 desktop style)
	wsURL := "ws" + strings.TrimPrefix(srv.URL, "http") + "/ws"
	connectWS := func(tok string) *websocket.Conn {
		c, _, err := websocket.DefaultDialer.Dial(wsURL, nil)
		if err != nil {
			t.Fatalf("ws dial: %v", err)
		}
		_ = c.WriteJSON(map[string]any{"id": "auth1", "event": "auth", "data": map[string]string{"token": tok}})
		// Drain until ack auth1
		for {
			var m map[string]any
			if err := c.ReadJSON(&m); err != nil {
				t.Fatalf("ws read: %v", err)
			}
			if m["ack"] == "auth1" {
				if m["ok"] != true {
					t.Fatalf("auth failed: %v", m)
				}
				break
			}
		}
		return c
	}

	callWS := func(c *websocket.Conn, id, event string, data any) map[string]any {
		_ = c.WriteJSON(map[string]any{"id": id, "event": event, "data": data})
		for {
			var m map[string]any
			if err := c.ReadJSON(&m); err != nil {
				t.Fatalf("ws read %s: %v", event, err)
			}
			if m["ack"] == id {
				return m
			}
		}
	}

	adminWS := connectWS(adminToken)
	defer adminWS.Close()
	aliceWS := connectWS(aliceToken)
	defer aliceWS.Close()

	// 4. Admin creates easy room, Alice joins, both play
	res := callWS(adminWS, "c1", "create", map[string]string{"level": "easy"})
	if res["ok"] != true {
		t.Fatalf("create failed: %v", res)
	}
	code := res["data"].(map[string]any)["code"].(string)

	res = callWS(aliceWS, "j1", "join", map[string]string{"code": code})
	if res["ok"] != true {
		t.Fatalf("join failed: %v", res)
	}

	res = callWS(aliceWS, "a1", "action", map[string]any{"type": "reveal", "index": 0, "round": 1})
	if res["ok"] != true {
		t.Fatalf("reveal failed: %v", res)
	}

	// Non-host restart must fail
	res = callWS(aliceWS, "r1", "restart", map[string]any{})
	if res["ok"] == true {
		t.Fatalf("expected non-host restart to fail")
	}

	// Host restart succeeds
	res = callWS(adminWS, "r2", "restart", map[string]any{})
	if res["ok"] != true {
		t.Fatalf("host restart failed: %v", res)
	}

	// 5. Voice join & mute
	res = callWS(adminWS, "v1", "voice:join", map[string]string{"code": code, "attempt": "attempt-123456"})
	if res["ok"] != true {
		t.Fatalf("voice join failed: %v", res)
	}
	voiceSelf := res["data"].(map[string]any)["self"].(string)
	res = callWS(adminWS, "v2", "voice:mute", map[string]any{"id": voiceSelf, "muted": true})
	if res["ok"] != true {
		t.Fatalf("voice mute failed: %v", res)
	}

	// 6. Admin overview API check
	req, _ := http.NewRequest(http.MethodGet, srv.URL+"/api/admin/overview", nil)
	req.Header.Set("Authorization", "Bearer "+adminToken)
	ovResp, err := http.DefaultClient.Do(req)
	if err != nil || ovResp.StatusCode != 200 {
		t.Fatalf("overview failed: %v %v", ovResp, err)
	}
	var overview map[string]any
	_ = json.NewDecoder(ovResp.Body).Decode(&overview)
	ovResp.Body.Close()
	stats := overview["stats"].(map[string]any)
	if int(stats["users"].(float64)) != 2 || int(stats["rooms"].(float64)) != 1 {
		t.Fatalf("unexpected overview stats: %v", stats)
	}
}

func TestRoomFlagColorsUniqueAndCustomizable(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "game.sqlite")
	app, err := NewApp(Config{
		DBPath:        dbPath,
		AdminPassword: "AdminPassword123",
	})
	if err != nil {
		t.Fatal(err)
	}
	defer app.Close()

	srv := httptest.NewServer(app.Handler())
	defer srv.Close()

	postJSON := func(path string, body any) (*http.Response, map[string]any) {
		raw, _ := json.Marshal(body)
		req, _ := http.NewRequest(http.MethodPost, srv.URL+path, bytes.NewReader(raw))
		req.Header.Set("Content-Type", "application/json")
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatalf("POST %s: %v", path, err)
		}
		defer resp.Body.Close()
		var out map[string]any
		_ = json.NewDecoder(resp.Body).Decode(&out)
		return resp, out
	}

	_, adminLogin := postJSON("/api/login", map[string]string{
		"username": "admin",
		"password": "AdminPassword123",
	})
	adminToken := adminLogin["token"].(string)
	inviteCode := adminLogin["user"].(map[string]any)["inviteCode"].(string)

	_, aliceReg := postJSON("/api/register", map[string]string{
		"username":   "alice",
		"password":   "AlicePassword123",
		"inviteCode": inviteCode,
	})
	aliceToken := aliceReg["token"].(string)

	wsURL := "ws" + strings.TrimPrefix(srv.URL, "http") + "/ws"
	connectWS := func(tok string) *websocket.Conn {
		c, _, err := websocket.DefaultDialer.Dial(wsURL, nil)
		if err != nil {
			t.Fatalf("ws dial: %v", err)
		}
		_ = c.WriteJSON(map[string]any{"id": "auth", "event": "auth", "data": map[string]string{"token": tok}})
		for {
			var m map[string]any
			if err := c.ReadJSON(&m); err != nil {
				t.Fatalf("ws read: %v", err)
			}
			if m["ack"] == "auth" {
				if m["ok"] != true {
					t.Fatalf("auth failed: %v", m)
				}
				break
			}
		}
		return c
	}

	callWS := func(c *websocket.Conn, id, event string, data any) (map[string]any, map[string]any) {
		_ = c.WriteJSON(map[string]any{"id": id, "event": event, "data": data})
		var lastRoom map[string]any
		for {
			var m map[string]any
			if err := c.ReadJSON(&m); err != nil {
				t.Fatalf("ws read %s: %v", event, err)
			}
			if m["event"] == "room" {
				lastRoom = m["data"].(map[string]any)
			}
			if m["ack"] == id {
				return m, lastRoom
			}
		}
	}

	memberColors := func(roomSnap map[string]any) map[string]string {
		out := map[string]string{}
		for _, item := range roomSnap["members"].([]any) {
			m := item.(map[string]any)
			out[m["username"].(string)] = m["flagColor"].(string)
		}
		return out
	}

	adminWS := connectWS(adminToken)
	defer adminWS.Close()
	aliceWS := connectWS(aliceToken)
	defer aliceWS.Close()

	// 1. Admin creates room, Alice joins -> must automatically get different colors.
	res, _ := callWS(adminWS, "c1", "create", map[string]string{"level": "easy"})
	if res["ok"] != true {
		t.Fatalf("create failed: %v", res)
	}
	code := res["data"].(map[string]any)["code"].(string)

	res, snap := callWS(aliceWS, "j1", "join", map[string]string{"code": code})
	if res["ok"] != true || snap == nil {
		t.Fatalf("join failed: %v", res)
	}
	colors := memberColors(snap)
	if colors["admin"] == "" || colors["alice"] == "" || colors["admin"] == colors["alice"] {
		t.Fatalf("expected distinct non-empty flag colors, got %v", colors)
	}

	// 2. Both place flags; cells should carry their respective flag colors.
	res, _ = callWS(adminWS, "f1", "action", map[string]any{"type": "flag", "index": 0, "round": 1})
	if res["ok"] != true {
		t.Fatalf("admin flag failed: %v", res)
	}
	res, snap = callWS(aliceWS, "f2", "action", map[string]any{"type": "flag", "index": 1, "round": 1})
	if res["ok"] != true || snap == nil {
		t.Fatalf("alice flag failed: %v", res)
	}
	cells := snap["game"].(map[string]any)["cells"].([]any)
	c0 := cells[0].(map[string]any)
	c1 := cells[1].(map[string]any)
	if c0["flagColor"] != colors["admin"] || c1["flagColor"] != colors["alice"] {
		t.Fatalf("unexpected cell flag colors: c0=%v c1=%v expected=%v", c0, c1, colors)
	}

	// 3. Alice cannot take Admin's color or an invalid color.
	res, _ = callWS(aliceWS, "fc_dup", "flag_color", map[string]string{"color": colors["admin"]})
	if res["ok"] == true {
		t.Fatalf("expected duplicate flag color to be rejected")
	}
	res, _ = callWS(aliceWS, "fc_bad", "flag_color", map[string]string{"color": "rainbow"})
	if res["ok"] == true {
		t.Fatalf("expected invalid flag color to be rejected")
	}

	// 4. Alice switches to violet -> succeeds and updates Alice's existing flag cell without changing Admin's.
	res, snap = callWS(aliceWS, "fc_ok", "flag_color", map[string]string{"color": "violet"})
	if res["ok"] != true || snap == nil {
		t.Fatalf("alice change color failed: %v", res)
	}
	colors = memberColors(snap)
	if colors["alice"] != "violet" {
		t.Fatalf("expected alice color violet, got %v", colors)
	}
	cells = snap["game"].(map[string]any)["cells"].([]any)
	if cells[0].(map[string]any)["flagColor"] != colors["admin"] {
		t.Fatalf("admin flag color should remain unchanged: %v", cells[0])
	}
	if cells[1].(map[string]any)["flagColor"] != "violet" {
		t.Fatalf("alice existing flag should update to violet: %v", cells[1])
	}

	// 5. Alice leaves and creates a new room -> preferred color (violet) is remembered.
	res, _ = callWS(aliceWS, "l1", "leave", map[string]any{})
	if res["ok"] != true {
		t.Fatalf("alice leave failed: %v", res)
	}
	res, snap = callWS(aliceWS, "c2", "create", map[string]string{"level": "easy"})
	if res["ok"] != true || snap == nil {
		t.Fatalf("alice create room failed: %v", res)
	}
	if got := memberColors(snap)["alice"]; got != "violet" {
		t.Fatalf("expected alice preferred color violet in new room, got %q", got)
	}

	// 6. Admin also prefers violet, joins Alice's room -> must automatically fall back to a different unused color.
	res, _ = callWS(adminWS, "fc_admin_violet", "flag_color", map[string]string{"color": "violet"})
	if res["ok"] != true {
		t.Fatalf("admin set violet in solo room failed: %v", res)
	}
	aliceCode := snap["code"].(string)
	res, snap = callWS(adminWS, "j2", "join", map[string]string{"code": aliceCode})
	if res["ok"] != true || snap == nil {
		t.Fatalf("admin join alice room failed: %v", res)
	}
	colors = memberColors(snap)
	if colors["alice"] != "violet" || colors["admin"] == "violet" || colors["admin"] == "" {
		t.Fatalf("expected collision fallback for admin, got %v", colors)
	}
}

func TestQuestionMarkAndReviveEngine(t *testing.T) {
	g, err := CreateGame("easy", 1)
	if err != nil {
		t.Fatal(err)
	}
	if g.MaxRevives != 1 || g.RevivesUsed != 0 {
		t.Fatalf("expected default MaxRevives=1 RevivesUsed=0, got %d/%d", g.RevivesUsed, g.MaxRevives)
	}

	// Question mark toggles cleanly, switches mutually exclusively with flag, and doesn't count as flag.
	res, err := g.ActBy("question", 2, 10, "")
	if err != nil || res == nil || !g.Cells[2].Question || g.Cells[2].QuestionBy != 10 {
		t.Fatalf("expected question set: res=%+v err=%v cell=%+v", res, err, g.Cells[2])
	}
	if pub := g.Public(); pub.Flags != 0 || !pub.Cells[2].Question {
		t.Fatalf("question should not count as flag and should appear in public view")
	}

	// Flagging a questioned cell replaces question with flag.
	res, err = g.ActBy("flag", 2, 10, "coral")
	if err != nil || res == nil || !g.Cells[2].Flag || g.Cells[2].Question {
		t.Fatalf("flagging questioned cell failed: cell=%+v", g.Cells[2])
	}
	// Questioning a flagged cell replaces flag with question.
	res, err = g.ActBy("question", 2, 11, "")
	if err != nil || res == nil || g.Cells[2].Flag || !g.Cells[2].Question || g.Cells[2].QuestionBy != 11 {
		t.Fatalf("questioning flagged cell failed: cell=%+v", g.Cells[2])
	}

	// Revealing first click opens cell 0 (and neighbors including cell 2 if zero-flood, or explicitly reveal a safe questioned cell).
	if _, err := g.ActBy("reveal", 0, 10, ""); err != nil {
		t.Fatalf("first reveal failed: %v", err)
	}

	// Find a mine cell and verify first hit triggers revive without revealing minefield.
	mineIdx := -1
	for i, c := range g.Cells {
		if c.Mine {
			mineIdx = i
			break
		}
	}
	if mineIdx < 0 {
		t.Fatal("expected at least one mine")
	}

	res, err = g.ActBy("reveal", mineIdx, 10, "")
	if err != nil || res == nil || !res.Revived {
		t.Fatalf("expected first mine hit to revive: res=%+v err=%v", res, err)
	}
	if g.Status != "playing" || g.RevivesUsed != 1 || g.Exploded != nil || g.Cells[mineIdx].Open {
		t.Fatalf("revive should keep game playing and mine closed: status=%s used=%d open=%v", g.Status, g.RevivesUsed, g.Cells[mineIdx].Open)
	}
	pub := g.Public()
	if pub.Cells[mineIdx].Mine != nil || pub.Cells[mineIdx].Count != nil || pub.Cells[mineIdx].Open {
		t.Fatalf("revive must not leak hidden mine cell: %+v", pub.Cells[mineIdx])
	}

	// Second mine hit exceeds MaxRevives (1) and ends the game.
	res, err = g.ActBy("reveal", mineIdx, 10, "")
	if err != nil || res == nil || res.Revived {
		t.Fatalf("expected second mine hit to end game: res=%+v err=%v", res, err)
	}
	if g.Status != "lost" || g.Exploded == nil || *g.Exploded != mineIdx || !g.Cells[mineIdx].Open {
		t.Fatalf("expected lost state after exceeding revives: status=%s exploded=%v", g.Status, g.Exploded)
	}
}

func TestRoomReviveLimitHostControlAndClamping(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "game.sqlite")
	app, err := NewApp(Config{
		DBPath:        dbPath,
		AdminPassword: "AdminPassword123",
	})
	if err != nil {
		t.Fatal(err)
	}
	defer app.Close()

	srv := httptest.NewServer(app.Handler())
	defer srv.Close()

	postJSON := func(path string, body any) map[string]any {
		raw, _ := json.Marshal(body)
		req, _ := http.NewRequest(http.MethodPost, srv.URL+path, bytes.NewReader(raw))
		req.Header.Set("Content-Type", "application/json")
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatalf("POST %s: %v", path, err)
		}
		defer resp.Body.Close()
		var out map[string]any
		_ = json.NewDecoder(resp.Body).Decode(&out)
		return out
	}

	adminLogin := postJSON("/api/login", map[string]string{
		"username": "admin",
		"password": "AdminPassword123",
	})
	adminToken := adminLogin["token"].(string)
	inviteCode := adminLogin["user"].(map[string]any)["inviteCode"].(string)

	aliceReg := postJSON("/api/register", map[string]string{
		"username":   "alice",
		"password":   "AlicePassword123",
		"inviteCode": inviteCode,
	})
	aliceToken := aliceReg["token"].(string)

	wsURL := "ws" + strings.TrimPrefix(srv.URL, "http") + "/ws"
	connectWS := func(tok string) *websocket.Conn {
		c, _, err := websocket.DefaultDialer.Dial(wsURL, nil)
		if err != nil {
			t.Fatalf("ws dial: %v", err)
		}
		_ = c.WriteJSON(map[string]any{"id": "auth", "event": "auth", "data": map[string]string{"token": tok}})
		for {
			var m map[string]any
			if err := c.ReadJSON(&m); err != nil {
				t.Fatalf("ws read: %v", err)
			}
			if m["ack"] == "auth" {
				break
			}
		}
		return c
	}

	callWS := func(c *websocket.Conn, id, event string, data any) (map[string]any, map[string]any) {
		_ = c.WriteJSON(map[string]any{"id": id, "event": event, "data": data})
		var lastRoom map[string]any
		for {
			var m map[string]any
			if err := c.ReadJSON(&m); err != nil {
				t.Fatalf("ws read %s: %v", event, err)
			}
			if m["event"] == "room" {
				lastRoom = m["data"].(map[string]any)
			}
			if m["ack"] == id {
				return m, lastRoom
			}
		}
	}

	adminWS := connectWS(adminToken)
	defer adminWS.Close()
	aliceWS := connectWS(aliceToken)
	defer aliceWS.Close()

	// 1. Create room (1 player) -> default reviveLimit = 1; setting 2 must fail.
	res, snap := callWS(adminWS, "c1", "create", map[string]string{"level": "easy"})
	if res["ok"] != true || snap == nil {
		t.Fatalf("create failed: %v", res)
	}
	if int(snap["reviveLimit"].(float64)) != 1 {
		t.Fatalf("expected default reviveLimit=1, got %v", snap["reviveLimit"])
	}
	code := res["data"].(map[string]any)["code"].(string)

	res, _ = callWS(adminWS, "rl_over1", "revive_limit", map[string]int{"count": 2})
	if res["ok"] == true {
		t.Fatal("expected revive_limit > member count to fail")
	}

	// 2. Alice joins (2 players) -> non-host cannot change; host can set to 2.
	res, _ = callWS(aliceWS, "j1", "join", map[string]string{"code": code})
	if res["ok"] != true {
		t.Fatalf("alice join failed: %v", res)
	}
	res, _ = callWS(aliceWS, "rl_nonhost", "revive_limit", map[string]int{"count": 2})
	if res["ok"] == true {
		t.Fatal("expected non-host revive_limit to fail")
	}
	res, snap = callWS(adminWS, "rl_2", "revive_limit", map[string]int{"count": 2})
	if res["ok"] != true || snap == nil || int(snap["reviveLimit"].(float64)) != 2 {
		t.Fatalf("expected host revive_limit=2 to succeed: res=%v snap=%v", res, snap)
	}

	// 3. Restart preserves reviveLimit=2.
	res, snap = callWS(adminWS, "rs1", "restart", map[string]any{})
	if res["ok"] != true || snap == nil {
		t.Fatalf("restart failed: %v", res)
	}
	if int(snap["game"].(map[string]any)["maxRevives"].(float64)) != 2 {
		t.Fatalf("expected maxRevives=2 after restart, got %v", snap["game"].(map[string]any)["maxRevives"])
	}

	// 4. Alice leaves -> member count drops to 1, reviveLimit clamps to 1.
	res, _ = callWS(aliceWS, "lv1", "leave", map[string]any{})
	if res["ok"] != true {
		t.Fatalf("alice leave failed: %v", res)
	}
	// Read room update on adminWS
	var clampedSnap map[string]any
	for {
		var m map[string]any
		if err := adminWS.ReadJSON(&m); err != nil {
			t.Fatalf("admin read after leave: %v", err)
		}
		if m["event"] == "room" {
			data := m["data"].(map[string]any)
			if len(data["members"].([]any)) == 1 {
				clampedSnap = data
				break
			}
		}
	}
	if int(clampedSnap["reviveLimit"].(float64)) != 1 || int(clampedSnap["game"].(map[string]any)["maxRevives"].(float64)) != 1 {
		t.Fatalf("expected reviveLimit & maxRevives clamped to 1, got %v / %v", clampedSnap["reviveLimit"], clampedSnap["game"].(map[string]any)["maxRevives"])
	}
}


func TestUserProfileAvatarsAndPasswordChange(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "game.sqlite")
	app, err := NewApp(Config{
		DBPath:        dbPath,
		AdminPassword: "AdminPassword123",
	})
	if err != nil {
		t.Fatal(err)
	}
	defer app.Close()

	srv := httptest.NewServer(app.Handler())
	defer srv.Close()

	doJSON := func(method, path, token string, body any) (*http.Response, map[string]any) {
		var reader *bytes.Reader
		if body != nil {
			raw, _ := json.Marshal(body)
			reader = bytes.NewReader(raw)
		} else {
			reader = bytes.NewReader(nil)
		}
		req, _ := http.NewRequest(method, srv.URL+path, reader)
		if body != nil {
			req.Header.Set("Content-Type", "application/json")
		}
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatalf("%s %s: %v", method, path, err)
		}
		defer resp.Body.Close()
		var out map[string]any
		_ = json.NewDecoder(resp.Body).Decode(&out)
		return resp, out
	}

	// 1. Admin login gets default preset avatar
	resp, adminLogin := doJSON(http.MethodPost, "/api/login", "", map[string]string{
		"username": "admin",
		"password": "AdminPassword123",
	})
	if resp.StatusCode != 200 {
		t.Fatalf("admin login failed: %d %v", resp.StatusCode, adminLogin)
	}
	adminToken := adminLogin["token"].(string)
	adminUser := adminLogin["user"].(map[string]any)
	inviteCode := adminUser["inviteCode"].(string)
	if av, _ := adminUser["avatar"].(string); !IsPresetAvatar(av) {
		t.Fatalf("expected admin default preset avatar, got %q", av)
	}

	// 2. Register Alice with optional nickname -> gets default preset avatar
	resp, aliceReg := doJSON(http.MethodPost, "/api/register", "", map[string]string{
		"username":   "alice",
		"nickname":   "爱丽丝",
		"password":   "AlicePassword123",
		"inviteCode": inviteCode,
	})
	if resp.StatusCode != 201 {
		t.Fatalf("alice register failed: %d %v", resp.StatusCode, aliceReg)
	}
	aliceToken := aliceReg["token"].(string)
	aliceUser := aliceReg["user"].(map[string]any)
	if aliceUser["nickname"] != "爱丽丝" {
		t.Fatalf("expected nickname 爱丽丝, got %v", aliceUser["nickname"])
	}
	if av, _ := aliceUser["avatar"].(string); !IsPresetAvatar(av) {
		t.Fatalf("expected alice default preset avatar, got %q", av)
	}

	// Register Bob to test uniqueness conflicts
	resp, _ = doJSON(http.MethodPost, "/api/register", "", map[string]string{
		"username":   "bob",
		"password":   "BobPassword123",
		"inviteCode": inviteCode,
	})
	if resp.StatusCode != 201 {
		t.Fatalf("bob register failed: %d", resp.StatusCode)
	}

	// 3. Connect WS for Admin & Alice in a room to verify live profile broadcast
	wsURL := "ws" + strings.TrimPrefix(srv.URL, "http") + "/ws"
	connectWS := func(tok string) *websocket.Conn {
		c, _, err := websocket.DefaultDialer.Dial(wsURL, nil)
		if err != nil {
			t.Fatalf("ws dial: %v", err)
		}
		_ = c.WriteJSON(map[string]any{"id": "auth", "event": "auth", "data": map[string]string{"token": tok}})
		for {
			var m map[string]any
			if err := c.ReadJSON(&m); err != nil {
				t.Fatalf("ws read: %v", err)
			}
			if m["ack"] == "auth" {
				break
			}
		}
		return c
	}
	callWS := func(c *websocket.Conn, id, event string, data any) map[string]any {
		_ = c.WriteJSON(map[string]any{"id": id, "event": event, "data": data})
		for {
			var m map[string]any
			if err := c.ReadJSON(&m); err != nil {
				t.Fatalf("ws read %s: %v", event, err)
			}
			if m["ack"] == id {
				return m
			}
		}
	}

	adminWS := connectWS(adminToken)
	defer adminWS.Close()
	aliceWS := connectWS(aliceToken)
	defer aliceWS.Close()

	res := callWS(adminWS, "c1", "create", map[string]string{"level": "easy"})
	code := res["data"].(map[string]any)["code"].(string)
	if r := callWS(aliceWS, "j1", "join", map[string]string{"code": code}); r["ok"] != true {
		t.Fatalf("alice join failed: %v", r)
	}

	// 4. Reject invalid profile edits (duplicate username, admin username, XSS SVG avatar, fake PNG)
	resp, _ = doJSON(http.MethodPatch, "/api/me", aliceToken, map[string]string{"username": "bob"})
	if resp.StatusCode != 409 {
		t.Fatalf("expected 409 for duplicate username, got %d", resp.StatusCode)
	}
	resp, _ = doJSON(http.MethodPatch, "/api/me", aliceToken, map[string]string{"username": "admin"})
	if resp.StatusCode != 400 {
		t.Fatalf("expected 400 for reserved username admin, got %d", resp.StatusCode)
	}
	resp, _ = doJSON(http.MethodPatch, "/api/me", aliceToken, map[string]string{"avatar": "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4="})
	if resp.StatusCode != 400 {
		t.Fatalf("expected 400 for svg avatar, got %d", resp.StatusCode)
	}
	resp, _ = doJSON(http.MethodPatch, "/api/me", aliceToken, map[string]string{"avatar": "data:image/png;base64,aGVsbG8gd29ybGQgZmFrZSBwbmc="})
	if resp.StatusCode != 400 {
		t.Fatalf("expected 400 for fake png header, got %d", resp.StatusCode)
	}
	// Admin cannot change own login username, but can change nickname & bio
	resp, _ = doJSON(http.MethodPatch, "/api/me", adminToken, map[string]string{"username": "superadmin"})
	if resp.StatusCode != 400 {
		t.Fatalf("expected 400 when admin changes username, got %d", resp.StatusCode)
	}
	resp, adminUpdated := doJSON(http.MethodPatch, "/api/me", adminToken, map[string]string{
		"nickname": "房管大人",
		"bio":      "维护秩序",
	})
	if resp.StatusCode != 200 || adminUpdated["user"].(map[string]any)["nickname"] != "房管大人" {
		t.Fatalf("expected admin nickname update to succeed: %d %v", resp.StatusCode, adminUpdated)
	}

	// 5. Alice updates username, nickname, preset avatar, bio -> room broadcast reflects it
	resp, updated := doJSON(http.MethodPatch, "/api/me", aliceToken, map[string]string{
		"username":  "alice_pro",
		"nickname":  "扫雷小王",
		"avatar":    "preset:violet-owl",
		"bio":       "专注排雷",
		"flagColor": "sky",
	})
	if resp.StatusCode != 200 {
		t.Fatalf("alice profile update failed: %d %v", resp.StatusCode, updated)
	}
	uMap := updated["user"].(map[string]any)
	if uMap["username"] != "alice_pro" || uMap["nickname"] != "扫雷小王" || uMap["avatar"] != "preset:violet-owl" || uMap["bio"] != "专注排雷" {
		t.Fatalf("unexpected updated user: %v", uMap)
	}

	// Verify admin receives updated room snapshot with Alice's new profile
	_ = adminWS.SetReadDeadline(time.Now().Add(3 * time.Second))
	foundSynced := false
	for !foundSynced {
		var m map[string]any
		if err := adminWS.ReadJSON(&m); err != nil {
			t.Fatalf("waiting for room sync on adminWS: %v", err)
		}
		if m["event"] == "room" {
			data := m["data"].(map[string]any)
			for _, item := range data["members"].([]any) {
				mem := item.(map[string]any)
				if mem["username"] == "alice_pro" && mem["nickname"] == "扫雷小王" && mem["avatar"] == "preset:violet-owl" && mem["bio"] == "专注排雷" {
					foundSynced = true
					break
				}
			}
		}
	}

	// 6. Custom valid PNG avatar (1x1 transparent PNG) succeeds; empty avatar resets to default preset
	validPNG := "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
	resp, updated = doJSON(http.MethodPatch, "/api/me", aliceToken, map[string]string{"avatar": validPNG})
	if resp.StatusCode != 200 || updated["user"].(map[string]any)["avatar"] != validPNG {
		t.Fatalf("expected valid PNG avatar to succeed: %d %v", resp.StatusCode, updated)
	}
	resp, updated = doJSON(http.MethodPatch, "/api/me", aliceToken, map[string]string{"avatar": ""})
	if resp.StatusCode != 200 || !IsPresetAvatar(updated["user"].(map[string]any)["avatar"].(string)) {
		t.Fatalf("expected empty avatar to reset to default preset: %d %v", resp.StatusCode, updated)
	}

	// 7. Self-service password change
	resp, _ = doJSON(http.MethodPost, "/api/me/password", aliceToken, map[string]string{
		"currentPassword": "WrongPassword999",
		"password":        "NewAlicePass456",
	})
	if resp.StatusCode != 400 {
		t.Fatalf("expected 400 for wrong current password, got %d", resp.StatusCode)
	}
	resp, _ = doJSON(http.MethodPost, "/api/me/password", aliceToken, map[string]string{
		"currentPassword": "AlicePassword123",
		"password":        "AlicePassword123",
	})
	if resp.StatusCode != 400 {
		t.Fatalf("expected 400 when new password equals current password, got %d", resp.StatusCode)
	}
	resp, pwdRes := doJSON(http.MethodPost, "/api/me/password", aliceToken, map[string]string{
		"currentPassword": "AlicePassword123",
		"password":        "NewAlicePass456",
	})
	if resp.StatusCode != 200 {
		t.Fatalf("password change failed: %d %v", resp.StatusCode, pwdRes)
	}
	newToken, _ := pwdRes["token"].(string)
	if newToken == "" || newToken == aliceToken {
		t.Fatalf("expected fresh session token on password change, got %q", newToken)
	}

	// Old token must be invalidated, new token must be valid
	_, oldMe := doJSON(http.MethodGet, "/api/me", aliceToken, nil)
	if oldMe["user"] != nil {
		t.Fatalf("expected old token to be invalidated, got %v", oldMe["user"])
	}
	_, newMe := doJSON(http.MethodGet, "/api/me", newToken, nil)
	if newMe["user"] == nil || newMe["user"].(map[string]any)["username"] != "alice_pro" {
		t.Fatalf("expected new token to stay authenticated as alice_pro, got %v", newMe["user"])
	}

	// Old username / old password fail; new username + new password succeed
	resp, _ = doJSON(http.MethodPost, "/api/login", "", map[string]string{
		"username": "alice",
		"password": "NewAlicePass456",
	})
	if resp.StatusCode != 401 {
		t.Fatalf("expected old username login to fail 401, got %d", resp.StatusCode)
	}
	resp, _ = doJSON(http.MethodPost, "/api/login", "", map[string]string{
		"username": "alice_pro",
		"password": "AlicePassword123",
	})
	if resp.StatusCode != 401 {
		t.Fatalf("expected old password login to fail 401, got %d", resp.StatusCode)
	}
	resp, _ = doJSON(http.MethodPost, "/api/login", "", map[string]string{
		"username": "alice_pro",
		"password": "NewAlicePass456",
	})
	if resp.StatusCode != 200 {
		t.Fatalf("expected new username & new password login to succeed 200, got %d", resp.StatusCode)
	}
}
