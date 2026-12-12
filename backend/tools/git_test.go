package tools

import (
	"os"
	"path/filepath"
	"testing"
)

func TestFindGitCommandUsesAbsoluteExecutablePathsInOrder(t *testing.T) {
	directory := t.TempDir()
	path := filepath.Join(directory, "glab")
	if err := os.WriteFile(path, []byte("#!/bin/sh\nexit 0\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	if got := findGitCommand("glab", []string{".", directory}); got != "" {
		t.Fatal("non-executable accepted")
	}
	if err := os.Chmod(path, 0o700); err != nil {
		t.Fatal(err)
	}
	if got := findGitCommand("glab", []string{".", "/missing", directory}); got != path {
		t.Fatalf("got %q", got)
	}
	if got := findGitCommand("gh", []string{directory}); got != "" {
		t.Fatal("missing binary accepted")
	}
}
