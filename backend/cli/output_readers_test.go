package cli_test

import (
	"context"
	"os"
	"testing"

	"github.com/avisi-cloud/acloud-playrooms/backend/config"
	"github.com/avisi-cloud/acloud-playrooms/backend/playhouse"
	"github.com/avisi-cloud/acloud-playrooms/backend/playroom"
)

func TestJSONReadersRejectTruncatedOutput(t *testing.T) {
	ctx := context.Background()
	cluster := playhouse.ClusterReadInput{Identity: "00000000-0000-0000-0000-000000000001"}
	readers := []struct {
		name string
		read func() error
	}{
		{"contexts", func() error { _, err := config.ListContexts(ctx); return err }},
		{"organisations", func() error { _, err := config.ListOrganisations(ctx); return err }},
		{"playroom defaults", func() error { _, err := playroom.Defaults(ctx); return err }},
		{"playrooms", func() error { _, err := playroom.List(ctx, playroom.ListInput{}); return err }},
		{"playhouses", func() error { _, err := playhouse.List(ctx); return err }},
		{"environments", func() error { _, err := playhouse.ListEnvironments(ctx); return err }},
		{"cloud accounts", func() error { _, err := playhouse.ListCloudAccounts(ctx); return err }},
		{"cluster versions", func() error { _, err := playhouse.ListClusterVersions(ctx); return err }},
		{"node pools", func() error { _, err := playhouse.ListNodePools(ctx, cluster); return err }},
		{"cluster", func() error { _, err := playhouse.GetCluster(ctx, cluster); return err }},
	}
	t.Setenv("ACLOUD_BINARY", os.Args[0])
	for _, script := range []string{"large-json-stdout", "large-json-stderr"} {
		t.Run(script, func(t *testing.T) {
			t.Setenv("ACLOUD_CLI_RUNNER_FAKE", script)
			for _, reader := range readers {
				t.Run(reader.name, func(t *testing.T) {
					if err := reader.read(); err == nil || err.Error() != "acloud printed more than 4 MiB; the output was cut" {
						t.Fatalf("read error = %v, want the capture-limit error before decoding", err)
					}
				})
			}
		})
	}
}
