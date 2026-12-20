package playroom

import (
	"errors"
	"fmt"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"strings"
)

// httpProxyMaximumBytes is acloud's limit for the proxy's files and variables together (a Kubernetes Secret).
const httpProxyMaximumBytes = 1 << 20

// httpProxyNone is how `playroom update` spells "remove them all".
const httpProxyNone = "none"

// The key rule of --http-proxy-env, the same as Kubernetes uses for variable names.
var httpProxyEnvironmentKey = regexp.MustCompile(`^[-._a-zA-Z][-._a-zA-Z0-9]*$`)

// httpProxyChoices is what create and update share about the proxy settings.
type httpProxyChoices struct {
	Image                string
	Env                  []string
	Files                []string
	CAFile               string
	GenerateCADir        string
	WorkspaceNamespaceOn bool
	// IsUpdate makes a variable called none an error: update reads that as "clear them all".
	IsUpdate bool
}

func nonBlank(values []string) []string {
	var kept []string
	for _, value := range values {
		if strings.TrimSpace(value) != "" {
			kept = append(kept, strings.TrimSpace(value))
		}
	}
	return kept
}

// validateHTTPProxyEnv checks KEY or KEY=VAL entries and returns the bytes of their literal values.
func validateHTTPProxyEnv(entries []string, isUpdate bool) (int, error) {
	bytes := 0
	for _, entry := range nonBlank(entries) {
		key, value, _ := strings.Cut(entry, "=")
		if key == "" {
			return 0, fmt.Errorf("HTTP proxy variable %q has an empty name; use KEY=VAL", entry)
		}
		if !httpProxyEnvironmentKey.MatchString(key) {
			return 0, fmt.Errorf("HTTP proxy variable name %q is not valid", key)
		}
		if isUpdate && strings.EqualFold(entry, httpProxyNone) {
			return 0, fmt.Errorf("HTTP proxy variable %q would clear all variables on update; choose another name", entry)
		}
		bytes += len(value)
	}
	return bytes, nil
}

func expandHomeDirectory(location string) string {
	if !strings.HasPrefix(location, "~/") {
		return location
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return location
	}
	return filepath.Join(home, location[2:])
}

func isAbsoluteContainerPath(location string) bool {
	return path.IsAbs(location) && path.Clean(location) == location && location != "/"
}

// validateHTTPProxyFiles checks LOCAL:PATH entries and returns the bytes of their contents and their paths in the proxy.
func validateHTTPProxyFiles(entries []string) (int, []string, error) {
	bytes := 0
	var destinations []string
	for _, entry := range nonBlank(entries) {
		// The last colon: a Windows path has one of its own.
		colon := strings.LastIndex(entry, ":")
		if colon <= 0 {
			return 0, nil, fmt.Errorf("HTTP proxy file %q: use LOCAL:PATH", entry)
		}
		local, destination := entry[:colon], entry[colon+1:]
		if !isAbsoluteContainerPath(destination) {
			return 0, nil, fmt.Errorf("HTTP proxy file %q: %q must be the absolute path of a file", entry, destination)
		}
		for _, other := range destinations {
			if other == destination {
				return 0, nil, fmt.Errorf("HTTP proxy file %s is given more than once", destination)
			}
		}
		info, err := os.Stat(expandHomeDirectory(local))
		if err != nil {
			return 0, nil, fmt.Errorf("HTTP proxy file %q: %w", local, err)
		}
		if !info.Mode().IsRegular() {
			return 0, nil, fmt.Errorf("HTTP proxy file %q is not a file", local)
		}
		reader, err := os.Open(expandHomeDirectory(local))
		if err != nil {
			return 0, nil, fmt.Errorf("HTTP proxy file %q: %w", local, err)
		}
		_ = reader.Close()
		destinations = append(destinations, destination)
		bytes += int(info.Size())
	}
	return bytes, destinations, nil
}

// validate refuses what acloud would reject, before anything runs.
func (choices httpProxyChoices) validate() error {
	var problems []error
	if strings.TrimSpace(choices.CAFile) != "" && strings.TrimSpace(choices.GenerateCADir) != "" {
		problems = append(problems, errors.New("an HTTP proxy CA file and a generated CA cannot be combined; choose one"))
	}
	if strings.TrimSpace(choices.Image) != "" && choices.WorkspaceNamespaceOn {
		problems = append(problems, errors.New("an HTTP proxy requires a playroom without a workspace namespace: pods deployed there would bypass the proxy"))
	}
	if dir := strings.TrimSpace(choices.GenerateCADir); dir != "" && !isAbsoluteContainerPath(dir) {
		problems = append(problems, fmt.Errorf("the generated CA directory %q must be an absolute path in the proxy's container", dir))
	}
	if file := strings.TrimSpace(choices.CAFile); file != "" {
		if _, err := os.Stat(expandHomeDirectory(file)); err != nil {
			problems = append(problems, fmt.Errorf("HTTP proxy CA file %q: %w", file, err))
		}
	}
	environmentBytes, err := validateHTTPProxyEnv(choices.Env, choices.IsUpdate)
	if err != nil {
		problems = append(problems, err)
	}
	fileBytes, destinations, err := validateHTTPProxyFiles(choices.Files)
	if err != nil {
		problems = append(problems, err)
	}
	if dir := strings.TrimSpace(choices.GenerateCADir); dir != "" {
		for _, destination := range destinations {
			if destination == dir+"/tls.crt" || destination == dir+"/tls.key" {
				problems = append(problems, fmt.Errorf("HTTP proxy file %s is where the generated CA goes", destination))
			}
		}
	}
	if total := environmentBytes + fileBytes; total > httpProxyMaximumBytes {
		problems = append(problems, fmt.Errorf("the HTTP proxy's variables and files are %d bytes together; the maximum is %d", total, httpProxyMaximumBytes))
	}
	return errors.Join(problems...)
}
