package terminal

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"time"

	"github.com/avisi-cloud/acloud-playrooms/backend/cli"
)

// RunBrowserLogin waits for the terminal command so existing credentials cannot mask a failed login.
func RunBrowserLogin(ctx context.Context, emulator Emulator, arguments []string) error {
	if runtime.GOOS != "darwin" {
		return Open(emulator, arguments)
	}
	return runBrowserLogin(ctx, emulator, arguments)
}

func runBrowserLogin(ctx context.Context, emulator Emulator, arguments []string) error {
	line, err := commandLine(arguments)
	if err != nil {
		return err
	}
	directory, err := os.MkdirTemp("", "acloud-login-")
	if err != nil {
		return fmt.Errorf("prepare terminal login: %w", err)
	}
	defer os.RemoveAll(directory)

	stderrPath := filepath.Join(directory, "stderr")
	statusPath := filepath.Join(directory, "status")
	// Keep stdout and stderr visible in the terminal and retain only the tail of stderr for the error.
	script := "exec 3>&1 4>&2\n" +
		line + " 2>&1 1>&3 | /usr/bin/tee /dev/fd/4 | /usr/bin/tail -c 65536 > \"$1\"\n" +
		"status=${PIPESTATUS[0]}\n" +
		"printf '%s\\n' \"$status\" > \"$2.tmp\" && /bin/mv \"$2.tmp\" \"$2\"\n" +
		"exit \"$status\""
	if err := handOff(emulator, cli.Quote([]string{"/bin/bash", "-c", script, "--", stderrPath, statusPath})); err != nil {
		return fmt.Errorf("open terminal for acloud login: %w", err)
	}

	poll := time.NewTicker(100 * time.Millisecond)
	defer poll.Stop()
	for {
		data, err := os.ReadFile(statusPath)
		if err == nil {
			code, err := strconv.Atoi(strings.TrimSpace(string(data)))
			if err != nil {
				return fmt.Errorf("read terminal login exit code: %w", err)
			}
			if code == 0 {
				return nil
			}
			stderr, _ := os.ReadFile(stderrPath)
			return &cli.ExitError{Arguments: arguments, ExitCode: code, Stderr: string(stderr)}
		}
		if !errors.Is(err, os.ErrNotExist) {
			return fmt.Errorf("read terminal login result: %w", err)
		}
		select {
		case <-poll.C:
		case <-ctx.Done():
			return fmt.Errorf("the terminal login did not finish in time: %w", ctx.Err())
		}
	}
}
