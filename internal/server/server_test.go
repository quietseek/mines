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
