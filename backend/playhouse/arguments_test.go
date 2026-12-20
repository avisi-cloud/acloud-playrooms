package playhouse

import (
	"slices"
	"strings"
	"testing"
)

func TestBuildCreateArguments(t *testing.T) {
	tests := []struct {
		name  string
		input CreateInput
		want  []string
	}{
		{
			name:  "an empty input lets the command infer everything it can",
			input: CreateInput{Name: "playhouse-demo"},
			// The command infers these when the organisation offers one of each.
			want: []string{"playhouse", "create", "playhouse-demo", "--yes"},
		},
		{
			name: "every field set",
			input: CreateInput{
				Name: "playhouse-demo", CloudAccount: "acc", Region: "eu-west-1",
				Environment: "env", MaintenanceScheduleIdentity: "sched",
				NodeType: "n1", SystemNodeType: "n2", PlayroomNodeType: "n3",
				PrivilegedNodeType: "n4", NodeCount: 1, MaxPlayroomNodes: 3,
				MaxPrivilegedNodes: 2, Exposure: "tailscale", DefaultVia: "nodeport",
				AllowIPs: []string{"198.51.100.0/24", " "}, AllowCurrentIP: true,
				TailscaleOAuthClientID: "id", TailscaleOAuthClientSecret: "secret",
				WaitTimeout: "20m", NoDefault: true, UpdateChannel: "stable",
			},
			want: []string{
				"playhouse", "create", "playhouse-demo",
				"--cloud-account", "acc", "--region", "eu-west-1", "--environment", "env",
				"--update-channel", "stable",
				"--maintenance-schedule-identity", "sched",
				"--node-type", "n1", "--system-node-type", "n2",
				"--playroom-node-type", "n3", "--privileged-node-type", "n4",
				"--node-count", "1", "--max-playroom-nodes", "3", "--max-privileged-nodes", "2",
				"--exposure", "tailscale", "--default-via", "nodeport",
				"--allow-ip", "198.51.100.0/24", "--allow-current-ip",
				"--tailscale-oauth-client-id", "id", "--tailscale-oauth-client-secret", "secret",
				"--wait-timeout", "20m", "--no-default", "--yes",
			},
		},
		{
			name:  "a pinned version drops the update channel",
			input: CreateInput{Name: "playhouse-demo", Version: "1.2.3", UpdateChannel: "stable"},
			// The command rejects both at once, so an explicit version wins.
			want: []string{"playhouse", "create", "playhouse-demo", "--version", "1.2.3", "--yes"},
		},
		{
			name:  "without a version the update channel is forwarded",
			input: CreateInput{Name: "playhouse-demo", UpdateChannel: "stable"},
			want:  []string{"playhouse", "create", "playhouse-demo", "--update-channel", "stable", "--yes"},
		},
		{
			name:  "zero node counts are left to the command",
			input: CreateInput{Name: "playhouse-demo", NodeCount: 0, MaxPlayroomNodes: 0, MaxPrivilegedNodes: 0},
			want:  []string{"playhouse", "create", "playhouse-demo", "--yes"},
		},
	}

	for _, testCase := range tests {
		t.Run(testCase.name, func(t *testing.T) {
			assertArguments(t, buildCreateArguments(testCase.input), testCase.want)
		})
	}
}

func TestBuildDeleteArguments(t *testing.T) {
	t.Run("always skips the prompt", func(t *testing.T) {
		// The GUI has already required the name to be typed in full.
		assertArguments(t, buildDeleteArguments(DeleteInput{Name: "playhouse-demo"}),
			[]string{"playhouse", "delete", "playhouse-demo", "--yes"})
	})

	t.Run("every field set", func(t *testing.T) {
		assertArguments(t, buildDeleteArguments(DeleteInput{
			Name: "playhouse-demo", Force: true, NoWait: true, WaitTimeout: "5m",
		}), []string{
			"playhouse", "delete", "playhouse-demo", "--yes",
			"--wait-timeout", "5m", "--force", "--no-wait",
		})
	})
}

func TestBuildUpdateArguments(t *testing.T) {
	// With nothing set it converges to the layout this acloud ships.
	t.Run("a bare update passes only the name", func(t *testing.T) {
		assertArguments(t, buildUpdateArguments(UpdateInput{Name: "e2e-default"}),
			[]string{"playhouse", "update", "e2e-default"})
	})

	// update has neither flag; acloud rejects an unknown one.
	t.Run("never sends the create-only flags", func(t *testing.T) {
		arguments := buildUpdateArguments(UpdateInput{Name: "other", Exposure: "tailscale"})
		for _, createOnly := range []string{"--yes", "--no-default"} {
			if slices.Contains(arguments, createOnly) {
				t.Fatalf("arguments = %s, must not contain %s", strings.Join(arguments, " "), createOnly)
			}
		}
	})

	t.Run("every field set", func(t *testing.T) {
		assertArguments(t, buildUpdateArguments(UpdateInput{
			Name: "e2e-default", UpdateChannel: "rapid", Exposure: "tailscale", DefaultVia: "auto",
			ResetAllowlist: true, RemoveIPs: []string{"203.0.113.7"},
			AllowIPs: []string{"198.51.100.0/24", "192.0.2.1"}, AllowCurrentIP: true,
			TailscaleOAuthClientID: "id", TailscaleOAuthClientSecret: "secret",
			MaxPlayroomNodes: 5, MaxPrivilegedNodes: 2, WaitTimeout: "20m",
			NodeType: "n1", SystemNodeType: "n2", PlayroomNodeType: "n3", PrivilegedNodeType: "n4", NodeCount: 2,
		}), []string{
			"playhouse", "update", "e2e-default",
			"--update-channel", "rapid",
			"--exposure", "tailscale",
			"--default-via", "auto",
			"--reset-allowlist", "--remove-ip", "203.0.113.7",
			"--allow-ip", "198.51.100.0/24", "--allow-ip", "192.0.2.1", "--allow-current-ip",
			"--tailscale-oauth-client-id", "id",
			"--tailscale-oauth-client-secret", "secret",
			"--max-playroom-nodes", "5", "--max-privileged-nodes", "2",
			"--node-type", "n1", "--system-node-type", "n2",
			"--playroom-node-type", "n3", "--privileged-node-type", "n4", "--node-count", "2",
			"--wait-timeout", "20m",
		})
	})

	t.Run("the node type of one added pool is sent alone", func(t *testing.T) {
		assertArguments(t, buildUpdateArguments(UpdateInput{Name: "e2e-default", PrivilegedNodeType: "n4"}),
			[]string{"playhouse", "update", "e2e-default", "--privileged-node-type", "n4"})
	})

	t.Run("a blank node type and a zero count are left out", func(t *testing.T) {
		assertArguments(t, buildUpdateArguments(UpdateInput{Name: "e2e-default", NodeType: " ", NodeCount: 0}),
			[]string{"playhouse", "update", "e2e-default"})
	})
}

// A blank default path keeps the playhouse's current one; "auto" is how it is cleared.
func TestBuildUpdateArgumentsKeepsTheDefaultPathUnlessOneIsChosen(t *testing.T) {
	arguments := buildUpdateArguments(UpdateInput{Name: "e2e-default"})
	if slices.Contains(arguments, "--default-via") {
		t.Fatalf("arguments = %s, must not contain --default-via", strings.Join(arguments, " "))
	}
}

func TestBuildListArguments(t *testing.T) {
	assertArguments(t, buildListArguments(), []string{"playhouse", "list", "-o", "json"})
}

func assertArguments(t *testing.T, got, want []string) {
	t.Helper()
	if !slices.Equal(got, want) {
		t.Fatalf("arguments = %s, want %s", strings.Join(got, " "), strings.Join(want, " "))
	}
}

func TestClusterReadArguments(t *testing.T) {
	input := ClusterReadInput{Identity: testClusterIdentity}
	for _, test := range []struct {
		name      string
		arguments []string
		want      []string
	}{
		{"cluster", buildGetClusterArguments(input), []string{"clusters", "get", testClusterIdentity, "-o", "json"}},
		{"node pools", buildListNodePoolsArguments(input), []string{"node-pools", "get", "--cluster", testClusterIdentity, "-o", "json"}},
	} {
		t.Run(test.name, func(t *testing.T) {
			if !slices.Equal(test.arguments, test.want) {
				t.Fatalf("arguments = %q, want %q", test.arguments, test.want)
			}
		})
	}
}

func TestClusterReadInputRequiresIdentity(t *testing.T) {
	if err := (ClusterReadInput{Identity: testClusterIdentity}).validate(); err != nil {
		t.Fatal(err)
	}
	for _, identity := range []string{"", "-", "--all-organisations", "playhouse-demo", testClusterIdentity + ",other"} {
		if err := (ClusterReadInput{Identity: identity}).validate(); err == nil {
			t.Errorf("accepted %q as a cluster identity", identity)
		}
	}
}
