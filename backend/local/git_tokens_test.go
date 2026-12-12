package local

import (
	"bytes"
	"context"
	"encoding/json"
	"log"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"

	"github.com/avisi-cloud/acloud-playrooms/backend/cli"
)

func fakeGitTokenCommand(t *testing.T, script string) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "git-auth-fake")
	if err := os.WriteFile(path, []byte("#!/bin/sh\n"+script), 0o700); err != nil {
		t.Fatal(err)
	}
	return path
}

func TestGitTokenCommandsUseHostAndHelpOnlyForDetection(t *testing.T) {
	for _, test := range []struct{ name, repository, script, assignment string }{
		{"glab auth", "https://gitlab.example/team/repo.git@feature/x", `case "$*" in
 'auth token --help') echo 'Usage: glab auth token [flags]';;
 'auth token --hostname gitlab.example') echo fake-glab-secret;;
 *) exit 7;; esac`, "GITLAB_TOKEN=fake-glab-secret"},
		{"glab config", "git@gitlab.example:team/repo.git", `case "$*" in
 'auth token --help') echo 'Usage: glab auth <command>';;
 'config get --help') echo 'Usage: glab config get <key> --host';;
 'config get token --host gitlab.example') echo fake-config-secret;;
 *) exit 7;; esac`, "GITLAB_TOKEN=fake-config-secret"},
		{"gh", "ssh://git@github.com/team/repo.git", `test "$*" = 'auth token --hostname github.com' || exit 7
echo fake-gh-secret`, "GITHUB_TOKEN=fake-gh-secret"},
	} {
		t.Run(test.name, func(t *testing.T) {
			binary := fakeGitTokenCommand(t, test.script)
			environment := Environment{}
			check := GitTokenCheck{}
			err := environment.resolveGitTokens(context.Background(), []string{test.repository, test.repository}, nil, &check, func(string) string { return binary })
			if err != nil {
				t.Fatal(err)
			}
			if len(environment.values) != 1 || environment.values[0] != test.assignment || len(check.Presence) != 2 {
				t.Fatal("incorrect token environment or presence")
			}
			public, _ := json.Marshal(struct {
				Environment Environment
				Check       GitTokenCheck
			}{environment, check})
			if strings.Contains(string(public), strings.SplitN(test.assignment, "=", 2)[1]) {
				t.Fatal("token in public model")
			}
		})
	}
}

func TestGitTokensRespectManualForwarding(t *testing.T) {
	for _, key := range []string{"GITLAB_TOKEN", "GITHUB_TOKEN", "GH_TOKEN"} {
		repository := "https://github.com/team/repo"
		if key == "GITLAB_TOKEN" {
			repository = "https://gitlab.example/team/repo"
		}
		for _, entry := range []string{key, key + "=manual-secret"} {
			environment := Environment{}
			check := GitTokenCheck{}
			err := environment.resolveGitTokens(context.Background(), []string{repository}, []string{entry}, &check, func(string) string { t.Fatal("manual token invoked auth command"); return "" })
			if err != nil || len(environment.values) != 0 || check.Presence[0].Status != GitTokenManual || len(GitTokenEnvironmentKeys([]string{repository}, []string{entry})) != 0 {
				t.Fatal("manual forwarding not honored")
			}
		}
	}
}

func TestGitTokenFailuresNeverExposeCommandOutput(t *testing.T) {
	for _, script := range []string{
		"echo fake-secret-on-stderr >&2; echo fake-secret-on-stdout; exit 1",
		"if [ \"$*\" = 'auth token --help' ]; then echo 'glab auth token'; fi",
		"if [ \"$*\" = 'auth token --help' ]; then echo 'glab auth token'; else printf 'fake-secret\\nsecond-line'; fi",
	} {
		binary := fakeGitTokenCommand(t, script)
		environment := Environment{}
		check := GitTokenCheck{}
		var logs bytes.Buffer
		previous := log.Writer()
		log.SetOutput(&logs)
		err := environment.resolveGitTokens(context.Background(), []string{"https://gitlab.example/team/repo"}, nil, &check, func(string) string { return binary })
		log.SetOutput(previous)
		if err == nil || !strings.Contains(err.Error(), "glab auth login --hostname gitlab.example") {
			t.Fatal("missing login remedy")
		}
		public, _ := json.Marshal(check)
		if strings.Contains(string(public)+err.Error()+logs.String(), "fake-secret") || len(environment.values) != 0 {
			t.Fatal("failed token leaked")
		}
	}
}

func TestGitTokensRejectUnavailableCommandsAndCanceledReads(t *testing.T) {
	for _, binary := range []string{"", fakeGitTokenCommand(t, "echo fake-secret; exit 1")} {
		ctx, cancel := context.WithCancel(context.Background())
		cancel()
		environment := Environment{}
		if err := environment.resolveGitTokens(ctx, []string{"https://github.com/team/repo"}, nil, &GitTokenCheck{}, func(string) string { return binary }); err == nil {
			t.Fatal("missing token was accepted")
		}
	}
}

func TestGitTokensRefuseDifferentHostsForOneVariable(t *testing.T) {
	binary := fakeGitTokenCommand(t, "case \"$*\" in *--help) echo 'glab auth token';; *) echo fake-secret;; esac")
	environment := Environment{}
	err := environment.resolveGitTokens(context.Background(), []string{"https://gitlab.one/team/repo", "https://gitlab.two/team/repo"}, nil, &GitTokenCheck{}, func(string) string { return binary })
	if err == nil || !strings.Contains(err.Error(), "one host") {
		t.Fatal("host collision was accepted")
	}
}

func TestGitTokenNeverReachesPreviewEventsResultsErrorsOrLogs(t *testing.T) {
	binary := fakeGitTokenCommand(t, "echo fake-private-token")
	environment := Environment{}
	check := GitTokenCheck{}
	if err := environment.resolveGitTokens(context.Background(), []string{"https://github.com/team/repo"}, nil, &check, func(string) string { return binary }); err != nil {
		t.Fatal(err)
	}
	child := fakeGitTokenCommand(t, `test "$GITHUB_TOKEN" = fake-private-token || exit 7
printf '%s\n' "$GITHUB_TOKEN"
printf 'Error: %s\n' "$GITHUB_TOKEN" >&2
exit 1`)
	var exposed, logs bytes.Buffer
	var eventMutex sync.Mutex
	previous := log.Writer()
	log.SetOutput(&logs)
	defer log.SetOutput(previous)
	runner := cli.New(cli.WithExecutable(child), cli.WithEmitter(func(event cli.Event) {
		eventMutex.Lock()
		defer eventMutex.Unlock()
		encoded, _ := json.Marshal(event)
		exposed.Write(encoded)
	}))
	arguments := []string{"playroom", "create", "demo", "--env", "GITHUB_TOKEN"}
	for _, operationID := range []string{"", "fake-create"} {
		result, err := runner.Run(context.Background(), arguments, cli.Options{OperationID: operationID, Environment: environment.ChildEnvironment()})
		if err == nil || result.ExitCode != 1 {
			t.Fatal("fake child was not run")
		}
		encoded, _ := json.Marshal(struct {
			Result      cli.Result
			Check       GitTokenCheck
			Environment Environment
			Error       error
			Preview     []string
		}{result, check, environment, err, cli.ShellPreview(arguments)})
		exposed.Write(encoded)
		exposed.WriteString(err.Error())
	}
	if strings.Contains(exposed.String()+logs.String(), "fake-private-token") {
		t.Fatal("token escaped backend private memory")
	}
	if os.Getenv("GITHUB_TOKEN") == "fake-private-token" {
		t.Fatal("parent environment changed")
	}
}

func TestGitRepositoryHost(t *testing.T) {
	for input, want := range map[string]string{
		"https://GitHub.com/team/repo.git@feature/x":       "github.com",
		"ssh://git@gitlab.example:2222/team/repo.git@main": "gitlab.example",
		"git@gitlab.example:team/repo.git":                 "gitlab.example",
		"/local/repository":                                "",
		"file:///local/repo":                               "",
	} {
		if got := gitRepositoryHost(input); got != want {
			t.Errorf("host of %q = %q, want %q", input, got, want)
		}
	}
}

func TestGitTokensRefuseMixedProvidersBeforeReadingCredentials(t *testing.T) {
	for _, entries := range [][]string{nil, {"GITLAB_TOKEN"}} {
		environment := Environment{}
		err := environment.resolveGitTokens(context.Background(), []string{"https://gitlab.example/team/repo", "https://github.com/team/repo"}, entries, &GitTokenCheck{}, func(string) string { t.Fatal("ambiguous clone token invoked auth command"); return "" })
		if err == nil || !strings.Contains(err.Error(), "one clone token") {
			t.Fatal("mixed providers were accepted")
		}
	}
}

func TestGitTokenCheckReportsEveryRepositoryWhenBlocked(t *testing.T) {
	// Mixed-provider refusal happens before discovery, so this never reads real credentials.
	repositories := []string{"https://github.com/team/repo", "https://gitlab.example/team/repo"}
	check := CheckGitTokens(context.Background(), repositories, nil)
	if check.Problem == "" || len(check.Presence) != len(repositories) {
		t.Fatal("incomplete blocked status")
	}
	for index, presence := range check.Presence {
		if presence.Repository != repositories[index] || presence.Status != GitTokenUnavailable {
			t.Fatal("unexpected blocked status")
		}
	}
}
