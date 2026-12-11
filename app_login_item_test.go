//go:build gui

package gui

import (
	"errors"
	"slices"
	"testing"

	"github.com/wailsapp/wails/v3/pkg/application"
)

type fakeDesktopLoginItem struct {
	enabled        bool
	enabledOptions []application.AutostartOptions
	disables       int
	failure        error
}

func (item *fakeDesktopLoginItem) IsEnabled() (bool, error) { return item.enabled, item.failure }
func (item *fakeDesktopLoginItem) EnableWithOptions(options application.AutostartOptions) error {
	if item.failure != nil {
		return item.failure
	}
	item.enabledOptions = append(item.enabledOptions, options)
	item.enabled = true
	return nil
}
func (item *fakeDesktopLoginItem) Disable() error {
	if item.failure != nil {
		return item.failure
	}
	item.disables++
	item.enabled = false
	return nil
}

func TestOpenAtLoginReadsTheLoginItemState(t *testing.T) {
	for _, enabled := range []bool{true, false} {
		app := &App{loginItem: &fakeDesktopLoginItem{enabled: enabled}}
		open, err := app.GetOpenAtLogin()
		if err != nil || open != enabled {
			t.Fatalf("enabled=%v: got %v, %v", enabled, open, err)
		}
	}
}

func TestOpenAtLoginPassesTheLaunchedAtLoginArgument(t *testing.T) {
	item := &fakeDesktopLoginItem{}
	app := &App{loginItem: item}
	if err := app.SetOpenAtLogin(true); err != nil {
		t.Fatal(err)
	}
	if len(item.enabledOptions) != 1 || !slices.Equal(item.enabledOptions[0].Arguments, []string{launchedAtLoginArgument}) {
		t.Fatalf("enable options: %+v", item.enabledOptions)
	}
	if item.enabledOptions[0].Identifier != "" {
		t.Fatalf("identifier should be derived by Wails, got %q", item.enabledOptions[0].Identifier)
	}
	if err := app.SetOpenAtLogin(false); err != nil {
		t.Fatal(err)
	}
	if item.disables != 1 || item.enabled {
		t.Fatalf("disable: %+v", item)
	}
}

func TestOpenAtLoginReportsFailures(t *testing.T) {
	failure := errors.New("launchctl failed")
	app := &App{loginItem: &fakeDesktopLoginItem{failure: failure}}
	if _, err := app.GetOpenAtLogin(); !errors.Is(err, failure) {
		t.Fatalf("read: %v", err)
	}
	for _, open := range []bool{true, false} {
		if err := app.SetOpenAtLogin(open); !errors.Is(err, failure) {
			t.Fatalf("open=%v: %v", open, err)
		}
	}
}

func TestOpenAtLoginWithoutTheDesktopAppIsAnError(t *testing.T) {
	app := &App{}
	if _, err := app.GetOpenAtLogin(); !errors.Is(err, errLoginItemUnavailable) {
		t.Fatalf("read: %v", err)
	}
	if err := app.SetOpenAtLogin(true); !errors.Is(err, errLoginItemUnavailable) {
		t.Fatalf("write: %v", err)
	}
}
