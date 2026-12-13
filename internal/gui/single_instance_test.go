//go:build gui

package gui

import (
	"regexp"
	"sync"
	"sync/atomic"
	"testing"

	"github.com/wailsapp/wails/v3/pkg/application"
)

func TestSingleInstanceIDIsPerExecutable(t *testing.T) {
	installed := singleInstanceID("/Applications/Acloud Playrooms.app/Contents/MacOS/acloud-playrooms")
	development := singleInstanceID("/Users/someone/acloud-playrooms/bin/acloud-playrooms")
	if installed != singleInstanceID("/Applications/Acloud Playrooms.app/Contents/MacOS/acloud-playrooms") {
		t.Fatal("the same executable got another ID")
	}
	if installed == development {
		t.Fatal("a dev build and the installed app share an ID")
	}
	// Wails uses the ID as a lock file name and a notification name.
	if !regexp.MustCompile(`^nl\.avisi\.acloud-playrooms\.[0-9a-f]{16}$`).MatchString(installed) {
		t.Fatalf("ID: %q", installed)
	}
}

func TestSecondLaunchShowsMainWindow(t *testing.T) {
	executable := "/Applications/Acloud Playrooms.app/Contents/MacOS/acloud-playrooms"
	cases := []struct {
		name      string
		arguments []string
		want      bool
	}{
		{"LaunchAgent login start", []string{executable, launchedAtLoginArgument}, false},
		{"plain launch", []string{executable}, true},
		{"launch with other arguments", []string{executable, "-NSDocumentRevisionsDebugMode", "YES"}, true},
		{"no arguments reported", nil, true},
	}
	for _, test := range cases {
		t.Run(test.name, func(t *testing.T) {
			if got := secondLaunchShowsMainWindow(test.arguments); got != test.want {
				t.Fatalf("got %v, want %v", got, test.want)
			}
		})
	}
}

func TestHandleSecondLaunchShowsTheRunningWindow(t *testing.T) {
	shows := 0
	window := &secondLaunchWindow{}
	window.setHandlers(func() { shows++ }, func(string) {})
	window.handleSecondLaunch(application.SecondInstanceData{Args: []string{"acloud-playrooms", launchedAtLoginArgument}})
	if shows != 0 {
		t.Fatal("a login item start showed the window")
	}
	window.handleSecondLaunch(application.SecondInstanceData{Args: []string{"acloud-playrooms"}})
	if shows != 1 {
		t.Fatalf("shows: %d", shows)
	}
}

func TestHandleSecondLaunchBeforeTheWindowExists(t *testing.T) {
	window := &secondLaunchWindow{}
	shows := 0
	window.handleSecondLaunch(application.SecondInstanceData{Args: []string{"acloud-playrooms"}})
	window.handleSecondLaunch(application.SecondInstanceData{Args: []string{"acloud-playrooms"}})
	window.setHandlers(func() { shows++ }, func(string) {})
	if shows != 1 {
		t.Fatalf("queued requests: shows = %d", shows)
	}
	window.setHandlers(func() { shows++ }, func(string) {})
	if shows != 1 {
		t.Fatal("an already delivered request was delivered again")
	}
}

func TestLoginSecondLaunchBeforeTheWindowExistsStaysHidden(t *testing.T) {
	window := &secondLaunchWindow{}
	window.handleSecondLaunch(application.SecondInstanceData{Args: []string{"acloud-playrooms", launchedAtLoginArgument}})
	window.setHandlers(func() { t.Fatal("login launch queued a window request") }, func(string) { t.Fatal("login launch queued a link") })
}

func TestSecondLaunchWhileTheWindowBecomesReady(t *testing.T) {
	window := &secondLaunchWindow{}
	var shows atomic.Int32
	var workers sync.WaitGroup
	workers.Go(func() { window.setHandlers(func() { shows.Add(1) }, func(string) {}) })
	workers.Go(func() { window.handleSecondLaunch(application.SecondInstanceData{}) })
	workers.Wait()
	if shows.Load() != 1 {
		t.Fatalf("shows: %d", shows.Load())
	}
}

func TestSecondLaunchDeepLink(t *testing.T) {
	link := "acloud-playrooms://rooms/ph/demo"
	if got, ok := secondLaunchDeepLink([]string{"acloud-playrooms", link}); !ok || got != link {
		t.Fatalf("got %q, %v", got, ok)
	}
	// The first argument is the executable, never a link.
	if _, ok := secondLaunchDeepLink([]string{link}); ok {
		t.Fatal("the executable name was read as a link")
	}
	if _, ok := secondLaunchDeepLink([]string{"acloud-playrooms", "-x", "https://example.com"}); ok {
		t.Fatal("a foreign URL was read as a link")
	}
	if _, ok := secondLaunchDeepLink(nil); ok {
		t.Fatal("no arguments gave a link")
	}
}

func TestHandleSecondLaunchOpensTheDeepLink(t *testing.T) {
	var links []string
	shows := 0
	window := &secondLaunchWindow{}
	window.setHandlers(func() { shows++ }, func(link string) { links = append(links, link) })
	link := "acloud-playrooms://connect/ph/demo"
	window.handleSecondLaunch(application.SecondInstanceData{Args: []string{"acloud-playrooms", link}})
	if len(links) != 1 || links[0] != link {
		t.Fatalf("links: %v", links)
	}
	if shows != 0 {
		t.Fatal("the link handler is expected to show the window itself")
	}
	window.handleSecondLaunch(application.SecondInstanceData{Args: []string{"acloud-playrooms"}})
	if shows != 1 || len(links) != 1 {
		t.Fatalf("plain launch: shows %d, links %v", shows, links)
	}
}

func TestSecondLaunchDeepLinkBeforeTheWindowExists(t *testing.T) {
	window := &secondLaunchWindow{}
	link := "acloud-playrooms://rooms/ph/demo"
	window.handleSecondLaunch(application.SecondInstanceData{Args: []string{"acloud-playrooms", link}})
	window.handleSecondLaunch(application.SecondInstanceData{Args: []string{"acloud-playrooms"}})
	var links []string
	shows := 0
	window.setHandlers(func() { shows++ }, func(link string) { links = append(links, link) })
	if len(links) != 1 || links[0] != link || shows != 1 {
		t.Fatalf("links %v, shows %d", links, shows)
	}
	window.setHandlers(func() { shows++ }, func(link string) { links = append(links, link) })
	if len(links) != 1 || shows != 1 {
		t.Fatal("queued requests were delivered twice")
	}
}
