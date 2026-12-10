package desktop

import (
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"time"

	"mines/internal/update"
)

type AppInfo struct {
	Version   string `json:"version"`
	GoVersion string `json:"goVersion"`
	Platform  string `json:"platform"`
	Homepage  string `json:"homepage"`
}

type UpdateProgress struct {
	Phase    string `json:"phase"` // download | install
	Received int64  `json:"received"`
	Total    int64  `json:"total"`
}

type InstallResult struct {
	OK    bool   `json:"ok"`
	Error string `json:"error,omitempty"`
}

// 当前 .app 包的路径（不在 .app 中运行时为空）
func appBundle() string {
	exe, err := os.Executable()
	if err != nil {
		return ""
	}
	if i := strings.Index(exe, ".app/"); i >= 0 {
		return exe[:i+4]
	}
	return ""
}

// installKind 判断本机的安装方式；开发构建、便携版等无法自动覆盖安装的情况返回空
func installKind() update.Kind {
	exe, err := os.Executable()
	if err != nil {
		return ""
	}
	switch runtime.GOOS {
	case "darwin":
		if appBundle() != "" {
			return update.KindMac
		}
	case "windows":
		// 由 NSIS 安装程序安装的目录下存在 uninstall.exe
		if _, err := os.Stat(filepath.Join(filepath.Dir(exe), "uninstall.exe")); err == nil {
			return update.KindWindows
		}
	case "linux":
		if strings.HasPrefix(exe, "/usr/") {
			if _, err := exec.LookPath("dpkg"); err == nil {
				return update.KindDeb
			}
		}
	}
	return ""
}

func (s *ConfigService) emit(name string, data any) {
	s.mu.Lock()
	app := s.app
	s.mu.Unlock()
	if app != nil {
		app.Event.Emit(name, data)
	}
}

func (s *ConfigService) GetAppInfo() AppInfo {
	return AppInfo{
		Version:   s.version,
		GoVersion: runtime.Version(),
		Platform:  runtime.GOOS + "/" + runtime.GOARCH,
		Homepage:  update.RepoURL,
	}
}

func (s *ConfigService) OpenExternalURL(rawURL string) error {
	trimmed := strings.TrimSpace(rawURL)
	if !strings.HasPrefix(trimmed, "https://") && !strings.HasPrefix(trimmed, "http://") {
		return errors.New("不支持的链接协议")
	}
	s.mu.Lock()
	app := s.app
	s.mu.Unlock()
	if app == nil {
		return errors.New("应用尚未就绪")
	}
	return app.Browser.OpenURL(trimmed)
}

func (s *ConfigService) CheckUpdate(manual bool) update.Check {
	return s.updateChecker.Check(s.version, installKind(), manual)
}

// InstallUpdate 下载并安装最新版本，成功后退出并重新启动应用
func (s *ConfigService) InstallUpdate() InstallResult {
	if !s.updating.CompareAndSwap(false, true) {
		return InstallResult{Error: "正在更新中"}
	}
	if err := s.installUpdate(); err != nil {
		s.updating.Store(false)
		return InstallResult{Error: err.Error()}
	}
	// 稍后退出，让前端先收到结果
	go func() {
		time.Sleep(300 * time.Millisecond)
		s.mu.Lock()
		app := s.app
		s.mu.Unlock()
		if app != nil {
			app.Quit()
		}
	}()
	return InstallResult{OK: true}
}

func (s *ConfigService) installUpdate() error {
	kind := installKind()
	c := s.updateChecker.Check(s.version, kind, true)
	switch {
	case !c.OK:
		return errors.New(c.Error)
	case !c.HasUpdate:
		return errors.New("已是最新版本")
	case c.Asset == nil:
		return errors.New("当前安装方式不支持自动更新，请前往下载页手动安装")
	}

	dir, err := os.MkdirTemp("", "mines-update-")
	if err != nil {
		return err
	}
	// 保留安装包原文件名：Windows 依据扩展名运行安装程序
	dest := filepath.Join(dir, filepath.Base(c.Asset.Name))
	err = update.Download(c.Asset.URL, dest, func(received, total int64) {
		s.emit("update:progress", UpdateProgress{Phase: "download", Received: received, Total: total})
	})
	if err != nil {
		_ = os.RemoveAll(dir)
		return err
	}

	s.emit("update:progress", UpdateProgress{Phase: "install"})

	switch kind {
	case update.KindWindows:
		return installWindows(dest)
	case update.KindMac:
		if err := installMac(dest); err != nil {
			return err
		}
	case update.KindDeb:
		// pkexec 弹出系统的管理员授权窗口
		if out, err := exec.Command("pkexec", "dpkg", "-i", dest).CombinedOutput(); err != nil {
			return fmt.Errorf("安装失败：%s", strings.TrimSpace(string(out)+" "+err.Error()))
		}
	}
	s.relaunch.Store(true)
	return nil
}

// RelaunchIfRequested 在 PostShutdown 阶段调用：macOS/Linux 安装完成后重新启动新版本
func (s *ConfigService) RelaunchIfRequested() {
	if !s.relaunch.Load() {
		return
	}
	exe, err := os.Executable()
	if err != nil {
		return
	}
	if runtime.GOOS == "darwin" {
		if bundle := appBundle(); bundle != "" {
			_ = exec.Command("open", "-n", bundle).Start()
			return
		}
	}
	_ = exec.Command(exe, os.Args[1:]...).Start()
}

// Windows：应用退出后静默运行安装程序（会弹出管理员授权），无论成败都重新打开应用
func installWindows(setup string) error {
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	installDir := filepath.Dir(exe)
	q := func(s string) string { return "'" + strings.ReplaceAll(s, "'", "''") + "'" }
	// NSIS 约定：/D= 必须是最后一个参数且不加引号
	nsisArgs := "/S /D=" + installDir
	script := fmt.Sprintf(
		"Wait-Process -Id %d -Timeout 30 -ErrorAction SilentlyContinue; try { Start-Process -FilePath %s -ArgumentList %s -WindowStyle Hidden -Wait } finally { if (Test-Path -LiteralPath %s) { Start-Process -FilePath %s } }",
		os.Getpid(), q(setup), q(nsisArgs), q(exe), q(exe),
	)
	cmd := exec.Command("powershell", "-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", script)
	hideConsole(cmd)
	if err := cmd.Start(); err != nil {
		return err
	}
	return cmd.Process.Release()
}

// macOS：挂载 dmg，用其中的 .app 替换当前的 .app 包
func installMac(dmg string) error {
	target := appBundle()
	if target == "" {
		return errors.New("找不到当前应用的位置")
	}
	mount, err := os.MkdirTemp("", "mines-dmg-")
	if err != nil {
		return err
	}
	if out, err := exec.Command("hdiutil", "attach", "-nobrowse", "-readonly", "-noautoopen", "-mountpoint", mount, dmg).CombinedOutput(); err != nil {
		return fmt.Errorf("无法打开安装包：%s", strings.TrimSpace(string(out)))
	}
	defer exec.Command("hdiutil", "detach", "-force", mount).Run()
	apps, _ := filepath.Glob(filepath.Join(mount, "*.app"))
	if len(apps) == 0 {
		return errors.New("安装包中没有找到应用")
	}
	staging, old := target+".update", target+".old"
	_ = os.RemoveAll(staging)
	_ = os.RemoveAll(old)
	if out, err := exec.Command("ditto", apps[0], staging).CombinedOutput(); err != nil {
		_ = os.RemoveAll(staging)
		return fmt.Errorf("没有权限写入 %s，请手动安装：%s", filepath.Dir(target), strings.TrimSpace(string(out)))
	}
	if err := os.Rename(target, old); err != nil {
		_ = os.RemoveAll(staging)
		return fmt.Errorf("无法替换应用：%v", err)
	}
	if err := os.Rename(staging, target); err != nil {
		_ = os.Rename(old, target)
		return fmt.Errorf("无法替换应用：%v", err)
	}
	_ = os.RemoveAll(old)
	_ = exec.Command("xattr", "-dr", "com.apple.quarantine", target).Run()
	return nil
}
