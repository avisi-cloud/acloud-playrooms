package clitest

import (
	"os"
	"path/filepath"
	"sync"
	"testing"
)

var (
	fakeOnce      sync.Once
	fakeDirectory string
	fakeErr       error
)

// FakeAcloud points ACLOUD_BINARY at a script that prints stdout and exits 0,
// so a reader can be run end to end against any output.
//
// The runner caches the binary path for the life of the process, so the script
// lives in one directory that every test of the process reuses; only the text
// it prints changes. The small directory is left in the temp directory.
func FakeAcloud(t *testing.T, stdout string) {
	t.Helper()
	fakeOnce.Do(func() {
		fakeDirectory, fakeErr = os.MkdirTemp("", "acloud-fake-")
		if fakeErr != nil {
			return
		}
		script := "#!/bin/sh\ncat '" + filepath.Join(fakeDirectory, "output") + "'\n"
		fakeErr = os.WriteFile(filepath.Join(fakeDirectory, "acloud"), []byte(script), 0o700)
	})
	if fakeErr != nil {
		t.Fatal(fakeErr)
	}
	if err := os.WriteFile(filepath.Join(fakeDirectory, "output"), []byte(stdout), 0o600); err != nil {
		t.Fatal(err)
	}
	t.Setenv("ACLOUD_BINARY", filepath.Join(fakeDirectory, "acloud"))
}
