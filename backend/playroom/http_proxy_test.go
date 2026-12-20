package playroom

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func writeProxyFile(t *testing.T, size int) string {
	t.Helper()
	location := filepath.Join(t.TempDir(), "proxy.yaml")
	if err := os.WriteFile(location, make([]byte, size), 0o600); err != nil {
		t.Fatal(err)
	}
	return location
}

func TestValidateCreateInputRefusesWhatACloudWouldRefuse(t *testing.T) {
	file := writeProxyFile(t, 10)
	tests := []struct {
		name    string
		input   CreateInput
		wantErr string
	}{
		{"a valid proxy", CreateInput{HTTPProxyImage: "proxy", HTTPProxyEnv: []string{"A=b", "TOKEN"}, HTTPProxyFiles: []string{file + ":/etc/p.yaml"}, HTTPProxyGenerateCADir: "/etc/ca"}, ""},
		{"no proxy at all", CreateInput{}, ""},
		{"a CA file and a generated CA", CreateInput{HTTPProxyImage: "proxy", HTTPProxyCAFile: file, HTTPProxyGenerateCADir: "/etc/ca"}, "cannot be combined"},
		{"a proxy with a workspace namespace", CreateInput{HTTPProxyImage: "proxy", WorkspaceNamespace: true}, "without a workspace namespace"},
		{"proxy settings without an image", CreateInput{HTTPProxyEnv: []string{"A=b"}}, "need an HTTP proxy image"},
		{"a CA without an image", CreateInput{HTTPProxyGenerateCADir: "/etc/ca"}, "need an HTTP proxy image"},
		{"a relative generated CA directory", CreateInput{HTTPProxyImage: "proxy", HTTPProxyGenerateCADir: "etc/ca"}, "absolute path"},
		{"a missing CA file", CreateInput{HTTPProxyImage: "proxy", HTTPProxyCAFile: file + ".missing"}, "HTTP proxy CA file"},
		{"a variable without a name", CreateInput{HTTPProxyImage: "proxy", HTTPProxyEnv: []string{"=value"}}, "empty name"},
		{"a variable with an invalid name", CreateInput{HTTPProxyImage: "proxy", HTTPProxyEnv: []string{"1A=b"}}, "is not valid"},
		{"a file without a destination", CreateInput{HTTPProxyImage: "proxy", HTTPProxyFiles: []string{file}}, "LOCAL:PATH"},
		{"a file with a relative destination", CreateInput{HTTPProxyImage: "proxy", HTTPProxyFiles: []string{file + ":etc/p"}}, "absolute path"},
		{"a file that is not there", CreateInput{HTTPProxyImage: "proxy", HTTPProxyFiles: []string{file + ".missing:/etc/p"}}, "proxy.yaml.missing"},
		{"a directory instead of a file", CreateInput{HTTPProxyImage: "proxy", HTTPProxyFiles: []string{filepath.Dir(file) + ":/etc/p"}}, "not a file"},
		{"the same destination twice", CreateInput{HTTPProxyImage: "proxy", HTTPProxyFiles: []string{file + ":/etc/p", file + ":/etc/p"}}, "more than once"},
		{"a file where the generated CA goes", CreateInput{HTTPProxyImage: "proxy", HTTPProxyFiles: []string{file + ":/etc/ca/tls.key"}, HTTPProxyGenerateCADir: "/etc/ca"}, "generated CA goes"},
		{"files and variables over 1 MiB together", CreateInput{HTTPProxyImage: "proxy", HTTPProxyFiles: []string{writeProxyFile(t, httpProxyMaximumBytes-3) + ":/etc/p"}, HTTPProxyEnv: []string{"A=1234"}}, "maximum is"},
		{"files and variables of exactly 1 MiB", CreateInput{HTTPProxyImage: "proxy", HTTPProxyFiles: []string{writeProxyFile(t, httpProxyMaximumBytes-3) + ":/etc/p"}, HTTPProxyEnv: []string{"A=123"}}, ""},
	}
	for _, testCase := range tests {
		t.Run(testCase.name, func(t *testing.T) {
			err := validateCreateInput(testCase.input)
			if testCase.wantErr == "" && err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
			if testCase.wantErr != "" && (err == nil || !strings.Contains(err.Error(), testCase.wantErr)) {
				t.Fatalf("error = %v, want it to contain %q", err, testCase.wantErr)
			}
		})
	}
}

func TestValidateUpdateInputRefusesWhatACloudWouldRefuse(t *testing.T) {
	file := writeProxyFile(t, 10)
	tests := []struct {
		name    string
		input   UpdateInput
		wantErr string
	}{
		{"nothing about the proxy", UpdateInput{}, ""},
		{"replaced variables and files", UpdateInput{ChangeHTTPProxyEnv: true, HTTPProxyEnv: []string{"A=b"}, ChangeHTTPProxyFiles: true, HTTPProxyFiles: []string{file + ":/etc/p"}}, ""},
		{"clearing variables and files", UpdateInput{ChangeHTTPProxyEnv: true, ChangeHTTPProxyFiles: true}, ""},
		{"variables that are not being replaced are not checked", UpdateInput{HTTPProxyEnv: []string{"=broken"}}, ""},
		{"a CA file and a generated CA", UpdateInput{HTTPProxyCAFile: file, HTTPProxyGenerateCADir: "/etc/ca"}, "cannot be combined"},
		{"a new image next to a new workspace namespace", UpdateInput{HTTPProxyImage: "proxy", ChangeWorkspaceNamespace: true, WorkspaceNamespace: true}, "without a workspace namespace"},
		{"a new image next to removing the workspace namespace", UpdateInput{HTTPProxyImage: "proxy", ChangeWorkspaceNamespace: true}, ""},
		{"setting and removing the proxy", UpdateInput{HTTPProxyImage: "proxy", RemoveHTTPProxy: true}, "both set and removed"},
		{"removing the proxy with new variables", UpdateInput{RemoveHTTPProxy: true, ChangeHTTPProxyEnv: true, HTTPProxyEnv: []string{"A=b"}}, "cannot also get"},
		{"removing the proxy with a new CA", UpdateInput{RemoveHTTPProxy: true, HTTPProxyGenerateCADir: "/etc/ca"}, "cannot also get"},
		{"removing the proxy and clearing its variables", UpdateInput{RemoveHTTPProxy: true, ChangeHTTPProxyEnv: true}, ""},
		{"setting and removing the CA", UpdateInput{RemoveHTTPProxyCA: true, HTTPProxyGenerateCADir: "/etc/ca"}, "both set and removed"},
		{"a variable called none", UpdateInput{ChangeHTTPProxyEnv: true, HTTPProxyEnv: []string{"none"}}, "clear all variables"},
		{"a file with a bad destination", UpdateInput{ChangeHTTPProxyFiles: true, HTTPProxyFiles: []string{file + ":relative"}}, "absolute path"},
	}
	for _, testCase := range tests {
		t.Run(testCase.name, func(t *testing.T) {
			err := validateUpdateInput(testCase.input)
			if testCase.wantErr == "" && err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
			if testCase.wantErr != "" && (err == nil || !strings.Contains(err.Error(), testCase.wantErr)) {
				t.Fatalf("error = %v, want it to contain %q", err, testCase.wantErr)
			}
		})
	}
}

func TestProxyEnvironmentValuesNeverShowInThePreview(t *testing.T) {
	create := strings.Join(PreviewCreate(CreateInput{Name: "demo", HTTPProxyImage: "proxy", HTTPProxyEnv: []string{"UPSTREAM_USER=alice-and-bob"}}), " ")
	update := strings.Join(PreviewUpdate(UpdateInput{Name: "demo", ChangeHTTPProxyEnv: true, HTTPProxyEnv: []string{"UPSTREAM_USER=alice-and-bob"}}), " ")
	for _, preview := range []string{create, update} {
		if strings.Contains(preview, "alice-and-bob") || !strings.Contains(preview, "UPSTREAM_USER=<redacted>") {
			t.Fatalf("unsafe preview: %s", preview)
		}
	}
}

func TestUpdateReadsBareProxyKeysFromTheHostAndAsksAboutMissingOnes(t *testing.T) {
	directory := t.TempDir()
	t.Setenv("HOME", directory)
	t.Setenv("XDG_CONFIG_HOME", directory)
	t.Setenv("PROXY_DEMO_TOKEN", "host-private")
	binary := filepath.Join(directory, "acloud-fake")
	script := `#!/bin/sh
if [ "$EXPECT_PRESENT" = yes ]; then
 test "$PROXY_DEMO_TOKEN" = host-private || exit 2
else
 test "${PROXY_DEMO_TOKEN+x}" != x || exit 3
fi
for argument in "$@"; do
 case "$argument" in *host-private*) exit 5;; esac
done
`
	if err := os.WriteFile(binary, []byte(script), 0o700); err != nil {
		t.Fatal(err)
	}
	t.Setenv("ACLOUD_BINARY", binary)
	input := UpdateInput{Name: "demo", ChangeHTTPProxyEnv: true, HTTPProxyEnv: []string{"PROXY_DEMO_TOKEN"}}
	t.Setenv("EXPECT_PRESENT", "yes")
	if err := Update(context.Background(), "", input); err != nil {
		t.Fatal(err)
	}

	os.Unsetenv("PROXY_DEMO_TOKEN")
	if err := Update(context.Background(), "", input); err == nil || err.Error() != "PROXY_DEMO_TOKEN is not set. Update without it?" {
		t.Fatalf("a missing variable was not asked about: %v", err)
	}
	input.MissingEnvironmentConfirmed = []string{"PROXY_DEMO_TOKEN"}
	t.Setenv("EXPECT_PRESENT", "no")
	if err := Update(context.Background(), "", input); err != nil {
		t.Fatal(err)
	}

	// Keys of a set that is not being replaced are not the command's business.
	unrelated := UpdateInput{Name: "demo", HTTPProxyEnv: []string{"PROXY_DEMO_TOKEN"}}
	if err := Update(context.Background(), "", unrelated); err != nil {
		t.Fatalf("keys that were not sent must not be resolved: %v", err)
	}
}

func TestCreateReadsBareProxyKeysFromTheHost(t *testing.T) {
	t.Setenv("PROXY_DEMO_TOKEN", "")
	os.Unsetenv("PROXY_DEMO_TOKEN")
	err := Create(context.Background(), "", CreateInput{HTTPProxyImage: "proxy", HTTPProxyEnv: []string{"PROXY_DEMO_TOKEN"}})
	if err == nil || err.Error() != "PROXY_DEMO_TOKEN is not set. Create without it?" {
		t.Fatalf("a missing proxy variable was not asked about: %v", err)
	}
}
