//go:build windows

package desktop

import (
	"os/exec"
	"syscall"
)

// hideConsole 防止后台执行的辅助进程弹出控制台窗口。
func hideConsole(cmd *exec.Cmd) {
	if cmd.SysProcAttr == nil {
		cmd.SysProcAttr = &syscall.SysProcAttr{}
	}
	cmd.SysProcAttr.HideWindow = true
	cmd.SysProcAttr.CreationFlags |= 0x08000000 // CREATE_NO_WINDOW
}
