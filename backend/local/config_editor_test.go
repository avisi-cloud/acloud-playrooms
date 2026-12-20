package local

import (
	"context"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
)

func TestOpenAcloudConfigInEditor(t *testing.T) {
	executable := "xdg-open"
	var prefix string
	switch runtime.GOOS {
	case "linux":
	case "darwin":
		executable = "open"
		prefix = "-t\n"
	default:
		t.Skip("no native file opener")
	}
	directory := t.TempDir()
	record := filepath.Join(directory, "arguments")
	t.Setenv("ACLOUD_EDITOR_TEST_ARGUMENTS", record)
	t.Setenv("PATH", directory)
	if err := os.WriteFile(filepath.Join(directory, executable),
		[]byte("#!/bin/sh\nprintf '%s\\n' \"$@\" > \"$ACLOUD_EDITOR_TEST_ARGUMENTS\"\n"), 0700); err != nil {
		t.Fatal(err)
	}
	home, err := os.UserHomeDir()
	if err != nil {
		t.Fatal(err)
	}
	for _, test := range []struct {
		name        string
		primary     string
		alternative string
		want        string
	}{
		{"primary", filepath.Join(directory, "primary config.yaml"), "other.yaml", filepath.Join(directory, "primary config.yaml")},
		{"alternative", "", filepath.Join(directory, "other.yaml"), filepath.Join(directory, "other.yaml")},
		{"default", "", "", filepath.Join(home, ".acloud.yaml")},
	} {
		t.Run(test.name, func(t *testing.T) {
			t.Setenv("ACLOUDCONFIG", test.primary)
			t.Setenv("ACLOUD_CONFIG", test.alternative)
			if err := OpenAcloudConfigInEditor(context.Background()); err != nil {
				t.Fatal(err)
			}
			contents, err := os.ReadFile(record)
			if err != nil {
				t.Fatal(err)
			}
			if got := strings.TrimSuffix(string(contents), "\n"); got != prefix+test.want {
				t.Errorf("editor arguments = %q, want %q", got, prefix+test.want)
			}
		})
	}
}
