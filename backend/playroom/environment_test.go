package playroom

import (
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

func TestCreateRequiresConfirmationForEachMissingEnvironmentKey(t *testing.T) {
	t.Setenv("MISSING_DEMO", "")
	os.Unsetenv("MISSING_DEMO")
	err := Create(context.Background(), "", CreateInput{EnvVars: []string{"MISSING_DEMO"}, MissingEnvironmentConfirmed: []string{"OTHER_KEY"}})
	if err == nil || err.Error() != "MISSING_DEMO is not set. Create without it?" {
		t.Fatalf("unexpected error: %v", err)
	}
}

func TestEnvironmentOptionsNeverBecomeArguments(t *testing.T) {
	arguments := strings.Join(buildCreateArguments(CreateInput{Name: "demo", EnvVars: []string{"DEMO_API_KEY"}, ReadVariablesFromLoginShell: true, MissingEnvironmentConfirmed: []string{"DEMO_API_KEY"}}), " ")
	if !strings.Contains(arguments, "--env DEMO_API_KEY") || strings.Contains(arguments, "shell") || strings.Contains(arguments, "confirmed") {
		t.Fatal(arguments)
	}
}

func TestCreateUsesOnlyRequestedShellValuesAndHonorsMissingConfirmation(t *testing.T) {
	directory := t.TempDir()
	t.Setenv("HOME", directory)
	t.Setenv("XDG_CONFIG_HOME", filepath.Join(directory, ".config"))
	t.Setenv("DEMO_API_KEY", "app-private")
	binary := filepath.Join(directory, "acloud-fake")
	script := `#!/bin/sh
if [ "$EXPECT_PRESENT" = yes ]; then
 test "$DEMO_API_KEY" = shell-private || exit 2
else
 test "${DEMO_API_KEY+x}" != x || exit 3
fi
test "${UNREQUESTED_DEMO+x}" != x || exit 4
for argument in "$@"; do
 case "$argument" in *shell-private*|*app-private*) exit 5;; esac
done
`
	if err := os.WriteFile(binary, []byte(script), 0o700); err != nil {
		t.Fatal(err)
	}
	t.Setenv("ACLOUD_BINARY", binary)
	shell := filepath.Join(directory, "shell-fake")
	t.Setenv("SHELL", shell)
	input := CreateInput{Name: "demo", EnvVars: []string{"DEMO_API_KEY"}, ReadVariablesFromLoginShell: true}
	if err := os.WriteFile(shell, []byte("#!/bin/sh\nprintf 'DEMO_API_KEY=shell-private\\000UNREQUESTED_DEMO=private\\000'\n"), 0o700); err != nil {
		t.Fatal(err)
	}
	t.Setenv("EXPECT_PRESENT", "yes")
	if err := Create(context.Background(), "", input); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(shell, []byte("#!/bin/sh\nprintf 'UNREQUESTED_DEMO=private\\000'\n"), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := Create(context.Background(), "", input); err == nil || !strings.Contains(err.Error(), "DEMO_API_KEY is not set") {
		t.Fatalf("missing key was not refused: %v", err)
	}
	input.MissingEnvironmentConfirmed = []string{"DEMO_API_KEY"}
	t.Setenv("EXPECT_PRESENT", "no")
	if err := Create(context.Background(), "", input); err != nil {
		t.Fatal(err)
	}
	if os.Getenv("DEMO_API_KEY") != "app-private" {
		t.Fatal("parent environment changed")
	}
}

func TestCreatePassesGitTokensOnlyWhenEnabledAndNeverAsArguments(t *testing.T) {
	// Isolate the default runner's cached executable from other command tests.
	if os.Getenv("TEST_GIT_TOKEN_CHILD") != "yes" {
		command := exec.Command(os.Args[0], "-test.run=^TestCreatePassesGitTokensOnlyWhenEnabledAndNeverAsArguments$")
		command.Env = append(os.Environ(), "TEST_GIT_TOKEN_CHILD=yes")
		if output, err := command.CombinedOutput(); err != nil {
			t.Fatalf("isolated fake create: %v\n%s", err, output)
		}
		return
	}

	directory := t.TempDir()
	t.Setenv("HOME", directory)
	t.Setenv("XDG_CONFIG_HOME", filepath.Join(directory, ".config"))
	t.Setenv("PATH", directory)
	t.Setenv("GITHUB_TOKEN", "parent-token")
	auth := filepath.Join(directory, "gh")
	if err := os.WriteFile(auth, []byte("#!/bin/sh\ntest \"$*\" = 'auth token --hostname github.com' || exit 9\necho called >> \"$HOME/auth-calls\"\necho fake-create-token\n"), 0o700); err != nil {
		t.Fatal(err)
	}
	child := filepath.Join(directory, "acloud")
	script := `#!/bin/sh
if [ "$EXPECT_AUTO_TOKEN" = yes ]; then
 test "$GITHUB_TOKEN" = fake-create-token || exit 2
else
 test "$GITHUB_TOKEN" = parent-token || exit 3
fi
for argument in "$@"; do
 case "$argument" in *fake-create-token*) exit 4;; esac
done
`
	if err := os.WriteFile(child, []byte(script), 0o700); err != nil {
		t.Fatal(err)
	}
	t.Setenv("ACLOUD_BINARY", child)
	input := CreateInput{Name: "demo", GitRepos: []string{"https://github.com/team/repo.git"}}
	if err := Create(context.Background(), "", input); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(directory, "auth-calls")); !os.IsNotExist(err) {
		t.Fatal("off setting read a token")
	}
	input.PassGitTokens = true
	t.Setenv("EXPECT_AUTO_TOKEN", "yes")
	if err := Create(context.Background(), "", input); err != nil {
		t.Fatal(err)
	}
	preview := strings.Join(PreviewCreate(input), " ")
	if !strings.Contains(preview, "--env GITHUB_TOKEN") || strings.Contains(preview, "fake-create-token") {
		t.Fatal("unsafe or incorrect preview")
	}
	if os.Getenv("GITHUB_TOKEN") != "parent-token" {
		t.Fatal("parent token changed")
	}
	if err := os.WriteFile(auth, []byte("#!/bin/sh\necho private-failure >&2\nexit 1\n"), 0o700); err != nil {
		t.Fatal(err)
	}
	err := Create(context.Background(), "", input)
	if err == nil || !strings.Contains(err.Error(), "gh auth login --hostname github.com") || strings.Contains(err.Error(), "private-failure") {
		t.Fatal("token failure was not blocked safely")
	}
}
