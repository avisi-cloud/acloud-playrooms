package playhouse

import (
	"context"

	"github.com/avisi-cloud/acloud-playrooms/backend/cli"
)

// PlayhouseEntry is a slim view of a playhouse cluster for the GUI. The field
// names match the JSON `playhouse list -o json` emits.
type PlayhouseEntry struct {
	Identity string
	Slug     string
	Status   string
	Region   string
	Version  string
	// Organisation, Environment, Context and CloudAccount stay empty on an acloud
	// older than 0.42, whose list does not report them; callers treat empty as unknown.
	Organisation string
	Environment  string
	Context      string
	// CloudAccount is acloud's own "DisplayName (provider)" text.
	CloudAccount string
	// LayoutVersion is null when the playhouse carries no layout stamp or it could not be read.
	LayoutVersion *int
	LayoutStatus  LayoutStatus
	// HTTPProxySupport is worked out here, not read from acloud, so create and edit
	// screens gate their proxy fields on one rule.
	HTTPProxySupport HTTPProxySupport
	// IdleStopSupport is worked out the same way, from the idle reaper's layout.
	IdleStopSupport IdleStopSupport
}

// HTTPProxyLayoutVersion is the first playhouse layout whose egress policies confine
// a room to its HTTP proxy (acloud's playhouse.HTTPProxyLayoutVersion).
const HTTPProxyLayoutVersion = 5

// HTTPProxySupport says whether a playhouse's layout lets a playroom have an HTTP proxy.
type HTTPProxySupport string

const (
	HTTPProxySupported         HTTPProxySupport = "supported"
	HTTPProxyNeedsLayoutUpdate HTTPProxySupport = "needs-layout-update"
	HTTPProxySupportUnknown    HTTPProxySupport = "unknown"
)

// httpProxySupportOf stays unknown for a layout acloud could not read, because
// guessing would hide the proxy fields or offer a proxy acloud refuses.
func httpProxySupportOf(layoutVersion *int, layoutStatus LayoutStatus) HTTPProxySupport {
	switch reachesLayout(layoutVersion, layoutStatus, HTTPProxyLayoutVersion) {
	case layoutReached:
		return HTTPProxySupported
	case layoutNotReached:
		return HTTPProxyNeedsLayoutUpdate
	default:
		return HTTPProxySupportUnknown
	}
}

// IdleReaperLayoutVersion is the first playhouse layout that runs the idle reaper
// which stops idle playrooms (acloud's playhouse.IdleReaperLayoutVersion).
const IdleReaperLayoutVersion = 6

// IdleStopSupport says whether a playhouse's layout stops idle playrooms.
type IdleStopSupport string

const (
	IdleStopSupported         IdleStopSupport = "supported"
	IdleStopNeedsLayoutUpdate IdleStopSupport = "needs-layout-update"
	IdleStopSupportUnknown    IdleStopSupport = "unknown"
)

// idleStopSupportOf stays unknown for a layout acloud could not read, like httpProxySupportOf.
func idleStopSupportOf(layoutVersion *int, layoutStatus LayoutStatus) IdleStopSupport {
	switch reachesLayout(layoutVersion, layoutStatus, IdleReaperLayoutVersion) {
	case layoutReached:
		return IdleStopSupported
	case layoutNotReached:
		return IdleStopNeedsLayoutUpdate
	default:
		return IdleStopSupportUnknown
	}
}

type layoutReach int

const (
	layoutReachUnknown layoutReach = iota
	layoutReached
	layoutNotReached
)

// reachesLayout answers whether a playhouse is on the first layout of a feature or later.
func reachesLayout(layoutVersion *int, layoutStatus LayoutStatus, firstLayout int) layoutReach {
	switch {
	case layoutVersion != nil && *layoutVersion >= firstLayout:
		return layoutReached
	case layoutVersion != nil:
		return layoutNotReached
	case layoutStatus == LayoutOutdated:
		// acloud counts a playhouse without a stamp as outdated.
		return layoutNotReached
	default:
		return layoutReachUnknown
	}
}

// LayoutStatus compares a playhouse's layout with the one the installed acloud ships.
type LayoutStatus string

const (
	LayoutCurrent  LayoutStatus = "current"
	LayoutOutdated LayoutStatus = "outdated"
	LayoutNewer    LayoutStatus = "newer"
	LayoutUnknown  LayoutStatus = "unknown"
)

// List runs `acloud playhouse list -o json` and decodes it, so the list comes
// from the CLI code path rather than a separate query.
func List(ctx context.Context) ([]PlayhouseEntry, error) {
	result, err := cli.Run(ctx, buildListArguments(), cli.Options{})
	if err != nil {
		return nil, err
	}
	if err := result.ValidateOutput(); err != nil {
		return nil, err
	}
	var entries []PlayhouseEntry
	if err := result.DecodeJSON("playhouse list", &entries); err != nil {
		return nil, err
	}
	return withLayoutSupport(entries), nil
}

func withLayoutSupport(entries []PlayhouseEntry) []PlayhouseEntry {
	for position := range entries {
		entries[position].HTTPProxySupport = httpProxySupportOf(entries[position].LayoutVersion, entries[position].LayoutStatus)
		entries[position].IdleStopSupport = idleStopSupportOf(entries[position].LayoutVersion, entries[position].LayoutStatus)
	}
	return entries
}

func buildListArguments() []string {
	return cli.NewCommandArguments("playhouse", "list").Add("-o", "json").Build()
}
