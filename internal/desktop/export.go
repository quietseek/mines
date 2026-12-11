package desktop

import (
	"encoding/base64"
	"errors"
	"os"
	"path/filepath"
	"strings"
)

const maxExportImageBytes = 32 << 20 // 32 MiB

type SaveImageResult struct {
	OK       bool   `json:"ok"`
	Canceled bool   `json:"canceled,omitempty"`
	Path     string `json:"path,omitempty"`
	Error    string `json:"error,omitempty"`
}

func sanitizePNGFilename(name string) string {
	cleaned := strings.TrimSpace(name)
	cleaned = strings.ReplaceAll(cleaned, "\\", "/")
	if idx := strings.LastIndex(cleaned, "/"); idx >= 0 {
		cleaned = cleaned[idx+1:]
	}
	var b strings.Builder
	for _, r := range cleaned {
		switch r {
		case '<', '>', ':', '"', '/', '\\', '|', '?', '*':
			b.WriteRune('_')
		default:
			if r >= 0x20 {
				b.WriteRune(r)
			}
		}
	}
	out := strings.Trim(b.String(), ". ")
	if out == "" {
		out = "mines-board"
	}
	if !strings.HasSuffix(strings.ToLower(out), ".png") {
		out += ".png"
	}
	return out
}

func decodePNGDataURL(raw string) ([]byte, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return nil, errors.New("图片数据为空")
	}
	if idx := strings.Index(trimmed, ","); idx >= 0 && strings.HasPrefix(strings.ToLower(trimmed[:idx]), "data:") {
		trimmed = trimmed[idx+1:]
	}
	data, err := base64.StdEncoding.DecodeString(trimmed)
	if err != nil {
		return nil, errors.New("图片数据解析失败")
	}
	if len(data) == 0 {
		return nil, errors.New("图片数据为空")
	}
	if len(data) > maxExportImageBytes {
		return nil, errors.New("图片体积过大")
	}
	return data, nil
}

// SaveImageFile opens a native save dialog on desktop and writes the PNG bytes to disk.
func (s *ConfigService) SaveImageFile(filename string, dataBase64 string) SaveImageResult {
	data, err := decodePNGDataURL(dataBase64)
	if err != nil {
		return SaveImageResult{Error: err.Error()}
	}

	s.mu.Lock()
	app := s.app
	win := s.window
	s.mu.Unlock()
	if app == nil {
		return SaveImageResult{Error: "应用尚未就绪"}
	}

	cleanName := sanitizePNGFilename(filename)
	dialog := app.Dialog.SaveFile().
		SetFilename(cleanName).
		AddFilter("PNG 图片", "*.png").
		CanCreateDirectories(true)
	if win != nil {
		dialog.AttachToWindow(win)
	}

	path, err := dialog.PromptForSingleSelection()
	if err != nil {
		return SaveImageResult{Error: "无法打开保存对话框"}
	}
	if strings.TrimSpace(path) == "" {
		return SaveImageResult{Canceled: true}
	}
	if !strings.HasSuffix(strings.ToLower(path), ".png") {
		path += ".png"
	}

	if err := os.WriteFile(filepath.Clean(path), data, 0o644); err != nil {
		return SaveImageResult{Error: "写入图片文件失败"}
	}
	return SaveImageResult{OK: true, Path: path}
}
