package config

import (
	"context"
	"errors"
	"slices"
	"testing"

	"github.com/avisi-cloud/acloud-playrooms/backend/cli"
	"github.com/avisi-cloud/acloud-playrooms/backend/cli/clitest"
)

func TestPlayhouseArguments(t *testing.T) {
	if got, want := buildCurrentPlayhouseArguments(), []string{"config", "current-playhouse"}; !slices.Equal(got, want) {
		t.Errorf("current = %q, want %q", got, want)
	}
	if got, want := buildUsePlayhouseArguments("  playhouse-demo "), []string{"config", "use-playhouse", "playhouse-demo"}; !slices.Equal(got, want) {
		t.Errorf("use = %q, want %q", got, want)
	}
}

func TestCurrentPlayhouseReadsTheSlugAcloudPrints(t *testing.T) {
	clitest.FakeAcloud(t, "playhouse-demo\n")
	slug, err := CurrentPlayhouse(context.Background())
	if err != nil || slug != "playhouse-demo" {
		t.Fatalf("slug = %q, err = %v", slug, err)
	}
}

// acloud prints "no cached playhouse set" on stderr and nothing on stdout.
func TestCurrentPlayhouseIsEmptyWhenAcloudHasNone(t *testing.T) {
	clitest.FakeAcloud(t, "")
	slug, err := CurrentPlayhouse(context.Background())
	if err != nil || slug != "" {
		t.Fatalf("slug = %q, err = %v", slug, err)
	}
}

func TestOnlyAMissingCommandCountsAsMissing(t *testing.T) {
	missing := &cli.ExitError{ExitCode: 1, Stderr: "Error: unknown command \"current-playhouse\" for \"acloud config\"\n"}
	if err := describePlayhouseCommandFailure(missing); !errors.Is(err, ErrPlayhouseCommandsMissing) {
		t.Errorf("unknown command = %v, want ErrPlayhouseCommandsMissing", err)
	}
	other := &cli.ExitError{ExitCode: 1, Stderr: "Error: save config: permission denied\n"}
	if err := describePlayhouseCommandFailure(other); errors.Is(err, ErrPlayhouseCommandsMissing) || err == nil {
		t.Errorf("other failure = %v, want it passed through", err)
	}
	if err := describePlayhouseCommandFailure(nil); err != nil {
		t.Errorf("nil = %v", err)
	}
}
