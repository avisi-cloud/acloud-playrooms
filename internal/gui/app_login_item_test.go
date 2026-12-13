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

func stubRequiresApproval(t *testing.T, requires bool) {
	t.Helper()
	previous := loginItemRequiresApproval
	loginItemRequiresApproval = func() bool { return requires }
	t.Cleanup(func() { loginItemRequiresApproval = previous })
}

func TestOpenAtLoginReadsTheLoginItemState(t *testing.T) {
	stubRequiresApproval(t, false)
	for enabled, want := range map[bool]OpenAtLoginState{true: OpenAtLoginOn, false: OpenAtLoginOff} {
		app := &App{loginItem: &fakeDesktopLoginItem{enabled: enabled}}
		if got := app.GetOpenAtLogin(); got != want {
			t.Fatalf("enabled=%v: got %q, want %q", enabled, got, want)
		}
	}
}

func TestOpenAtLoginReportsRequiresApprovalOnlyWhenNotEnabled(t *testing.T) {
	stubRequiresApproval(t, true)
	if got := (&App{loginItem: &fakeDesktopLoginItem{}}).GetOpenAtLogin(); got != OpenAtLoginRequiresApproval {
		t.Fatalf("disabled item: got %q", got)
	}
	if got := (&App{loginItem: &fakeDesktopLoginItem{enabled: true}}).GetOpenAtLogin(); got != OpenAtLoginOn {
		t.Fatalf("enabled item: got %q", got)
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
	if got := app.GetOpenAtLogin(); got != OpenAtLoginNotReported {
		t.Fatalf("read: %q", got)
	}
	for _, open := range []bool{true, false} {
		if err := app.SetOpenAtLogin(open); !errors.Is(err, failure) {
			t.Fatalf("open=%v: %v", open, err)
		}
	}
}

func TestOpenAtLoginWithoutTheDesktopAppIsNotReported(t *testing.T) {
	app := &App{}
	if got := app.GetOpenAtLogin(); got != OpenAtLoginNotReported {
		t.Fatalf("read: %q", got)
	}
	if err := app.SetOpenAtLogin(true); !errors.Is(err, errLoginItemUnavailable) {
		t.Fatalf("write: %v", err)
	}
}
