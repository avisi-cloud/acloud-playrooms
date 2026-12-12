package tools

import (
	"context"
	"encoding/json"
	"fmt"
	"net/url"
	"strings"
)

// GitBranches says whether glab or gh could list the branches of one repository and, if so, which.
type GitBranches struct {
	// Available is false when neither tool is logged in to the repository's host, or the read failed.
	Available     bool
	Message       string
	DefaultBranch string
	// Branches has the default branch first.
	Branches []string
	// Truncated is true when the host has more branches than the one page that was read.
	Truncated bool
}

const gitBranchLimit = 100

// ListGitBranches reads the branches of a clone URL through glab or gh, whichever is logged in
// to its host. Read-only: the tools use their own login, and no token is read here.
func ListGitBranches(ctx context.Context, cloneURL string) GitBranches {
	parsed, err := url.Parse(strings.TrimSpace(cloneURL))
	if err != nil || parsed.Scheme != "https" || parsed.Host == "" {
		return GitBranches{}
	}
	repositoryPath := strings.Trim(strings.TrimSuffix(strings.Trim(parsed.Path, "/"), ".git"), "/")
	if repositoryPath == "" {
		return GitBranches{}
	}
	if binary := lookGlab(); binary != "" && strings.EqualFold(glabHost(ctx, binary), parsed.Host) {
		return gitLabBranches(ctx, binary, repositoryPath)
	}
	if binary := lookGh(); binary != "" && strings.EqualFold(ghHost(ctx, binary), parsed.Host) {
		return gitHubBranches(ctx, binary, repositoryPath)
	}
	return GitBranches{}
}

func gitLabBranches(ctx context.Context, binary, repositoryPath string) GitBranches {
	endpoint := fmt.Sprintf("projects/%s/repository/branches?per_page=%d", url.PathEscape(repositoryPath), gitBranchLimit)
	output, err := runGlab(ctx, binary, "api", endpoint)
	if err != nil {
		return GitBranches{Message: fmt.Sprintf("GitLab branches failed: %s", firstLine(string(output), err))}
	}
	var entries []struct {
		Name    string `json:"name"`
		Default bool   `json:"default"`
	}
	if err := json.Unmarshal(output, &entries); err != nil {
		return GitBranches{Message: fmt.Sprintf("GitLab returned output this app cannot read: %s", firstLine(string(output), err))}
	}
	names := make([]string, 0, len(entries))
	defaultBranch := ""
	for _, entry := range entries {
		names = append(names, entry.Name)
		if entry.Default {
			defaultBranch = entry.Name
		}
	}
	return branchesWithDefaultFirst(names, defaultBranch)
}

func gitHubBranches(ctx context.Context, binary, repositoryPath string) GitBranches {
	owner, name, found := strings.Cut(repositoryPath, "/")
	if !found || strings.Contains(name, "/") {
		return GitBranches{}
	}
	repository := "repos/" + url.PathEscape(owner) + "/" + url.PathEscape(name)
	output, err := runGh(ctx, binary, "api", repository, "--jq", ".default_branch")
	if err != nil {
		return GitBranches{Message: fmt.Sprintf("GitHub branches failed: %s", firstLine(string(output), err))}
	}
	defaultBranch := strings.TrimSpace(string(output))
	output, err = runGh(ctx, binary, "api", fmt.Sprintf("%s/branches?per_page=%d", repository, gitBranchLimit), "--jq", ".[].name")
	if err != nil {
		return GitBranches{Message: fmt.Sprintf("GitHub branches failed: %s", firstLine(string(output), err))}
	}
	names := []string{}
	for _, line := range strings.Split(string(output), "\n") {
		if line = strings.TrimSpace(line); line != "" {
			names = append(names, line)
		}
	}
	return branchesWithDefaultFirst(names, defaultBranch)
}

func branchesWithDefaultFirst(names []string, defaultBranch string) GitBranches {
	branches := GitBranches{
		Available:     true,
		DefaultBranch: defaultBranch,
		Branches:      []string{},
		Truncated:     len(names) >= gitBranchLimit,
	}
	if defaultBranch != "" {
		branches.Branches = append(branches.Branches, defaultBranch)
	}
	for _, name := range names {
		if name != defaultBranch {
			branches.Branches = append(branches.Branches, name)
		}
	}
	return branches
}
