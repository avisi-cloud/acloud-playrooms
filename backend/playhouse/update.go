package playhouse

import (
	"context"

	"github.com/avisi-cloud/acloud-playrooms/backend/cli"
)

// UpdateInput is what the GUI sends for `acloud playhouse update`. A blank or
// zero field is omitted, which keeps the playhouse's current value.
//
// The node type fields and NodeCount only apply to a node pool the update has
// to add; existing pools are never resized or retyped, so send them only then.
type UpdateInput struct {
	Name          string
	UpdateChannel string
	// Exposure re-bootstraps the playhouse's SSH connectivity. Switching to
	// tailscale on a playhouse that never had it also needs the credentials
	// below; they are stored in-cluster, so a later update can omit them.
	Exposure string
	// DefaultVia switches the path playroom connect/open take when given none;
	// "auto" clears it back to each room's own exposure, blank keeps it.
	DefaultVia string
	// IP allowlist edits, applied in this order; without a terminal acloud never offers the current IP.
	ResetAllowlist             bool
	RemoveIPs                  []string
	AllowIPs                   []string
	AllowCurrentIP             bool
	TailscaleOAuthClientID     string
	TailscaleOAuthClientSecret string
	MaxPlayroomNodes           int
	MaxPrivilegedNodes         int
	// NodeType is the fallback for any added pool; a pool's own type wins over it.
	NodeType           string
	SystemNodeType     string
	PlayroomNodeType   string
	PrivilegedNodeType string
	// NodeCount is the size of the system pool, if it has to be added.
	NodeCount   int
	WaitTimeout string
}

// Update runs `acloud playhouse update`, streaming its progress to the UI.
func Update(ctx context.Context, operationID string, input UpdateInput) error {
	_, err := cli.Run(ctx, buildUpdateArguments(input), cli.Options{OperationID: operationID})
	return err
}

// buildUpdateArguments has no --yes: update never prompts without a terminal, and has no such flag.
func buildUpdateArguments(input UpdateInput) []string {
	return cli.NewCommandArguments("playhouse", "update").Positional(input.Name).
		Str("--update-channel", input.UpdateChannel).
		Str("--exposure", input.Exposure).
		Str("--default-via", input.DefaultVia).
		Flag("--reset-allowlist", input.ResetAllowlist).
		Repeat("--remove-ip", input.RemoveIPs).
		Repeat("--allow-ip", input.AllowIPs).
		Flag("--allow-current-ip", input.AllowCurrentIP).
		Str("--tailscale-oauth-client-id", input.TailscaleOAuthClientID).
		Str("--tailscale-oauth-client-secret", input.TailscaleOAuthClientSecret).
		Int("--max-playroom-nodes", input.MaxPlayroomNodes).
		Int("--max-privileged-nodes", input.MaxPrivilegedNodes).
		Str("--node-type", input.NodeType).
		Str("--system-node-type", input.SystemNodeType).
		Str("--playroom-node-type", input.PlayroomNodeType).
		Str("--privileged-node-type", input.PrivilegedNodeType).
		Int("--node-count", input.NodeCount).
		Str("--wait-timeout", input.WaitTimeout).
		Build()
}
