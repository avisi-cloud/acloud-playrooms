package tools

import (
	"context"
	"errors"
	"strings"
	"testing"
)

func fakeGlab(t *testing.T, binary string, responses map[string]string, failing map[string]bool) {
	t.Helper()
	previousLook, previousRun := lookGlab, runGlab
	t.Cleanup(func() { lookGlab, runGlab = previousLook, previousRun })
	lookGlab = func() string { return binary }
	runGlab = func(_ context.Context, _ string, args ...string) ([]byte, error) {
		key := args[0]
		if failing[key] {
			return []byte(responses[key]), errors.New("exit status 1")
		}
		return []byte(responses[key]), nil
	}
}

func TestSearchGitLabProjectsWithoutGlab(t *testing.T) {
	fakeGlab(t, "", nil, nil)
	search := SearchGitLabProjects(context.Background(), "api")
	if search.Available || !strings.Contains(search.Message, "not installed") {
		t.Fatalf("search = %+v, want not installed", search)
	}
}

func TestSearchGitLabProjectsNotLoggedIn(t *testing.T) {
	fakeGlab(t, "/fake/glab", map[string]string{"auth": "You are not logged in"}, map[string]bool{"auth": true})
	search := SearchGitLabProjects(context.Background(), "api")
	if search.Available || !strings.Contains(search.Message, "not logged in") {
		t.Fatalf("search = %+v, want not logged in", search)
	}
}

func TestSearchGitLabProjectsParsesHits(t *testing.T) {
	fakeGlab(t, "/fake/glab", map[string]string{
		"auth": "gitlab.example.com\n  ✓ Logged in to gitlab.example.com as someone\n",
		"api":  `[{"path_with_namespace":"team/api","description":" The API ","http_url_to_repo":"https://gitlab.example.com/team/api.git"}]`,
	}, nil)
	search := SearchGitLabProjects(context.Background(), "api")
	if !search.Available || search.Host != "gitlab.example.com" {
		t.Fatalf("search = %+v, want available on gitlab.example.com", search)
	}
	if len(search.Projects) != 1 || search.Projects[0].Description != "The API" || search.Projects[0].CloneURL != "https://gitlab.example.com/team/api.git" {
		t.Fatalf("projects = %+v", search.Projects)
	}
}

func TestSearchGitLabProjectsEmptyTextSkipsTheRequest(t *testing.T) {
	fakeGlab(t, "/fake/glab", map[string]string{"auth": "gitlab.example.com\n"}, map[string]bool{"api": true})
	search := SearchGitLabProjects(context.Background(), "  ")
	if !search.Available || len(search.Projects) != 0 || search.Message != "" {
		t.Fatalf("search = %+v, want available and empty", search)
	}
}

func TestSearchGitLabProjectsReportsAFailedRequest(t *testing.T) {
	fakeGlab(t, "/fake/glab", map[string]string{"auth": "gitlab.example.com\n", "api": "404 Not Found"}, map[string]bool{"api": true})
	search := SearchGitLabProjects(context.Background(), "api")
	if !strings.Contains(search.Message, "404 Not Found") {
		t.Fatalf("search = %+v, want the glab error", search)
	}
}
