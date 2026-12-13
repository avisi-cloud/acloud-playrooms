//go:build gui

package gui

import (
	"errors"
	"fmt"
	"log"
	"sync"

	"github.com/wailsapp/wails/v3/pkg/application"
)

// desktopLoginItem is the part of Wails' Autostart the app uses, so tests never register a real login item.
type desktopLoginItem interface {
	IsEnabled() (bool, error)
	EnableWithOptions(application.AutostartOptions) error
	Disable() error
}

var errLoginItemUnavailable = errors.New("open at login is unavailable")

// OpenAtLoginState is what macOS says about the login item.
type OpenAtLoginState string

const (
	OpenAtLoginOn               OpenAtLoginState = "on"
	OpenAtLoginOff              OpenAtLoginState = "off"
	OpenAtLoginRequiresApproval OpenAtLoginState = "requires-approval"
	OpenAtLoginNotReported      OpenAtLoginState = "not-reported"
)

// loginItemRequiresApproval reports whether macOS holds the login item until the user approves it; tests replace it.
var loginItemRequiresApproval = systemLoginItemRequiresApproval

var logLoginItemUnreadable sync.Once

// GetOpenAtLogin asks macOS every time, because the user can also change it in System Settings.
// An unreadable state is a value, not an error, so the Settings page does not fail on every visit.
func (app *App) GetOpenAtLogin() OpenAtLoginState {
	if app.loginItem == nil {
		logLoginItemUnreadable.Do(func() { log.Printf("Open at login not reported: %v", errLoginItemUnavailable) })
		return OpenAtLoginNotReported
	}
	open, err := app.loginItem.IsEnabled()
	if err != nil {
		logLoginItemUnreadable.Do(func() { log.Printf("Open at login not reported: %v", err) })
		return OpenAtLoginNotReported
	}
	switch {
	case open:
		return OpenAtLoginOn
	case loginItemRequiresApproval():
		return OpenAtLoginRequiresApproval
	default:
		return OpenAtLoginOff
	}
}

// SetOpenAtLogin registers or removes the login item; macOS keeps the state, not the settings file.
func (app *App) SetOpenAtLogin(open bool) error {
	if app.loginItem == nil {
		return errLoginItemUnavailable
	}
	if !open {
		if err := app.loginItem.Disable(); err != nil {
			return fmt.Errorf("could not turn off open at login: %w", err)
		}
		return nil
	}
	options := application.AutostartOptions{Arguments: []string{launchedAtLoginArgument}}
	if err := app.loginItem.EnableWithOptions(options); err != nil {
		return fmt.Errorf("could not turn on open at login: %w", err)
	}
	return nil
}
