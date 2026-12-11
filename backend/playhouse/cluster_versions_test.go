package playhouse

import (
	"slices"
	"testing"

	"github.com/avisi-cloud/acloud-playrooms/backend/cli"
)

func TestBuildListClusterVersionsArguments(t *testing.T) {
	want := []string{"cluster-versions", "get", "-o", "json"}
	if got := buildListClusterVersionsArguments(); !slices.Equal(got, want) {
		t.Fatalf("got %v, want %v", got, want)
	}
}

func TestDecodeClusterVersions(t *testing.T) {
	entries, err := decodeClusterVersions(cli.Result{Stdout: `[{"version":"v1.34.1"},{"version":"v1.35.0-ame.1"}]`})
	if err != nil {
		t.Fatal(err)
	}
	want := []ClusterVersionEntry{{Version: "v1.34.1"}, {Version: "v1.35.0-ame.1"}}
	if !slices.Equal(entries, want) {
		t.Fatalf("got %+v, want %+v", entries, want)
	}
}

func TestDecodeClusterVersionsKeepsAnEmptyListEmpty(t *testing.T) {
	entries, err := decodeClusterVersions(cli.Result{Stdout: `[]`})
	if err != nil || len(entries) != 0 {
		t.Fatalf("got %+v, %v", entries, err)
	}
}

func TestDecodeClusterVersionsRejectsTableOutput(t *testing.T) {
	if _, err := decodeClusterVersions(cli.Result{Stdout: "VERSION\nv1.34.1\n"}); err == nil {
		t.Fatal("expected a parse error for non-JSON output")
	}
}
