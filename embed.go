//go:build gui

// Package playrooms is the entry the main package calls. It stays at the
// repository root only because an embed cannot reach above its own folder;
// the app itself is in internal/gui.
package playrooms

import (
	"embed"

	"github.com/avisi-cloud/acloud-playrooms/internal/gui"
)

//go:embed all:frontend/dist
var frontend embed.FS

//go:embed build/config.yml
var buildConfiguration []byte

// RunDesktopApplication blocks until the app exits and must run on the main goroutine.
func RunDesktopApplication(appVersion string) error {
	return gui.RunDesktopApplication(appVersion, frontend)
}

// DevelopmentVersion adds development metadata to the version in build/config.yml.
func DevelopmentVersion() string {
	return gui.DevelopmentVersion(buildConfiguration)
}
