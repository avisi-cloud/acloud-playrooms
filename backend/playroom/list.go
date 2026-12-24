package playroom

import (
	"context"
	"encoding/json"
	"time"

	"github.com/avisi-cloud/acloud-playrooms/backend/cli"
)

// ListInput is what the GUI sends for `acloud playroom list`.
type ListInput struct {
	Playhouse    string
	Mine         bool
	ForceInstall bool
}

// Listing describes a single playroom as emitted by `acloud playroom list -o json`.
type Listing struct {
	Name    string `json:"Name"`
	Owner   string `json:"Owner"`
	Status  string `json:"Status"`
	Image   string `json:"Image"`
	SSHHost string `json:"SSHHost"`
	// CreatedAt is nil when acloud printed no date or one that does not parse.
	CreatedAt  *time.Time `json:"CreatedAt"`
	CPURequest string     `json:"CPURequest"`
	MemRequest string     `json:"MemRequest"`
	CPULimit   string     `json:"CPULimit"`
	MemLimit   string     `json:"MemLimit"`
	DiskSize   string     `json:"DiskSize"`
	CPUUsed    string     `json:"CPUUsed"`
	MemUsed    string     `json:"MemUsed"`
	DiskUsed   string     `json:"DiskUsed"`
	DiskType   string     `json:"DiskType"`
	System     string     `json:"System"`
	// CapabilityProfile is "default" for a room from before capability profiles.
	CapabilityProfile   string   `json:"CapabilityProfile"`
	CapabilityAdditions []string `json:"CapabilityAdditions"`
	// Outdated means an older acloud rendered the room; `playroom update` rolls out the new one.
	Outdated bool `json:"Outdated"`
	// Ports is null when only SSH is exposed.
	Ports []PortForward `json:"Ports"`
	// Idle is nil when acloud is older than 0.42.0-beta.3 and does not report it.
	Idle *IdleStop `json:"Idle"`
}

// UnmarshalJSON reads a room whose date cannot be read as a room with no date,
// so one bad row never hides the others.
func (listing *Listing) UnmarshalJSON(data []byte) error {
	type plain Listing
	row := struct {
		*plain
		CreatedAt json.RawMessage `json:"CreatedAt"`
	}{plain: (*plain)(listing)}
	if err := json.Unmarshal(data, &row); err != nil {
		return err
	}
	listing.CreatedAt = nil
	var created time.Time
	if json.Unmarshal(row.CreatedAt, &created) == nil && !created.IsZero() {
		listing.CreatedAt = &created
	}
	return nil
}

// PortForward is one forwarded port; TargetPort equals Port unless the pod listens elsewhere.
type PortForward struct {
	Port       int32 `json:"Port"`
	TargetPort int32 `json:"TargetPort"`
}

// List runs `acloud playroom list -o json` and decodes it. No operation id: it
// is polled, and a JSON blob in the console pane every few seconds is noise.
func List(ctx context.Context, input ListInput) ([]Listing, error) {
	result, err := cli.Run(ctx, buildListArguments(input), cli.Options{})
	if err != nil {
		return nil, err
	}
	if err := result.ValidateOutput(); err != nil {
		return nil, err
	}
	var rows []Listing
	if err := result.DecodeJSON("playroom list", &rows); err != nil {
		return nil, err
	}
	return rows, nil
}

func buildListArguments(input ListInput) []string {
	return cli.NewCommandArguments("playroom", "list").
		Str("--playhouse", input.Playhouse).
		Add("-o", "json").
		Flag("--mine", input.Mine).
		Flag("--force-install", input.ForceInstall).
		Build()
}
