package desktop

import (
	"context"
	"encoding/json"
	"fmt"
	"io/fs"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"

	"mines/internal/server"
	"mines/internal/update"
)

type ServerProfile struct {
	Name string `json:"name"`
	URL  string `json:"url"`
}

type LocalServerConfig struct {
	AutoStart     bool   `json:"autoStart"`
	Port          int    `json:"port"`
	LanAccess     bool   `json:"lanAccess"`
	AdminPassword string `json:"adminPassword"`
}

type DesktopConfig struct {
	Servers   []ServerProfile   `json:"servers"`
	ActiveURL string            `json:"activeUrl"`
	Tokens    map[string]string `json:"tokens"`
	Theme     string            `json:"theme"`
	Local     LocalServerConfig `json:"local"`
}

type ServerHealth struct {
	OK        bool   `json:"ok"`
	Site      string `json:"site,omitempty"`
	Version   string `json:"version,omitempty"`
	LatencyMs int64  `json:"latencyMs"`
	Error     string `json:"error,omitempty"`
}

type LocalServerStatus struct {
	Running       bool     `json:"running"`
	Port          int      `json:"port"`
	LanAccess     bool     `json:"lanAccess"`
	LocalURL      string   `json:"localUrl"`
	LanURLs       []string `json:"lanUrls"`
	AdminPassword string   `json:"adminPassword"`
	Error         string   `json:"error,omitempty"`
}

type ConfigService struct {
	mu            sync.Mutex
	version       string
	dataDir       string
	configPath    string
	app           *application.App
	window        *application.WebviewWindow
	assetsFS      fs.FS
	updateChecker *update.Checker
	updating      atomic.Bool
	relaunch      atomic.Bool

	localMu      sync.Mutex
	localApp     *server.App
	localHTTP    *http.Server
	localPort    int
	localLan     bool
	localRunning bool
	localErr     string
}

func NewConfigService(staticFS fs.FS, version string) *ConfigService {
	dir, err := os.UserConfigDir()
	if err != nil || dir == "" {
		dir = "."
	}
	dataDir := filepath.Join(dir, "mines-together")
	return &ConfigService{
		version:       version,
		dataDir:       dataDir,
		configPath:    filepath.Join(dataDir, "config.json"),
		assetsFS:      staticFS,
		updateChecker: update.NewChecker(filepath.Join(dataDir, "update-cache.json")),
	}
}

func (s *ConfigService) SetApp(app *application.App) {
	s.mu.Lock()
	s.app = app
	s.mu.Unlock()
}

func (s *ConfigService) SetWindow(w *application.WebviewWindow) {
	s.mu.Lock()
	s.window = w
	s.mu.Unlock()
}

const defaultLocalPort = 3654

func (s *ConfigService) defaultConfig() DesktopConfig {
	pwd, err := server.RandomCode(12)
	if err != nil || len(pwd) < 8 {
		pwd = "MinesLocal2026"
	}
	localURL := fmt.Sprintf("http://127.0.0.1:%d", defaultLocalPort)
	return DesktopConfig{
		Servers: []ServerProfile{
			{Name: "内置本地服务", URL: localURL},
		},
		ActiveURL: localURL,
		Tokens:    map[string]string{},
		Theme:     "dark",
		Local: LocalServerConfig{
			AutoStart:     true,
			Port:          defaultLocalPort,
			LanAccess:     false,
			AdminPassword: pwd,
		},
	}
}

func (s *ConfigService) readConfigLocked() DesktopConfig {
	raw, err := os.ReadFile(s.configPath)
	if err != nil {
		cfg := s.defaultConfig()
		_ = s.writeConfigLocked(cfg)
		return cfg
	}
	cfg := s.defaultConfig()
	if err := json.Unmarshal(raw, &cfg); err != nil {
		return cfg
	}
	changed := false
	if cfg.Tokens == nil {
		cfg.Tokens = map[string]string{}
	}
	if cfg.Local.Port < 1024 || cfg.Local.Port > 65535 {
		cfg.Local.Port = defaultLocalPort
		changed = true
	}
	if !server.ValidPassword(cfg.Local.AdminPassword) {
		pwd, err := server.RandomCode(12)
		if err != nil {
			pwd = "MinesLocal2026"
		}
		cfg.Local.AdminPassword = pwd
		changed = true
	}
	if len(cfg.Servers) == 0 {
		cfg.Servers = []ServerProfile{{Name: "内置本地服务", URL: fmt.Sprintf("http://127.0.0.1:%d", cfg.Local.Port)}}
		changed = true
	}
	if changed {
		_ = s.writeConfigLocked(cfg)
	}
	return cfg
}

func (s *ConfigService) writeConfigLocked(cfg DesktopConfig) error {
	if cfg.Tokens == nil {
		cfg.Tokens = map[string]string{}
	}
	if err := os.MkdirAll(s.dataDir, 0o700); err != nil {
		return err
	}
	data, err := json.MarshalIndent(cfg, "", "  ")
	if err != nil {
		return err
	}
	tmp := s.configPath + ".tmp"
	if err := os.WriteFile(tmp, data, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, s.configPath)
}

func (s *ConfigService) GetConfig() DesktopConfig {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.readConfigLocked()
}

func (s *ConfigService) SaveConfig(cfg DesktopConfig) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	prev := s.readConfigLocked()
	if cfg.Local.Port == 0 {
		cfg.Local = prev.Local
	}
	if !server.ValidPassword(cfg.Local.AdminPassword) {
		cfg.Local.AdminPassword = prev.Local.AdminPassword
	}
	return s.writeConfigLocked(cfg)
}

func (s *ConfigService) SaveServerToken(serverURL, token string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	cfg := s.readConfigLocked()
	normalized := strings.TrimRight(strings.TrimSpace(serverURL), "/")
	if normalized == "" {
		return nil
	}
	if token == "" {
		delete(cfg.Tokens, normalized)
	} else {
		cfg.Tokens[normalized] = token
	}
	return s.writeConfigLocked(cfg)
}

func isVirtualInterface(name string) bool {
	lower := strings.ToLower(name)
	for _, kw := range []string{"wsl", "vethernet", "hyper-v", "docker", "vmware", "virtualbox", "vbox", "loopback", "utun", "tun", "tap", "meta", "clash", "mihomo"} {
		if strings.Contains(lower, kw) {
			return true
		}
	}
	return false
}

func discoverLanURLs(port int) []string {
	ifaces, err := net.Interfaces()
	if err != nil {
		return nil
	}
	var primary, fallback []string
	for _, iface := range ifaces {
		if iface.Flags&net.FlagUp == 0 || iface.Flags&net.FlagLoopback != 0 {
			continue
		}
		virtual := isVirtualInterface(iface.Name)
		addrs, err := iface.Addrs()
		if err != nil {
			continue
		}
		for _, addr := range addrs {
			ipNet, ok := addr.(*net.IPNet)
			if !ok {
				continue
			}
			ip := ipNet.IP.To4()
			if ip == nil || ip.IsLoopback() || ip.IsLinkLocalUnicast() {
				continue
			}
			u := fmt.Sprintf("http://%s:%d", ip.String(), port)
			if !virtual && (ip[0] == 192 && ip[1] == 168 || ip[0] == 10) {
				primary = append(primary, u)
			} else if !virtual {
				fallback = append(fallback, u)
			}
		}
	}
	urls := append(primary, fallback...)
	if len(urls) > 3 {
		urls = urls[:3]
	}
	return urls
}

func (s *ConfigService) localStatusLocked(adminPwd string) LocalServerStatus {
	port := s.localPort
	if port == 0 {
		port = defaultLocalPort
	}
	st := LocalServerStatus{
		Running:       s.localRunning,
		Port:          port,
		LanAccess:     s.localLan,
		LocalURL:      fmt.Sprintf("http://127.0.0.1:%d", port),
		AdminPassword: adminPwd,
		Error:         s.localErr,
	}
	if s.localRunning && s.localLan {
		st.LanURLs = discoverLanURLs(port)
	}
	return st
}

// StartLocalIfAuto boots the embedded server on desktop launch when local mode is enabled.
func (s *ConfigService) StartLocalIfAuto() {
	cfg := s.GetConfig()
	if cfg.Local.AutoStart {
		s.StartLocalServer(cfg.Local.Port, cfg.Local.LanAccess)
	}
}

func (s *ConfigService) GetLocalServerStatus() LocalServerStatus {
	cfg := s.GetConfig()
	s.localMu.Lock()
	defer s.localMu.Unlock()
	if !s.localRunning && s.localPort == 0 {
		s.localPort = cfg.Local.Port
		s.localLan = cfg.Local.LanAccess
	}
	return s.localStatusLocked(cfg.Local.AdminPassword)
}

func (s *ConfigService) StartLocalServer(port int, lanAccess bool) LocalServerStatus {
	if port < 1024 || port > 65535 {
		port = defaultLocalPort
	}

	s.mu.Lock()
	cfg := s.readConfigLocked()
	cfg.Local.Port = port
	cfg.Local.LanAccess = lanAccess
	cfg.Local.AutoStart = true
	assets := s.assetsFS
	_ = s.writeConfigLocked(cfg)
	s.mu.Unlock()

	s.localMu.Lock()
	defer s.localMu.Unlock()

	if s.localRunning && s.localPort == port && s.localLan == lanAccess {
		return s.localStatusLocked(cfg.Local.AdminPassword)
	}
	s.stopLocalLocked()

	host := "127.0.0.1"
	if lanAccess {
		host = "0.0.0.0"
	}
	ln, err := net.Listen("tcp", fmt.Sprintf("%s:%d", host, port))
	if err != nil {
		// If default port is busy, fall back to an ephemeral free port automatically
		ln, err = net.Listen("tcp", fmt.Sprintf("%s:0", host))
		if err != nil {
			s.localErr = "端口被占用，无法启动本地服务"
			return s.localStatusLocked(cfg.Local.AdminPassword)
		}
		port = ln.Addr().(*net.TCPAddr).Port
	}

	dbPath := filepath.Join(s.dataDir, "local.sqlite")
	app, err := server.NewApp(server.Config{
		DBPath:        dbPath,
		AdminPassword: cfg.Local.AdminPassword,
		StaticFS:      assets,
		Voice: server.VoiceConfigEnv{
			StunURLs: "stun:stun.cloudflare.com:3478",
		},
	})
	if err != nil {
		_ = ln.Close()
		s.localErr = err.Error()
		return s.localStatusLocked(cfg.Local.AdminPassword)
	}

	srv := &http.Server{
		Handler:           app.Handler(),
		ReadHeaderTimeout: 10 * time.Second,
	}
	s.localApp = app
	s.localHTTP = srv
	s.localPort = port
	s.localLan = lanAccess
	s.localRunning = true
	s.localErr = ""

	go func() {
		if err := srv.Serve(ln); err != nil && err != http.ErrServerClosed {
			s.localMu.Lock()
			s.localRunning = false
			s.localErr = err.Error()
			s.localMu.Unlock()
		}
	}()

	// Keep the local server profile URL synced in config
	localURL := fmt.Sprintf("http://127.0.0.1:%d", port)
	s.mu.Lock()
	latest := s.readConfigLocked()
	latest.Local.Port = port
	latest.Local.LanAccess = lanAccess
	updated := false
	for i := range latest.Servers {
		if strings.HasPrefix(latest.Servers[i].URL, "http://127.0.0.1:") {
			if latest.ActiveURL == latest.Servers[i].URL {
				latest.ActiveURL = localURL
			}
			latest.Servers[i].URL = localURL
			latest.Servers[i].Name = "内置本地服务"
			updated = true
			break
		}
	}
	if !updated {
		latest.Servers = append([]ServerProfile{{Name: "内置本地服务", URL: localURL}}, latest.Servers...)
	}
	_ = s.writeConfigLocked(latest)
	s.mu.Unlock()

	return s.localStatusLocked(cfg.Local.AdminPassword)
}

func (s *ConfigService) stopLocalLocked() {
	if s.localHTTP != nil {
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		_ = s.localHTTP.Shutdown(ctx)
		cancel()
		s.localHTTP = nil
	}
	if s.localApp != nil {
		s.localApp.Close()
		s.localApp = nil
	}
	s.localRunning = false
}

func (s *ConfigService) StopLocalServer() LocalServerStatus {
	s.mu.Lock()
	cfg := s.readConfigLocked()
	cfg.Local.AutoStart = false
	_ = s.writeConfigLocked(cfg)
	s.mu.Unlock()

	s.localMu.Lock()
	defer s.localMu.Unlock()
	s.stopLocalLocked()
	s.localErr = ""
	return s.localStatusLocked(cfg.Local.AdminPassword)
}

func (s *ConfigService) ShutdownLocal() {
	s.localMu.Lock()
	defer s.localMu.Unlock()
	s.stopLocalLocked()
}

func (s *ConfigService) CheckServerHealth(serverURL string) ServerHealth {
	base := strings.TrimRight(strings.TrimSpace(serverURL), "/")
	if base == "" {
		return ServerHealth{OK: false, Error: "请输入服务器地址"}
	}
	client := &http.Client{Timeout: 5 * time.Second}
	start := time.Now()
	resp, err := client.Get(base + "/api/health")
	latency := time.Since(start).Milliseconds()
	if err != nil {
		return ServerHealth{OK: false, LatencyMs: latency, Error: "无法连接服务器"}
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return ServerHealth{OK: false, LatencyMs: latency, Error: "服务状态异常"}
	}
	var payload struct {
		OK      bool   `json:"ok"`
		Site    string `json:"site"`
		Version string `json:"version"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&payload); err != nil || !payload.OK {
		return ServerHealth{OK: false, LatencyMs: latency, Error: "非扫雷联机服务"}
	}
	return ServerHealth{
		OK:        true,
		Site:      payload.Site,
		Version:   payload.Version,
		LatencyMs: latency,
	}
}

func (s *ConfigService) ToggleFullscreen() bool {
	s.mu.Lock()
	w := s.window
	s.mu.Unlock()
	if w == nil {
		return false
	}
	if w.IsFullscreen() {
		w.UnFullscreen()
		return false
	}
	w.Fullscreen()
	return true
}

func (s *ConfigService) MinimizeWindow() {
	s.mu.Lock()
	w := s.window
	s.mu.Unlock()
	if w != nil {
		w.Minimise()
	}
}

func (s *ConfigService) ToggleMaximizeWindow() {
	s.mu.Lock()
	w := s.window
	s.mu.Unlock()
	if w != nil {
		w.ToggleMaximise()
	}
}

func (s *ConfigService) CloseWindow() {
	s.mu.Lock()
	w := s.window
	s.mu.Unlock()
	if w != nil {
		w.Close()
	}
}

func (s *ConfigService) IsDesktop() bool {
	return true
}
