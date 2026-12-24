package playroom

import (
	"net"
	"slices"
	"strconv"
	"strings"
	"testing"
)

// The argument builders are where a GUI bug turns into a wrong command, and
// they are pure functions, so they are cheap to pin down exactly.

func TestBuildCreateArguments(t *testing.T) {
	tests := []struct {
		name  string
		input CreateInput
		want  []string
	}{
		{
			name:  "an empty input forwards only what the command needs",
			input: CreateInput{Name: "demo", Playhouse: "ph"},
			// Everything unset is omitted so the command's own defaults apply;
			// only the two authoritative toggles are always spelled out.
			want: []string{
				"playroom", "create", "demo", "--playhouse", "ph",
				"--read-only=false", "--privileged=false", "--workspace-namespace=false",
			},
		},
		{
			name: "every field set",
			input: CreateInput{
				Name: "demo", Playhouse: "ph", Image: "opencode", Storage: "10Gi",
				CPURequest: "250m", CPULimit: "4", MemoryRequest: "2Gi", MemoryLimit: "4Gi",
				SSHKey: "/k.pub", EnvVars: []string{"A=B", "C=D"}, GitRepos: []string{"https://g"},
				Copies: []string{"src:dst"}, Ports: []string{"80", "443:8443"},
				ProxyGroup: "pg", Exposure: ExposurePortForward, NodePortSSH: true, Capabilities: CapabilitiesStandard,
				CapAdd: []string{"NET_ADMIN", "SYS_PTRACE"}, Ephemeral: true, ReadOnly: true,
				Privileged: true, WorkspaceNamespace: true, NoWait: true, WaitTimeout: "5m", ForceInstall: true,
			},
			want: []string{
				"playroom", "create", "demo", "--playhouse", "ph",
				"--image", "opencode", "--storage", "10Gi",
				"--cpu-request", "250m", "--cpu-limit", "4",
				"--memory-request", "2Gi", "--memory-limit", "4Gi",
				"--ssh-key", "/k.pub",
				"--env", "A=B", "--env", "C=D",
				"--git", "https://g",
				"--copy", "src:dst",
				"--port", "80", "--port", "443:8443",
				"--proxy-group", "pg", "--exposure", "portforward", "--nodeport-ssh",
				"--capabilities", "standard", "--cap-add", "NET_ADMIN", "--cap-add", "SYS_PTRACE",
				"--wait-timeout", "5m", "--ephemeral",
				"--read-only=true", "--privileged=true", "--workspace-namespace=true",
				"--no-wait", "--force-install",
			},
		},
		{
			name: "every HTTP proxy field set",
			input: CreateInput{
				Name: "demo", Playhouse: "ph", HTTPProxyImage: "registry.example.com/proxy:1",
				HTTPProxyEnv: []string{"PROXY_TOKEN", "UPSTREAM=https://up"}, HTTPProxyFiles: []string{"./p.yaml:/etc/proxy/p.yaml"},
				HTTPProxyCAFile: "ca.pem",
			},
			want: []string{
				"playroom", "create", "demo", "--playhouse", "ph",
				"--read-only=false", "--privileged=false", "--workspace-namespace=false",
				"--http-proxy-image", "registry.example.com/proxy:1",
				"--http-proxy-env", "PROXY_TOKEN", "--http-proxy-env", "UPSTREAM=https://up",
				"--http-proxy-file", "./p.yaml:/etc/proxy/p.yaml", "--http-proxy-ca", "ca.pem",
			},
		},
		{
			name:  "a generated CA sends its directory",
			input: CreateInput{Name: "demo", Playhouse: "ph", HTTPProxyImage: "proxy", HTTPProxyGenerateCADir: "/etc/proxy/ca"},
			want: []string{
				"playroom", "create", "demo", "--playhouse", "ph",
				"--read-only=false", "--privileged=false", "--workspace-namespace=false",
				"--http-proxy-image", "proxy", "--http-proxy-generate-ca", "/etc/proxy/ca",
			},
		},
		{
			name:  "an idle timeout is forwarded as typed",
			input: CreateInput{Name: "demo", Playhouse: "ph", IdleTimeout: " 90m "},
			want: []string{
				"playroom", "create", "demo", "--playhouse", "ph", "--idle-timeout", "90m",
				"--read-only=false", "--privileged=false", "--workspace-namespace=false",
			},
		},
		{
			name:  "turning idle stop off is forwarded",
			input: CreateInput{Name: "demo", Playhouse: "ph", IdleTimeout: "off"},
			want: []string{
				"playroom", "create", "demo", "--playhouse", "ph", "--idle-timeout", "off",
				"--read-only=false", "--privileged=false", "--workspace-namespace=false",
			},
		},
		{
			name:  "blank and whitespace-only values are not forwarded",
			input: CreateInput{Name: "demo", Playhouse: "ph", Image: "   ", EnvVars: []string{"", "  ", "A=B"}},
			want: []string{
				"playroom", "create", "demo", "--playhouse", "ph",
				"--env", "A=B", "--read-only=false", "--privileged=false", "--workspace-namespace=false",
			},
		},
	}

	for _, testCase := range tests {
		t.Run(testCase.name, func(t *testing.T) {
			assertArguments(t, buildCreateArguments(testCase.input), testCase.want)
		})
	}
}

func TestBuildUpdateArguments(t *testing.T) {
	tests := []struct {
		name  string
		input UpdateInput
		want  []string
	}{
		{
			name:  "an empty update changes nothing",
			input: UpdateInput{Name: "demo", Playhouse: "ph"},
			// An untouched field must not appear at all.
			want: []string{"playroom", "update", "demo", "--playhouse", "ph"},
		},
		{
			name:  "an idle timeout is sent when set",
			input: UpdateInput{Name: "demo", Playhouse: "ph", IdleTimeout: "4h"},
			want:  []string{"playroom", "update", "demo", "--playhouse", "ph", "--idle-timeout", "4h"},
		},
		{
			name:  "turning idle stop off is sent",
			input: UpdateInput{Name: "demo", Playhouse: "ph", IdleTimeout: "off"},
			want:  []string{"playroom", "update", "demo", "--playhouse", "ph", "--idle-timeout", "off"},
		},
		{
			name:  "a blank idle timeout keeps the current one",
			input: UpdateInput{Name: "demo", Playhouse: "ph", IdleTimeout: "  "},
			want:  []string{"playroom", "update", "demo", "--playhouse", "ph"},
		},
		{
			name:  "read-only is only sent when the toggle was actually touched",
			input: UpdateInput{Name: "demo", Playhouse: "ph", ReadOnly: true},
			want:  []string{"playroom", "update", "demo", "--playhouse", "ph"},
		},
		{
			name:  "toggling read-only off sends it explicitly",
			input: UpdateInput{Name: "demo", Playhouse: "ph", ChangeReadOnly: true, ReadOnly: false},
			want:  []string{"playroom", "update", "demo", "--playhouse", "ph", "--read-only=false"},
		},
		{
			name:  "clearing every port sends the literal none",
			input: UpdateInput{Name: "demo", Playhouse: "ph", ChangePorts: true, Ports: nil},
			want:  []string{"playroom", "update", "demo", "--playhouse", "ph", "--port", "none"},
		},
		{
			name:  "a port list of only blanks also means none",
			input: UpdateInput{Name: "demo", Playhouse: "ph", ChangePorts: true, Ports: []string{"", "  "}},
			want:  []string{"playroom", "update", "demo", "--playhouse", "ph", "--port", "none"},
		},
		{
			name:  "replacing ports lists each one",
			input: UpdateInput{Name: "demo", Playhouse: "ph", ChangePorts: true, Ports: []string{"80", "443:8443"}},
			want:  []string{"playroom", "update", "demo", "--playhouse", "ph", "--port", "80", "--port", "443:8443"},
		},
		{
			// Unsetting a request needs its limit unset in the same call, or the
			// command refuses it: Kubernetes defaults a missing request to the limit.
			name: "none unsets a resource request and limit",
			input: UpdateInput{
				Name: "demo", Playhouse: "ph",
				CPURequest: "none", CPULimit: "none", MemoryRequest: "none", MemoryLimit: "none",
			},
			want: []string{
				"playroom", "update", "demo", "--playhouse", "ph",
				"--cpu-request", "none", "--cpu-limit", "none",
				"--memory-request", "none", "--memory-limit", "none",
			},
		},
		{
			name:  "moving a room onto the tailnet sends the exposure",
			input: UpdateInput{Name: "demo", Playhouse: "ph", Exposure: "tailscale"},
			want:  []string{"playroom", "update", "demo", "--playhouse", "ph", "--exposure", "tailscale"},
		},
		{
			name:  "growing the storage sends the new size",
			input: UpdateInput{Name: "demo", Playhouse: "ph", Storage: "40Gi"},
			want:  []string{"playroom", "update", "demo", "--playhouse", "ph", "--storage", "40Gi"},
		},
		{
			name:  "switching the capability profile sends it",
			input: UpdateInput{Name: "demo", Playhouse: "ph", Capabilities: CapabilitiesStandard},
			want:  []string{"playroom", "update", "demo", "--playhouse", "ph", "--capabilities", "standard"},
		},
		{
			name:  "added capabilities are only sent when the set was replaced",
			input: UpdateInput{Name: "demo", Playhouse: "ph", CapAdd: []string{"NET_ADMIN"}},
			want:  []string{"playroom", "update", "demo", "--playhouse", "ph"},
		},
		{
			name:  "replacing added capabilities lists each one",
			input: UpdateInput{Name: "demo", Playhouse: "ph", ChangeCapAdd: true, CapAdd: []string{"NET_ADMIN", " SYS_PTRACE "}},
			want:  []string{"playroom", "update", "demo", "--playhouse", "ph", "--cap-add", "NET_ADMIN", "--cap-add", "SYS_PTRACE"},
		},
		{
			name:  "clearing every added capability sends the literal none",
			input: UpdateInput{Name: "demo", Playhouse: "ph", ChangeCapAdd: true, CapAdd: []string{"  "}},
			want:  []string{"playroom", "update", "demo", "--playhouse", "ph", "--cap-add", "none"},
		},
		{
			name:  "the workspace namespace is only sent when the toggle was touched",
			input: UpdateInput{Name: "demo", Playhouse: "ph", WorkspaceNamespace: true},
			want:  []string{"playroom", "update", "demo", "--playhouse", "ph"},
		},
		{
			// =false deletes the namespace, so it must be spelled out, never implied.
			name:  "removing the workspace namespace sends it explicitly",
			input: UpdateInput{Name: "demo", Playhouse: "ph", ChangeWorkspaceNamespace: true, WorkspaceNamespace: false},
			want:  []string{"playroom", "update", "demo", "--playhouse", "ph", "--workspace-namespace=false"},
		},
		{
			name:  "NodePort SSH is only sent when the toggle was touched",
			input: UpdateInput{Name: "demo", Playhouse: "ph", NodePortSSH: true},
			want:  []string{"playroom", "update", "demo", "--playhouse", "ph"},
		},
		{
			// A bare --nodeport-ssh cannot say "remove it", so off is spelled out.
			name:  "turning NodePort SSH off sends it explicitly",
			input: UpdateInput{Name: "demo", Playhouse: "ph", ChangeNodePortSSH: true, NodePortSSH: false},
			want:  []string{"playroom", "update", "demo", "--playhouse", "ph", "--nodeport-ssh=false"},
		},
		{
			name:  "an unset exposure keeps the current one",
			input: UpdateInput{Name: "demo", Playhouse: "ph"},
			want:  []string{"playroom", "update", "demo", "--playhouse", "ph"},
		},
		{
			name:  "proxy settings are only sent when chosen",
			input: UpdateInput{Name: "demo", Playhouse: "ph", HTTPProxyEnv: []string{"A=b"}, HTTPProxyFiles: []string{"a:/b"}},
			want:  []string{"playroom", "update", "demo", "--playhouse", "ph"},
		},
		{
			name:  "setting the proxy image",
			input: UpdateInput{Name: "demo", Playhouse: "ph", HTTPProxyImage: "proxy:2"},
			want:  []string{"playroom", "update", "demo", "--playhouse", "ph", "--http-proxy-image", "proxy:2"},
		},
		{
			name:  "removing the proxy sends none",
			input: UpdateInput{Name: "demo", Playhouse: "ph", RemoveHTTPProxy: true},
			want:  []string{"playroom", "update", "demo", "--playhouse", "ph", "--http-proxy-image", "none"},
		},
		{
			name:  "replacing the proxy variables lists each one",
			input: UpdateInput{Name: "demo", Playhouse: "ph", ChangeHTTPProxyEnv: true, HTTPProxyEnv: []string{"PROXY_TOKEN", " A=b "}},
			want:  []string{"playroom", "update", "demo", "--playhouse", "ph", "--http-proxy-env", "PROXY_TOKEN", "--http-proxy-env", "A=b"},
		},
		{
			name:  "clearing the proxy variables sends none",
			input: UpdateInput{Name: "demo", Playhouse: "ph", ChangeHTTPProxyEnv: true, HTTPProxyEnv: []string{""}},
			want:  []string{"playroom", "update", "demo", "--playhouse", "ph", "--http-proxy-env", "none"},
		},
		{
			name:  "replacing the proxy files lists each one",
			input: UpdateInput{Name: "demo", Playhouse: "ph", ChangeHTTPProxyFiles: true, HTTPProxyFiles: []string{"a.yaml:/etc/a.yaml", "b:/etc/b"}},
			want: []string{
				"playroom", "update", "demo", "--playhouse", "ph",
				"--http-proxy-file", "a.yaml:/etc/a.yaml", "--http-proxy-file", "b:/etc/b",
			},
		},
		{
			name:  "clearing the proxy files sends none",
			input: UpdateInput{Name: "demo", Playhouse: "ph", ChangeHTTPProxyFiles: true},
			want:  []string{"playroom", "update", "demo", "--playhouse", "ph", "--http-proxy-file", "none"},
		},
		{
			name:  "a new CA file",
			input: UpdateInput{Name: "demo", Playhouse: "ph", HTTPProxyCAFile: "ca.pem"},
			want:  []string{"playroom", "update", "demo", "--playhouse", "ph", "--http-proxy-ca", "ca.pem"},
		},
		{
			name:  "a generated CA",
			input: UpdateInput{Name: "demo", Playhouse: "ph", HTTPProxyGenerateCADir: "/etc/proxy/ca"},
			want:  []string{"playroom", "update", "demo", "--playhouse", "ph", "--http-proxy-generate-ca", "/etc/proxy/ca"},
		},
		{
			name:  "removing the CA sends none",
			input: UpdateInput{Name: "demo", Playhouse: "ph", RemoveHTTPProxyCA: true},
			want:  []string{"playroom", "update", "demo", "--playhouse", "ph", "--http-proxy-ca", "none"},
		},
		{
			name: "every field set",
			input: UpdateInput{
				Name: "demo", Playhouse: "ph", Image: "claude-code",
				CPURequest: "250m", CPULimit: "4", MemoryRequest: "2Gi", MemoryLimit: "4Gi",
				Exposure: ExposureTailscale, Storage: "40Gi", Capabilities: CapabilitiesStandard,
				ChangeReadOnly: true, ReadOnly: true, ChangePorts: true, Ports: []string{"80"},
				ChangeCapAdd: true, CapAdd: []string{"NET_ADMIN"},
				ChangeNodePortSSH: true, NodePortSSH: true,
				ChangeWorkspaceNamespace: true, WorkspaceNamespace: true,
				Force: true, NoWait: true, WaitTimeout: "5m", ForceInstall: true,
			},
			want: []string{
				"playroom", "update", "demo", "--playhouse", "ph",
				"--image", "claude-code", "--cpu-request", "250m", "--cpu-limit", "4",
				"--memory-request", "2Gi", "--memory-limit", "4Gi",
				"--exposure", "tailscale", "--storage", "40Gi", "--capabilities", "standard",
				"--read-only=true", "--port", "80", "--cap-add", "NET_ADMIN",
				"--nodeport-ssh=true", "--workspace-namespace=true",
				"--wait-timeout", "5m", "--force", "--no-wait", "--force-install",
			},
		},
	}

	for _, testCase := range tests {
		t.Run(testCase.name, func(t *testing.T) {
			assertArguments(t, buildUpdateArguments(testCase.input), testCase.want)
		})
	}
}

func TestBuildLifecycleArguments(t *testing.T) {
	t.Run("delete always skips the prompt", func(t *testing.T) {
		// Re-prompting into a pipe would hang forever.
		assertArguments(t, buildDeleteArguments(DeleteInput{Name: "demo", Playhouse: "ph"}),
			[]string{"playroom", "delete", "demo", "--playhouse", "ph", "--yes"})
	})

	t.Run("delete with every field set", func(t *testing.T) {
		assertArguments(t, buildDeleteArguments(DeleteInput{
			Name: "demo", Playhouse: "ph", Force: true, NoWait: true,
			WaitTimeout: "5m", ForceInstall: true,
		}), []string{
			"playroom", "delete", "demo", "--playhouse", "ph", "--yes",
			"--wait-timeout", "5m", "--force", "--no-wait", "--force-install",
		})
	})

	t.Run("start with every field set", func(t *testing.T) {
		assertArguments(t, buildStartArguments(StartInput{
			Name: "demo", Playhouse: "ph", Force: true, NoWait: true,
			WaitTimeout: "5m", ForceInstall: true,
		}), []string{
			"playroom", "start", "demo", "--playhouse", "ph",
			"--wait-timeout", "5m", "--force", "--no-wait", "--force-install",
		})
	})

	t.Run("stop with every field set", func(t *testing.T) {
		assertArguments(t, buildStopArguments(StopInput{
			Name: "demo", Playhouse: "ph", Force: true, ForceInstall: true,
		}), []string{"playroom", "stop", "demo", "--playhouse", "ph", "--force", "--force-install"})
	})
}

func TestBuildHoldArguments(t *testing.T) {
	t.Run("hold with every field set", func(t *testing.T) {
		assertArguments(t, buildHoldArguments(HoldInput{
			Name: "demo", Playhouse: "ph", For: "4h", Force: true, ForceInstall: true,
		}), []string{"playroom", "hold", "demo", "--playhouse", "ph", "--for", "4h", "--force", "--force-install"})
	})

	t.Run("clearing the hold sends --for off and no other flag", func(t *testing.T) {
		assertArguments(t, buildHoldArguments(HoldInput{Name: "demo", Playhouse: "ph", For: HoldOff}),
			[]string{"playroom", "hold", "demo", "--playhouse", "ph", "--for", "off"})
	})
}

func TestBuildListArguments(t *testing.T) {
	t.Run("always asks for json", func(t *testing.T) {
		assertArguments(t, buildListArguments(ListInput{Playhouse: "ph"}),
			[]string{"playroom", "list", "--playhouse", "ph", "-o", "json"})
	})

	t.Run("mine filters server-side", func(t *testing.T) {
		assertArguments(t, buildListArguments(ListInput{Playhouse: "ph", Mine: true, ForceInstall: true}),
			[]string{"playroom", "list", "--playhouse", "ph", "-o", "json", "--mine", "--force-install"})
	})
}

func TestBuildOpenAndConnectArguments(t *testing.T) {
	t.Run("open with every field set", func(t *testing.T) {
		assertArguments(t, buildOpenArguments(OpenInput{Name: "demo", Playhouse: "ph", Editor: "vscode", Via: ExposurePortForward}),
			[]string{"playroom", "open", "demo", "--playhouse", "ph", "--editor", "vscode", "--via", "portforward"})
	})

	t.Run("a blank connection path leaves it to the room", func(t *testing.T) {
		assertArguments(t, buildOpenArguments(OpenInput{Name: "demo", Playhouse: "ph"}),
			[]string{"playroom", "open", "demo", "--playhouse", "ph"})
	})

	t.Run("connect always states forward-agent", func(t *testing.T) {
		// forward-agent can default to true, so an off toggle must be explicit.
		assertArguments(t, buildConnectArguments(ConnectInput{Name: "demo", Playhouse: "ph"}),
			[]string{"playroom", "connect", "demo", "--playhouse", "ph", "--forward-agent=false"})
	})

	t.Run("connect with every field set", func(t *testing.T) {
		assertArguments(t, buildConnectArguments(ConnectInput{
			Name: "demo", Playhouse: "ph", User: "playroom",
			ForwardAgent: true, Via: ExposureNodePort, ForceInstall: true, Terminal: "iterm",
		}), []string{
			"playroom", "connect", "demo", "--playhouse", "ph", "--user", "playroom",
			"--forward-agent=true", "--via", "nodeport", "--force-install",
		})
	})

	t.Run("one forward is one -L after --", func(t *testing.T) {
		assertArguments(t, buildConnectArguments(ConnectInput{
			Name: "demo", Playhouse: "ph", Forwards: []LocalForward{{LocalPort: 3000, RemotePort: 3000}},
		}), []string{
			"playroom", "connect", "demo", "--playhouse", "ph", "--forward-agent=false",
			"--", "-L", "3000:localhost:3000",
		})
	})

	t.Run("forwards go after -- as one -L each", func(t *testing.T) {
		assertArguments(t, buildConnectArguments(ConnectInput{
			Name: "demo", Playhouse: "ph", ForceInstall: true,
			Forwards: []LocalForward{{LocalPort: 8080, RemotePort: 3000}, {LocalPort: 5432, RemotePort: 5432}},
		}), []string{
			"playroom", "connect", "demo", "--playhouse", "ph", "--forward-agent=false", "--force-install",
			"--", "-L", "8080:localhost:3000", "-L", "5432:localhost:5432",
		})
	})

	t.Run("the preview shows the forwards as they will run", func(t *testing.T) {
		preview := PreviewConnect(ConnectInput{Name: "demo", Forwards: []LocalForward{{LocalPort: 8080, RemotePort: 3000}}})
		if got := strings.Join(preview, " "); !strings.HasSuffix(got, "-- -L 8080:localhost:3000") {
			t.Errorf("PreviewConnect() = %q, want it to end with the forward", got)
		}
	})

	t.Run("no forwards leaves out the separator", func(t *testing.T) {
		if slices.Contains(buildConnectArguments(ConnectInput{Name: "demo"}), "--") {
			t.Error("buildConnectArguments() added -- without any forward")
		}
	})

	// The entry points refuse a path acloud would reject, before anything opens.
	t.Run("an unknown connection path is refused", func(t *testing.T) {
		if err := Connect(ConnectInput{Name: "demo", Via: "tunnel"}); err == nil {
			t.Fatal("Connect() accepted --via tunnel")
		}
		if err := Open(t.Context(), "", OpenInput{Name: "demo", Via: "tunnel"}); err == nil {
			t.Fatal("Open() accepted --via tunnel")
		}
	})

	t.Run("the chosen terminal is not a CLI flag", func(t *testing.T) {
		// acloud has no terminal flag and must never be handed one.
		got := buildConnectArguments(ConnectInput{Name: "demo", Playhouse: "ph", Terminal: "ghostty"})
		if slices.Contains(got, "ghostty") {
			t.Errorf("buildConnectArguments() = %q, must not leak the terminal choice into the command", got)
		}
	})
}

func TestPreviewMatchesWhatWouldRun(t *testing.T) {
	input := CreateInput{Name: "demo", Playhouse: "ph", Image: "opencode"}

	preview := PreviewCreate(input)
	executed := buildCreateArguments(input)

	if len(preview) != len(executed)+1 || preview[0] != "acloud" {
		t.Fatalf("PreviewCreate() = %q, want the arguments prefixed with acloud", preview)
	}
	if !slices.Equal(preview[1:], executed) {
		t.Errorf("preview arguments = %q, executed arguments = %q — these must never differ", preview[1:], executed)
	}
}

func TestPreviewShowsTheIdleTimeout(t *testing.T) {
	create := PreviewCreate(CreateInput{Name: "demo", Playhouse: "ph", IdleTimeout: "2h"})
	update := PreviewUpdate(UpdateInput{Name: "demo", Playhouse: "ph", IdleTimeout: "off"})
	if !slices.Contains(create, "--idle-timeout") || !slices.Contains(create, "2h") {
		t.Errorf("create preview = %q, want --idle-timeout 2h", create)
	}
	if !slices.Contains(update, "--idle-timeout") || !slices.Contains(update, "off") {
		t.Errorf("update preview = %q, want --idle-timeout off", update)
	}
}

func assertArguments(t *testing.T, got, want []string) {
	t.Helper()
	if !slices.Equal(got, want) {
		t.Errorf("arguments mismatch\n got: %s\nwant: %s", strings.Join(got, " "), strings.Join(want, " "))
	}
}

func TestValidateForwards(t *testing.T) {
	tests := []struct {
		name     string
		forwards []LocalForward
		wantErr  string
	}{
		{name: "none is fine", forwards: nil},
		{name: "the lowest and highest ports", forwards: []LocalForward{{1, 65535}, {65535, 1}}},
		{name: "the same playroom port on two local ports", forwards: []LocalForward{{8080, 3000}, {8081, 3000}}},
		{name: "zero local port", forwards: []LocalForward{{0, 3000}}, wantErr: "local port 0"},
		{name: "negative playroom port", forwards: []LocalForward{{8080, -1}}, wantErr: "playroom port -1"},
		{name: "local port too high", forwards: []LocalForward{{65536, 3000}}, wantErr: "local port 65536"},
		{name: "playroom port too high", forwards: []LocalForward{{8080, 70000}}, wantErr: "playroom port 70000"},
		{name: "the same local port twice", forwards: []LocalForward{{8080, 3000}, {8080, 4000}}, wantErr: "local port 8080 is forwarded twice"},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			err := validateForwards(test.forwards)
			if test.wantErr == "" {
				if err != nil {
					t.Fatalf("validateForwards() = %v, want nil", err)
				}
				return
			}
			if err == nil || !strings.Contains(err.Error(), test.wantErr) {
				t.Fatalf("validateForwards() = %v, want an error containing %q", err, test.wantErr)
			}
		})
	}
}

func TestConnectRefusesInvalidForwardsBeforeOpeningATerminal(t *testing.T) {
	err := Connect(ConnectInput{Name: "demo", Forwards: []LocalForward{{LocalPort: 8080, RemotePort: 0}}})
	if err == nil || !strings.Contains(err.Error(), "playroom port 0") {
		t.Fatalf("Connect() = %v, want the port refused", err)
	}
}

func TestBusyLocalPorts(t *testing.T) {
	taken, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Skipf("no loopback to listen on: %v", err)
	}
	defer taken.Close()
	busyPort := taken.Addr().(*net.TCPAddr).Port

	free, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	freePort := free.Addr().(*net.TCPAddr).Port
	free.Close()

	t.Run("names only the ports that are in use", func(t *testing.T) {
		busy, err := BusyLocalPorts([]int{freePort, busyPort})
		if err != nil || !slices.Equal(busy, []int{busyPort}) {
			t.Fatalf("BusyLocalPorts() = %v, %v, want [%d]", busy, err, busyPort)
		}
	})

	t.Run("leaves a free port free afterwards", func(t *testing.T) {
		if _, err := BusyLocalPorts([]int{freePort}); err != nil {
			t.Fatal(err)
		}
		again, err := net.Listen("tcp", net.JoinHostPort("127.0.0.1", strconv.Itoa(freePort)))
		if err != nil {
			t.Fatalf("the check kept port %d: %v", freePort, err)
		}
		again.Close()
	})

	t.Run("none is none", func(t *testing.T) {
		busy, err := BusyLocalPorts(nil)
		if err != nil || len(busy) != 0 {
			t.Fatalf("BusyLocalPorts(nil) = %v, %v", busy, err)
		}
	})

	t.Run("refuses a number that is not a port", func(t *testing.T) {
		for _, port := range []int{0, -1, 65536} {
			if _, err := BusyLocalPorts([]int{port}); err == nil {
				t.Errorf("BusyLocalPorts(%d) accepted it", port)
			}
		}
	})
}
