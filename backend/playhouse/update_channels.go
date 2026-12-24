package playhouse

import (
	"context"

	"github.com/avisi-cloud/acloud-playrooms/backend/cli"
)

// UpdateChannelEntry is one update channel, from `update-channels get -o json`.
// Available stays nil when acloud does not report it.
type UpdateChannelEntry struct {
	Name                     string `json:"name"`
	Available                *bool  `json:"available"`
	KubernetesClusterVersion string `json:"kubernetesClusterVersion"`
}

func ListUpdateChannels(ctx context.Context) ([]UpdateChannelEntry, error) {
	result, err := cli.Run(ctx, buildListUpdateChannelsArguments(), cli.Options{})
	if err != nil {
		return nil, err
	}
	if err := result.ValidateOutput(); err != nil {
		return nil, err
	}
	return decodeUpdateChannels(result)
}

func buildListUpdateChannelsArguments() []string {
	return cli.NewCommandArguments("update-channels", "get").Add("-o", "json").Build()
}

func decodeUpdateChannels(result cli.Result) ([]UpdateChannelEntry, error) {
	var entries []UpdateChannelEntry
	if err := result.DecodeJSON("update-channels get", &entries); err != nil {
		return nil, err
	}
	return entries, nil
}
