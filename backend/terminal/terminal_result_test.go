package terminal

import (
	"context"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"testing"
	"time"

	"github.com/avisi-cloud/acloud-playrooms/backend/cli"
)

func TestBrowserLoginReturnsTheTerminalExitStatus(t *testing.T) {
	binary := filepath.Join(t.TempDir(), "acloud CLI")
	if err := os.WriteFile(binary, []byte(`#!/bin/sh
if [ "$2" = "success" ]; then exit 0; fi
echo 'Error: store the access token of context "demo": no keyring' >&2
echo 'To store it in plain text in the config file instead, log in with: acloud auth login --insecure-storage' >&2
exit 3
`), 0o700); err != nil {
		t.Fatal(err)
	}
	savedHandoff, savedResolver := handOff, resolveExecutable
	t.Cleanup(func() { handOff, resolveExecutable = savedHandoff, savedResolver })
	resolveExecutable = func() (string, error) { return binary, nil }
	handOff = func(_ Emulator, line string) error {
		command := exec.Command("/bin/sh", "-c", line)
		if err := command.Start(); err != nil {
			return err
		}
		go func() { _ = command.Wait() }()
		return nil
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := runBrowserLogin(ctx, Default, []string{"auth", "success"}); err != nil {
		t.Fatal(err)
	}
	err := runBrowserLogin(ctx, Default, []string{"auth", "login"})
	var exit *cli.ExitError
	if !errors.As(err, &exit) || exit.ExitCode != 3 {
		t.Fatalf("got %v, want exit 3", err)
	}
	problem := exit.CredentialStoreProblem()
	if problem == nil || problem.Kind != cli.CredentialStoreCannotStore ||
		problem.SuggestedCommand != "acloud auth login --insecure-storage" {
		t.Fatalf("credential store problem = %+v", problem)
	}
}
