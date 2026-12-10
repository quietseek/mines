package main

import (
	"embed"
	"io/fs"
	"log"

	"github.com/wailsapp/wails/v3/pkg/application"

	"mines/internal/desktop"
)

//go:embed all:frontend/dist
var assets embed.FS

const Version = "2.0.3"

func main() {
	webFS, _ := fs.Sub(assets, "frontend/dist")
	cfgService := desktop.NewConfigService(webFS, Version)
	cfgService.StartLocalIfAuto()

	app := application.New(application.Options{
		Name:        "扫雷联机",
		Description: "多人实时合作扫雷桌面客户端",
		Services: []application.Service{
			application.NewService(cfgService),
		},
		Assets: application.AssetOptions{
			Handler: application.AssetFileServerFS(assets),
		},
		Mac: application.MacOptions{
			ApplicationShouldTerminateAfterLastWindowClosed: true,
		},
		OnShutdown:   cfgService.ShutdownLocal,
		PostShutdown: cfgService.RelaunchIfRequested,
	})
	cfgService.SetApp(app)

	win := app.Window.NewWithOptions(application.WebviewWindowOptions{
		Title:            "扫雷联机",
		Width:            1120,
		Height:           740,
		MinWidth:         420,
		MinHeight:        560,
		Frameless:        true,
		BackgroundColour: application.NewRGB(22, 24, 26),
		Mac: application.MacWindow{
			Backdrop: application.MacBackdropTranslucent,
			TitleBar: application.MacTitleBarHidden,
		},
		URL: "/",
	})
	cfgService.SetWindow(win)

	if err := app.Run(); err != nil {
		log.Fatal(err)
	}
}
