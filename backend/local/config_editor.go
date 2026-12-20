package local

import (
	"context"
	"fmt"
	"os/exec"
	"path/filepath"
	"runtime"
)

func OpenAcloudConfigInEditor(ctx context.Context) error {
	path, err := acloudConfigPath()
	if err != nil {
		return err
	}
	path, err = filepath.Abs(path)
	if err != nil {
		return err
	}

	var command *exec.Cmd
	switch runtime.GOOS {
	case "darwin":
		command = exec.CommandContext(ctx, "open", "-t", path)
	case "linux":
		command = exec.CommandContext(ctx, "xdg-open", path)
	default:
		return fmt.Errorf("opening the acloud config in an editor is unsupported on %s", runtime.GOOS)
	}
	if err := command.Run(); err != nil {
		return fmt.Errorf("open acloud config: %w", err)
	}
	return nil
}
