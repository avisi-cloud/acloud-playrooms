//go:build gui

package gui

import (
	"os"
	"path/filepath"
	"strings"

	"github.com/wailsapp/wails/v3/pkg/application"
)

func (app *App) PickHTTPProxyFile(certificate bool) (string, error) {
	dialog := application.Get().Dialog.OpenFile()
	if certificate {
		dialog.SetTitle("Choose the proxy CA certificate").AddFilter("PEM certificates", "*.pem;*.crt;*.cer")
	} else {
		dialog.SetTitle("Choose a proxy file")
	}
	return dialog.PromptForSingleSelection()
}

// HTTPProxyFileSizes reports sizes without loading file contents into the app.
func (app *App) HTTPProxyFileSizes(paths []string) map[string]int64 {
	sizes := make(map[string]int64, len(paths))
	for _, path := range paths {
		location := path
		if rest, ok := strings.CutPrefix(path, "~/"); ok {
			home, err := os.UserHomeDir()
			if err != nil {
				continue
			}
			location = filepath.Join(home, rest)
		}
		if info, err := os.Stat(location); err == nil && info.Mode().IsRegular() {
			sizes[path] = info.Size()
		}
	}
	return sizes
}
