package tools

import (
	"context"
	"errors"
	"reflect"
	"strconv"
	"strings"
	"testing"
)

type branchRunner = func(context.Context, string, ...string) ([]byte, error)

// fakeBranchTools makes glab and gh answer from canned output keyed by the api endpoint.
func fakeBranchTools(t *testing.T, glabHostName, ghHostName string, glabAnswers, ghAnswers map[string]string) (glabCalls, ghCalls *[][]string) {
	t.Helper()
	previousLookGlab, previousRunGlab, previousLookGh, previousRunGh := lookGlab, runGlab, lookGh, runGh
	t.Cleanup(func() {
		lookGlab, runGlab, lookGh, runGh = previousLookGlab, previousRunGlab, previousLookGh, previousRunGh
	})
	glabCalls, ghCalls = &[][]string{}, &[][]string{}
	fake := func(host string, answers map[string]string, calls *[][]string) branchRunner {
		return func(_ context.Context, _ string, args ...string) ([]byte, error) {
			*calls = append(*calls, args)
			if args[0] == "auth" {
				if host == "" {
					return []byte("not logged in"), errors.New("exit status 1")
				}
				return []byte(host + "\n  Logged in\n"), nil
			}
			answer, found := answers[args[1]]
			if !found {
				return []byte("404 Not Found"), errors.New("exit status 1")
			}
			return []byte(answer), nil
		}
	}
	lookGlab, lookGh = func() string { return "/fake/glab" }, func() string { return "/fake/gh" }
	runGlab, runGh = fake(glabHostName, glabAnswers, glabCalls), fake(ghHostName, ghAnswers, ghCalls)
	return glabCalls, ghCalls
}

func TestListGitBranchesGitLabPutsDefaultFirst(t *testing.T) {
	glabCalls, _ := fakeBranchTools(t, "gitlab.example.com", "", map[string]string{
		"projects/team%2Fsub%2Frepo/repository/branches?per_page=100": `[{"name":"develop","default":false},{"name":"main","default":true},{"name":"fix"}]`,
	}, nil)
	got := ListGitBranches(context.Background(), "https://gitlab.example.com/team/sub/repo.git")
	want := GitBranches{Available: true, DefaultBranch: "main", Branches: []string{"main", "develop", "fix"}}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %+v, want %+v", got, want)
	}
	for _, call := range *glabCalls {
		if call[0] != "api" && call[0] != "auth" {
			t.Fatalf("glab ran %v; only api and auth are allowed", call)
		}
	}
}

func TestListGitBranchesGitHub(t *testing.T) {
	fakeBranchTools(t, "", "github.com", nil, map[string]string{
		"repos/acme/api":                       "trunk\n",
		"repos/acme/api/branches?per_page=100": "feature\ntrunk\n",
	})
	got := ListGitBranches(context.Background(), "https://github.com/acme/api.git")
	want := GitBranches{Available: true, DefaultBranch: "trunk", Branches: []string{"trunk", "feature"}}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %+v, want %+v", got, want)
	}
}

func TestListGitBranchesIgnoresOtherHosts(t *testing.T) {
	glabCalls, ghCalls := fakeBranchTools(t, "gitlab.example.com", "github.com", nil, nil)
	got := ListGitBranches(context.Background(), "https://git.elsewhere.org/team/repo.git")
	if !reflect.DeepEqual(got, GitBranches{}) {
		t.Fatalf("got %+v, want unavailable", got)
	}
	for _, call := range append(*glabCalls, *ghCalls...) {
		if call[0] == "api" {
			t.Fatalf("an api call ran for an unknown host: %v", call)
		}
	}
}

func TestListGitBranchesIgnoresLoggedOutAndNonHttpsEntries(t *testing.T) {
	fakeBranchTools(t, "", "", nil, nil)
	for _, entry := range []string{"https://github.com/acme/api.git", "git@github.com:acme/api.git", "", "https://github.com"} {
		if got := ListGitBranches(context.Background(), entry); !reflect.DeepEqual(got, GitBranches{}) {
			t.Fatalf("%q: got %+v, want unavailable", entry, got)
		}
	}
}

func TestListGitBranchesReportsFailure(t *testing.T) {
	fakeBranchTools(t, "gitlab.example.com", "", map[string]string{}, nil)
	got := ListGitBranches(context.Background(), "https://gitlab.example.com/team/repo.git")
	if got.Available || !strings.Contains(got.Message, "404 Not Found") {
		t.Fatalf("got %+v, want a failure message", got)
	}
}

func TestListGitBranchesMarksFullPage(t *testing.T) {
	names := make([]string, gitBranchLimit)
	for index := range names {
		names[index] = "branch-" + strconv.Itoa(index)
	}
	if !branchesWithDefaultFirst(names, "").Truncated {
		t.Fatalf("a full page should be marked truncated")
	}
}
