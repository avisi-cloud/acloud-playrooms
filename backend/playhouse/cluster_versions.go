package playhouse

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/avisi-cloud/acloud-playrooms/backend/cli"
)

// ClusterVersionEntry is one version a playhouse cluster can run, from `cluster-versions get -o json`.
type ClusterVersionEntry struct {
	Version string `json:"version"`
}

func ListClusterVersions(ctx context.Context) ([]ClusterVersionEntry, error) {
	result, err := cli.Run(ctx, buildListClusterVersionsArguments(), cli.Options{})
	if err != nil {
		return nil, err
	}
	if err := result.ValidateOutput(); err != nil {
		return nil, err
	}
	return decodeClusterVersions(result.Stdout)
}

func buildListClusterVersionsArguments() []string {
	return cli.NewCommandArguments("cluster-versions", "get").Add("-o", "json").Build()
}

func decodeClusterVersions(output string) ([]ClusterVersionEntry, error) {
	var entries []ClusterVersionEntry
	if err := json.Unmarshal([]byte(output), &entries); err != nil {
		return nil, fmt.Errorf("parse cluster versions: %w", err)
	}
	return entries, nil
}
