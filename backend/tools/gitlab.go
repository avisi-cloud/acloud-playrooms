package tools

import (
	"context"
	"encoding/json"
	"fmt"
	"net/url"
	"os/exec"
	"path/filepath"
	"strings"
)

// GitLabProject is one search hit: only what the repo picker shows and fills in.
type GitLabProject struct {
	Path        string
	Description string
	CloneURL    string
}

// GitLabSearch says whether glab could search and, if so, what it found.
type GitLabSearch struct {
	Available bool
	Host      string
	Message   string
	Projects  []GitLabProject
}

const gitLabSearchLimit = 8

// The app starts without the shell's PATH, so Homebrew's glab is looked up by hand.
var glabDirectories = []string{"/opt/homebrew/bin", "/usr/local/bin", "/opt/local/bin"}

// lookGlab and runGlab are replaced in tests.
var lookGlab = findGlab

var runGlab = func(ctx context.Context, binary string, args ...string) ([]byte, error) {
	return exec.CommandContext(ctx, binary, args...).CombinedOutput()
}

func findGlab() string {
	if found, err := exec.LookPath("glab"); err == nil {
		return found
	}
	for _, directory := range glabDirectories {
		candidate := filepath.Join(directory, "glab")
		if path, err := exec.LookPath(candidate); err == nil {
			return path
		}
	}
	return ""
}

// glabHost reads the host glab is logged in to; empty when it is not logged in.
func glabHost(ctx context.Context, binary string) string {
	output, err := runGlab(ctx, binary, "auth", "status")
	if err != nil {
		return ""
	}
	for _, line := range strings.Split(string(output), "\n") {
		if line != "" && !strings.HasPrefix(line, " ") && strings.Contains(line, ".") {
			return strings.TrimSpace(line)
		}
	}
	return ""
}

// SearchGitLabProjects searches the projects the glab user is a member of. Read-only: glab
// uses its own login, and the token is never read here.
func SearchGitLabProjects(ctx context.Context, text string) GitLabSearch {
	binary := lookGlab()
	if binary == "" {
		return GitLabSearch{Message: "glab is not installed. Install it with `brew install glab` and run `glab auth login`."}
	}
	host := glabHost(ctx, binary)
	if host == "" {
		return GitLabSearch{Message: "glab is not logged in. Run `glab auth login` in a terminal."}
	}
	search := GitLabSearch{Available: true, Host: host, Projects: []GitLabProject{}}
	text = strings.TrimSpace(text)
	if text == "" {
		return search
	}
	query := url.Values{
		"membership": {"true"},
		"simple":     {"true"},
		"search":     {text},
		"per_page":   {fmt.Sprint(gitLabSearchLimit)},
		"order_by":   {"last_activity_at"},
	}
	output, err := runGlab(ctx, binary, "api", "projects?"+query.Encode())
	if err != nil {
		search.Message = fmt.Sprintf("GitLab search failed: %s", firstLine(string(output), err))
		return search
	}
	var projects []struct {
		Path        string `json:"path_with_namespace"`
		Description string `json:"description"`
		CloneURL    string `json:"http_url_to_repo"`
	}
	if err := json.Unmarshal(output, &projects); err != nil {
		search.Message = fmt.Sprintf("GitLab returned output this app cannot read: %s", firstLine(string(output), err))
		return search
	}
	for _, project := range projects {
		search.Projects = append(search.Projects, GitLabProject{
			Path:        project.Path,
			Description: strings.TrimSpace(project.Description),
			CloneURL:    project.CloneURL,
		})
	}
	return search
}

func firstLine(output string, err error) string {
	if line, _, _ := strings.Cut(strings.TrimSpace(output), "\n"); line != "" {
		return line
	}
	return err.Error()
}
