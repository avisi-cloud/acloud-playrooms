package playhouse

import (
	"context"

	"github.com/avisi-cloud/acloud-playrooms/backend/cli"
)

// CloudAccountEntry is a cloud account from `cloud-accounts get -o json`.
// Identity is the value --cloud-account expects; the rest is for display.
type CloudAccountEntry struct {
	Identity    string
	DisplayName string
	Provider    string
	RegionSlugs []string
}

// ListCloudAccounts runs `acloud cloud-accounts get -o json` and decodes it.
func ListCloudAccounts(ctx context.Context) ([]CloudAccountEntry, error) {
	result, err := cli.Run(ctx, []string{"cloud-accounts", "get", "-o", "json"}, cli.Options{})
	if err != nil {
		return nil, err
	}
	if err := result.ValidateOutput(); err != nil {
		return nil, err
	}
	var entries []CloudAccountEntry
	if err := result.DecodeJSON("cloud-accounts get", &entries); err != nil {
		return nil, err
	}
	return entries, nil
}
