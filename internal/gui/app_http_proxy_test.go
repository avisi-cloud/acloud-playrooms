//go:build gui

package gui

import (
	"os"
	"path/filepath"
	"reflect"
	"testing"
)

func TestHTTPProxyFileSizes(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "proxy.conf")
	empty := filepath.Join(dir, "empty.conf")
	if err := os.WriteFile(path, []byte("hello"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(empty, nil, 0600); err != nil {
		t.Fatal(err)
	}
	got := (&App{}).HTTPProxyFileSizes([]string{path, empty, dir, filepath.Join(dir, "missing")})
	want := map[string]int64{path: 5, empty: 0}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("sizes = %v, want %v", got, want)
	}
}
