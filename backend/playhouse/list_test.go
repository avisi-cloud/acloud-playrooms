package playhouse

import (
	"encoding/json"
	"testing"
)

// Trimmed from `acloud playhouse list -o json` (0.39.0).
const playhouseListJSON = `[
  {"identity":"a1","slug":"playhouse-demo","status":"running","region":"fsn1","version":"1.33.4","layoutVersion":3,"layoutStatus":"outdated"},
  {"identity":"b2","slug":"playhouse-old","status":"running","layoutVersion":null,"layoutStatus":"unknown"}
]`

func TestPlayhouseEntryDecodesTheLayout(t *testing.T) {
	var entries []PlayhouseEntry
	if err := json.Unmarshal([]byte(playhouseListJSON), &entries); err != nil {
		t.Fatalf("decode playhouse list: %v", err)
	}
	if len(entries) != 2 {
		t.Fatalf("got %d entries, want 2", len(entries))
	}
	if entries[0].LayoutVersion == nil || *entries[0].LayoutVersion != 3 {
		t.Errorf("layoutVersion = %v, want 3", entries[0].LayoutVersion)
	}
	if entries[0].LayoutStatus != LayoutOutdated {
		t.Errorf("layoutStatus = %q, want %q", entries[0].LayoutStatus, LayoutOutdated)
	}
	// An unread version stays unknown instead of reading as layout 0.
	if entries[1].LayoutVersion != nil || entries[1].LayoutStatus != LayoutUnknown {
		t.Errorf("unread layout = %v / %q, want nil / %q", entries[1].LayoutVersion, entries[1].LayoutStatus, LayoutUnknown)
	}
}

func TestHTTPProxySupportOf(t *testing.T) {
	three, four, five, six := 3, 4, 5, 6
	for _, test := range []struct {
		name     string
		version  *int
		status   LayoutStatus
		expected HTTPProxySupport
	}{
		{"layout 3 needs the update", &three, LayoutOutdated, HTTPProxyNeedsLayoutUpdate},
		{"layout 4 needs the update", &four, LayoutOutdated, HTTPProxyNeedsLayoutUpdate},
		{"layout 5 supports a proxy", &five, LayoutCurrent, HTTPProxySupported},
		{"a layout from a newer acloud supports a proxy", &six, LayoutNewer, HTTPProxySupported},
		{"an unstamped playhouse is outdated and needs the update", nil, LayoutOutdated, HTTPProxyNeedsLayoutUpdate},
		{"an unreadable layout stays unknown", nil, LayoutUnknown, HTTPProxySupportUnknown},
		{"no status stays unknown", nil, "", HTTPProxySupportUnknown},
	} {
		t.Run(test.name, func(t *testing.T) {
			if actual := httpProxySupportOf(test.version, test.status); actual != test.expected {
				t.Fatalf("httpProxySupportOf = %q, want %q", actual, test.expected)
			}
		})
	}
}

func TestHTTPProxyLayoutVersionMatchesAcloud(t *testing.T) {
	if HTTPProxyLayoutVersion != 5 {
		t.Fatalf("HTTPProxyLayoutVersion = %d, acloud 0.42 ships 5", HTTPProxyLayoutVersion)
	}
}

// The list is decoded from acloud's JSON, which has no such key, so the field must be filled after.
func TestListedPlayhousesCarryTheirHTTPProxySupport(t *testing.T) {
	var entries []PlayhouseEntry
	if err := json.Unmarshal([]byte(playhouseListJSON), &entries); err != nil {
		t.Fatal(err)
	}
	entries = withHTTPProxySupport(entries)
	if entries[0].HTTPProxySupport != HTTPProxyNeedsLayoutUpdate {
		t.Errorf("layout 3 = %q, want %q", entries[0].HTTPProxySupport, HTTPProxyNeedsLayoutUpdate)
	}
	if entries[1].HTTPProxySupport != HTTPProxySupportUnknown {
		t.Errorf("unreadable layout = %q, want %q", entries[1].HTTPProxySupport, HTTPProxySupportUnknown)
	}
}
