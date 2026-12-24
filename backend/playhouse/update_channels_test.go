package playhouse

import (
	"slices"
	"testing"

	"github.com/avisi-cloud/acloud-playrooms/backend/cli"
)

func TestBuildListUpdateChannelsArguments(t *testing.T) {
	want := []string{"update-channels", "get", "-o", "json"}
	if got := buildListUpdateChannelsArguments(); !slices.Equal(got, want) {
		t.Fatalf("got %v, want %v", got, want)
	}
}

func TestDecodeUpdateChannels(t *testing.T) {
	entries, err := decodeUpdateChannels(cli.Result{Stdout: `[
		{"name":"regular","available":true,"kubernetesClusterVersion":"v1.34.1"},
		{"name":"rapid","available":false,"kubernetesClusterVersion":"v1.35.0"}]`})
	if err != nil {
		t.Fatal(err)
	}
	if len(entries) != 2 {
		t.Fatalf("got %+v", entries)
	}
	regular, rapid := entries[0], entries[1]
	if regular.Name != "regular" || regular.KubernetesClusterVersion != "v1.34.1" ||
		regular.Available == nil || !*regular.Available {
		t.Fatalf("regular decoded wrong: %+v", regular)
	}
	if rapid.Available == nil || *rapid.Available {
		t.Fatalf("rapid must be reported unavailable: %+v", rapid)
	}
}

func TestDecodeUpdateChannelsKeepsAMissingAvailableUnknown(t *testing.T) {
	entries, err := decodeUpdateChannels(cli.Result{Stdout: `[{"name":"regular","kubernetesClusterVersion":"v1.34.1"}]`})
	if err != nil || len(entries) != 1 || entries[0].Available != nil {
		t.Fatalf("got %+v, %v", entries, err)
	}
}

func TestDecodeUpdateChannelsKeepsAnEmptyListEmpty(t *testing.T) {
	entries, err := decodeUpdateChannels(cli.Result{Stdout: `[]`})
	if err != nil || len(entries) != 0 {
		t.Fatalf("got %+v, %v", entries, err)
	}
}

func TestDecodeUpdateChannelsRejectsTableOutput(t *testing.T) {
	if _, err := decodeUpdateChannels(cli.Result{Stdout: "NAME VERSION AVAILABLE\nregular v1.34.1 true\n"}); err == nil {
		t.Fatal("expected a parse error for non-JSON output")
	}
}
