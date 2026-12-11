//go:build gui

package gui

import (
	"errors"
	"fmt"

	"github.com/wailsapp/wails/v3/pkg/application"
)

// desktopLoginItem is the part of Wails' Autostart the app uses, so tests never register a real login item.
type desktopLoginItem interface {
	IsEnabled() (bool, error)
	EnableWithOptions(application.AutostartOptions) error
	Disable() error
}

var errLoginItemUnavailable = errors.New("open at login is unavailable")

// GetOpenAtLogin asks macOS every time, because the user can also change it in System Settings.
func (app *App) GetOpenAtLogin() (bool, error) {
	if app.loginItem == nil {
		return false, errLoginItemUnavailable
	}
	open, err := app.loginItem.IsEnabled()
	if err != nil {
		return false, fmt.Errorf("could not read open at login: %w", err)
	}
	return open, nil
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
