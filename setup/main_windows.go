//go:build windows

package main

import (
	_ "embed"
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
	"unsafe"
)

//go:embed Encore.exe
var exe []byte

func ask(s string, mode uintptr) uintptr {
	m := syscall.NewLazyDLL("user32.dll").NewProc("MessageBoxW")
	msg, _ := syscall.UTF16PtrFromString(s)
	title, _ := syscall.UTF16PtrFromString("Encore · K-pop 官方行程")
	ret, _, _ := m.Call(0, uintptr(unsafe.Pointer(msg)), uintptr(unsafe.Pointer(title)), mode)
	return ret
}
func main() {
	path := filepath.Join(os.Getenv("LOCALAPPDATA"), "Programs", "Encore")
	if ask("安装至 "+path+"，并在开始菜单添加 Encore？安装完成后将自动打开。", 0x24) != 6 {
		return
	}
	fail := func(e error) {
		if e != nil {
			ask(e.Error(), 0x10)
			os.Exit(1)
		}
	}
	fail(os.MkdirAll(path, 0700))
	dest := filepath.Join(path, "Encore.exe")
	fail(os.WriteFile(dest+".tmp", exe, 0700))
	fail(os.Rename(dest+".tmp", dest))
	menu := filepath.Join(os.Getenv("APPDATA"), "Microsoft", "Windows", "Start Menu", "Programs", "Encore.lnk")
	// Start the installed executable, including when its local service is stopped.
	link := menu
	command := exec.Command("powershell.exe", "-NoProfile", "-NonInteractive", "-Command", `$ErrorActionPreference='Stop';$w=New-Object -ComObject WScript.Shell;$s=$w.CreateShortcut($env:ENCORE_LINK);$s.TargetPath=$env:ENCORE_EXE;$s.Save()`)
	command.Env = append(os.Environ(), "ENCORE_LINK="+link, "ENCORE_EXE="+dest)
	command.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	if command.Run() != nil {
		ask("快捷方式未创建。请直接运行 "+dest, 0x30)
	}
	fail(exec.Command(dest).Start())
}
