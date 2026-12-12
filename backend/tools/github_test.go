package tools

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"
)

func fakeGh(t *testing.T, binary string, responses map[string]string, failing map[string]bool) *int {
	t.Helper()
	previousLook, previousRun := lookGh, runGh
	gitHubList.fetchedAt = time.Time{}
	t.Cleanup(func() { lookGh, runGh = previousLook, previousRun; gitHubList.fetchedAt = time.Time{} })
	lookGh = func() string { return binary }
	apiCalls := 0
	runGh = func(_ context.Context, _ string, args ...string) ([]byte, error) {
		key := args[0]
		if key == "api" {
			apiCalls++
		}
		if failing[key] {
			return []byte(responses[key]), errors.New("exit status 1")
		}
		return []byte(responses[key]), nil
	}
	return &apiCalls
}

const fakeGhList = `{"path":"acme/api","description":" The API ","cloneUrl":"https://github.com/acme/api.git"}
{"path":"me/dotfiles","description":null,"cloneUrl":"https://github.com/me/dotfiles.git"}
{"path":"acme/web","description":"Web app for the API","cloneUrl":"https://github.com/acme/web.git"}
`

func TestSearchGitHubRepositoriesWithoutGh(t *testing.T) {
	fakeGh(t, "", nil, nil)
	search := SearchGitHubRepositories(context.Background(), "api")
	if search.Available || !strings.Contains(search.Message, "not installed") {
		t.Fatalf("search = %+v, want not installed", search)
	}
}

func TestSearchGitHubRepositoriesNotLoggedIn(t *testing.T) {
	fakeGh(t, "/fake/gh", map[string]string{"auth": "You are not logged in"}, map[string]bool{"auth": true})
	search := SearchGitHubRepositories(context.Background(), "api")
	if search.Available || !strings.Contains(search.Message, "not logged in") {
		t.Fatalf("search = %+v, want not logged in", search)
	}
}

func TestSearchGitHubRepositoriesFiltersByPathAndDescription(t *testing.T) {
	fakeGh(t, "/fake/gh", map[string]string{"auth": "github.com\n  ✓ Logged in to github.com account me (keyring)\n", "api": fakeGhList}, nil)
	search := SearchGitHubRepositories(context.Background(), "API")
	if !search.Available || search.Host != "github.com" {
		t.Fatalf("search = %+v, want available on github.com", search)
	}
	if len(search.Repositories) != 2 || search.Repositories[0].Path != "acme/api" || search.Repositories[0].Description != "The API" || search.Repositories[1].Path != "acme/web" {
		t.Fatalf("repositories = %+v", search.Repositories)
	}
	if search.Repositories[0].CloneURL != "https://github.com/acme/api.git" {
		t.Fatalf("clone URL = %q", search.Repositories[0].CloneURL)
	}
}

func TestSearchGitHubRepositoriesKeepsTheListBetweenSearches(t *testing.T) {
	calls := fakeGh(t, "/fake/gh", map[string]string{"auth": "github.com\n", "api": fakeGhList}, nil)
	SearchGitHubRepositories(context.Background(), "a")
	SearchGitHubRepositories(context.Background(), "ap")
	if *calls != 1 {
		t.Fatalf("api calls = %d, want 1", *calls)
	}
}

func TestSearchGitHubRepositoriesEmptyTextSkipsTheRequest(t *testing.T) {
	fakeGh(t, "/fake/gh", map[string]string{"auth": "github.com\n"}, map[string]bool{"api": true})
	search := SearchGitHubRepositories(context.Background(), "  ")
	if !search.Available || len(search.Repositories) != 0 || search.Message != "" {
		t.Fatalf("search = %+v, want available and empty", search)
	}
}

func TestSearchGitHubRepositoriesReportsAFailedRequest(t *testing.T) {
	fakeGh(t, "/fake/gh", map[string]string{"auth": "github.com\n", "api": "gh: Bad credentials (HTTP 401)"}, map[string]bool{"api": true})
	search := SearchGitHubRepositories(context.Background(), "api")
	if !strings.Contains(search.Message, "Bad credentials") || len(search.Repositories) != 0 {
		t.Fatalf("search = %+v, want the gh error", search)
	}
}

func TestSearchGitHubRepositoriesReportsUnreadableOutput(t *testing.T) {
	fakeGh(t, "/fake/gh", map[string]string{"auth": "github.com\n", "api": "not json"}, nil)
	search := SearchGitHubRepositories(context.Background(), "api")
	if !strings.Contains(search.Message, "cannot read") {
		t.Fatalf("search = %+v, want unreadable output", search)
	}
}
