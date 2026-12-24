package local

import (
	"os"
	"path/filepath"
	"reflect"
	"regexp"
	"strings"
	"testing"
)

func TestTemplatesRoundTripAndPrivateStorage(t *testing.T) {
	path := filepath.Join(t.TempDir(), "config", "templates.json")
	templates := []PlayroomTemplate{{Name: "Web", Options: PlayroomTemplateOptions{Image: "base", Env: []string{"TOKEN"}, Privileged: true, IdleTimeout: "off", Ports: []string{"8080:80"}}}}
	if err := WritePlayroomTemplates(path, templates); err != nil {
		t.Fatal(err)
	}
	got, err := ReadPlayroomTemplates(path)
	if err != nil || len(got) != 1 || got[0].Options.Env[0] != "TOKEN" || !got[0].Options.Privileged || got[0].Options.IdleTimeout != "off" {
		t.Fatalf("round trip: %+v %v", got, err)
	}
	info, _ := os.Stat(path)
	if info.Mode().Perm() != 0600 {
		t.Fatal("template file must be private")
	}
}

func TestTemplatesRejectInvalidFiles(t *testing.T) {
	for _, content := range []string{
		`{"version":2,"templates":[]}`,
		`{"version":1,"templates":[],"other":true}`,
		`{"version":1,"templates":[{"name":"Web","options":{"secret":"value"}}]}`,
		`{"version":1,"templates":[{"name":"Web","options":{"env":["TOKEN=value"]}}]}`,
		`{"version":1,"templates":[{"name":"Web","options":{"exposure":"public"}}]}`,
		`{"version":1,"templates":[{"name":"Web","options":{"capabilities":"all"}}]}`,
		`{"version":1,"templates":[{"name":"Web","options":{}},{"name":"Web","options":{}}]}`,
		`{"version":1,"templates":[{"name":" ","options":{}}]}`,
		`{"version":1,"templates":[]} {}`,
		`{"version":1}`,
		`{"version":1,"templates":[{"name":"Web","options":{"exposure":"nodeport","nodePortSSH":true}}]}`,
	} {
		if _, err := DecodePlayroomTemplates([]byte(content)); err == nil {
			t.Errorf("accepted %s", content)
		}
	}
}

func TestTemplatesMissingAndCorruptStorage(t *testing.T) {
	path := filepath.Join(t.TempDir(), "templates.json")
	if got, err := ReadPlayroomTemplates(path); err != nil || len(got) != 0 {
		t.Fatalf("missing: %v %v", got, err)
	}
	if err := os.WriteFile(path, []byte("broken"), 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := ReadPlayroomTemplates(path); err == nil || !strings.Contains(err.Error(), "invalid template file") {
		t.Fatal("corruption must be reported")
	}
	if err := WritePlayroomTemplates(path, []PlayroomTemplate{{Name: "Invalid", Options: PlayroomTemplateOptions{Env: []string{"TOKEN=value"}}}}); err == nil {
		t.Fatal("invalid writes must be refused")
	}
	content, _ := os.ReadFile(path)
	if string(content) != "broken" {
		t.Fatal("invalid write changed storage")
	}
}

func TestTemplateValidationUsesAllProvidedOptions(t *testing.T) {
	template := PlayroomTemplate{Name: "Web", Options: PlayroomTemplateOptions{Image: "base", Env: []string{"TOKEN"}}}
	content, err := EncodePlayroomTemplates([]PlayroomTemplate{template})
	if err != nil {
		t.Fatal(err)
	}
	for _, invalid := range []string{
		strings.Replace(string(content), `"TOKEN"`, `"TOKEN=value"`, 1),
		strings.Replace(string(content), `"exposure": ""`, `"exposure": "public"`, 1),
		strings.Replace(string(content), `"capabilities": ""`, `"capabilities": "all"`, 1),
		strings.Replace(string(content), `"privileged": false`, `"privileged": null`, 1),
		strings.Replace(string(content), `"privileged": false`, `"privileged": "yes"`, 1),
		strings.Replace(string(content), `"image": "base",`, ``, 1),
	} {
		if _, err := DecodePlayroomTemplates([]byte(invalid)); err == nil {
			t.Errorf("accepted invalid options: %s", invalid)
		}
	}
	for _, options := range []PlayroomTemplateOptions{
		{IdleTimeout: "5m"}, {Env: []string{"TOKEN=value"}}, {Exposure: "public"}, {Capabilities: "all"}, {Exposure: TemplateExposureNodeport, NodePortSSH: true},
	} {
		if err := ValidatePlayroomTemplates([]PlayroomTemplate{{Name: "Web", Options: options}}); err == nil {
			t.Errorf("accepted %+v", options)
		}
	}
	if _, err := EncodePlayroomTemplates([]PlayroomTemplate{template, template}); err == nil {
		t.Fatal("accepted duplicate names")
	}
}

func TestTemplatesKeepTheHTTPProxyOptionsAndOnlyKeysOfItsVariables(t *testing.T) {
	path := filepath.Join(t.TempDir(), "templates.json")
	options := PlayroomTemplateOptions{
		Env: []string{}, Git: []string{}, Copy: []string{}, Ports: []string{}, CapAdd: []string{},
		HTTPProxyImage: "registry.example.com/proxy:1", HTTPProxyEnv: []string{"PROXY_TOKEN"},
		HTTPProxyFiles: []string{"./proxy.yaml:/etc/proxy/proxy.yaml"}, HTTPProxyGenerateCADir: "/etc/proxy/ca",
	}
	if err := WritePlayroomTemplates(path, []PlayroomTemplate{{Name: "Proxied", Options: options}}); err != nil {
		t.Fatal(err)
	}
	got, err := ReadPlayroomTemplates(path)
	if err != nil || len(got) != 1 || !reflect.DeepEqual(got[0].Options, options) {
		t.Fatalf("round trip: %+v %v", got, err)
	}
	for _, invalid := range []PlayroomTemplateOptions{
		{HTTPProxyImage: "proxy", HTTPProxyEnv: []string{"PROXY_TOKEN=value"}},
		{HTTPProxyImage: "proxy", HTTPProxyFiles: []string{"proxy.yaml"}},
		{HTTPProxyImage: "proxy", HTTPProxyFiles: []string{"proxy.yaml:relative/path"}},
		{HTTPProxyImage: "proxy", HTTPProxyCAFile: "ca.pem", HTTPProxyGenerateCADir: "/etc/proxy/ca"},
		{HTTPProxyEnv: []string{"PROXY_TOKEN"}},
		{HTTPProxyGenerateCADir: "/etc/proxy/ca"},
		{HTTPProxyImage: "proxy", WorkspaceNamespace: true},
	} {
		if err := ValidatePlayroomTemplates([]PlayroomTemplate{{Name: "Web", Options: invalid}}); err == nil {
			t.Errorf("accepted %+v", invalid)
		}
	}
}

func TestTemplateFilesWithoutHTTPProxyOrIdleTimeoutOptionsStillImport(t *testing.T) {
	content, err := EncodePlayroomTemplates([]PlayroomTemplate{{Name: "Old", Options: PlayroomTemplateOptions{Image: "base"}}})
	if err != nil {
		t.Fatal(err)
	}
	older := string(content)
	for _, key := range []string{"idleTimeout", "httpProxyImage", "httpProxyEnv", "httpProxyFiles", "httpProxyCAFile", "httpProxyGenerateCADir"} {
		older = regexp.MustCompile(`(?m)^\s*"`+key+`":.*\n`).ReplaceAllString(older, "")
	}
	older = strings.Replace(older, `"forceInstall": false,`, `"forceInstall": false`, 1)
	if strings.Contains(older, "httpProxy") {
		t.Fatalf("test setup left proxy options in: %s", older)
	}
	templates, err := DecodePlayroomTemplates([]byte(older))
	if err != nil || len(templates) != 1 || templates[0].Options.HTTPProxyImage != "" || templates[0].Options.IdleTimeout != "" {
		t.Fatalf("older file: %+v %v", templates, err)
	}
	reencoded, err := EncodePlayroomTemplates(templates)
	if err != nil || !strings.Contains(string(reencoded), `"httpProxyEnv": []`) {
		t.Fatalf("a new write must spell out the empty proxy lists: %s %v", reencoded, err)
	}
	if _, err := DecodePlayroomTemplates([]byte(strings.Replace(string(content), `"httpProxyEnv": []`, `"httpProxyEnv": null`, 1))); err == nil {
		t.Fatal("a null proxy option must still be refused")
	}
}
