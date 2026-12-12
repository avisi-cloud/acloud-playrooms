package tools

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

// GitHubRepository is one search hit: only what the repo picker shows and fills in.
type GitHubRepository struct {
	Path        string
	Description string
	CloneURL    string
}

// GitHubSearch says whether gh could search and, if so, what it found.
type GitHubSearch struct {
	Available    bool
	Host         string
	Message      string
	Repositories []GitHubRepository
}

const (
	gitHubSearchLimit = 8
	// One list request takes about a second, so typing filters a list kept for a short while.
	gitHubListLifetime    = 2 * time.Minute
	reachableRepositories = "user/repos?affiliation=owner,collaborator,organization_member&sort=pushed&per_page=100"
)

// The app starts without the shell's PATH, so Homebrew's gh is looked up by hand.
var ghDirectories = []string{"/opt/homebrew/bin", "/usr/local/bin", "/opt/local/bin"}

// lookGh and runGh are replaced in tests.
var lookGh = findGh

var runGh = func(ctx context.Context, binary string, args ...string) ([]byte, error) {
	command := exec.CommandContext(ctx, binary, args...)
	var stdout bytes.Buffer
	command.Stdout = &stdout
	if err := command.Run(); err != nil {
		return stdout.Bytes(), err
	}
	return stdout.Bytes(), nil
}

var gitHubList struct {
	sync.Mutex
	host         string
	fetchedAt    time.Time
	repositories []GitHubRepository
}

func findGh() string {
	if found, err := exec.LookPath("gh"); err == nil {
		return found
	}
	for _, directory := range ghDirectories {
		candidate := filepath.Join(directory, "gh")
		if path, err := exec.LookPath(candidate); err == nil {
			return path
		}
	}
	return ""
}

// ghHost reads the host gh is logged in to; empty when it is not logged in.
func ghHost(ctx context.Context, binary string) string {
	output, err := runGh(ctx, binary, "auth", "status")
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

// SearchGitHubRepositories searches the repositories the gh user can reach (own, collaborator,
// organisation). Read-only: gh uses its own login, and the token is never read here.
func SearchGitHubRepositories(ctx context.Context, text string) GitHubSearch {
	binary := lookGh()
	if binary == "" {
		return GitHubSearch{Message: "gh is not installed. Install it with `brew install gh` and run `gh auth login`."}
	}
	host := ghHost(ctx, binary)
	if host == "" {
		return GitHubSearch{Message: "gh is not logged in. Run `gh auth login` in a terminal."}
	}
	search := GitHubSearch{Available: true, Host: host, Repositories: []GitHubRepository{}}
	text = strings.TrimSpace(text)
	if text == "" {
		return search
	}
	reachable, err := reachableGitHubRepositories(ctx, binary, host)
	if err != nil {
		search.Message = err.Error()
		return search
	}
	needle := strings.ToLower(text)
	for _, repository := range reachable {
		if len(search.Repositories) == gitHubSearchLimit {
			break
		}
		if strings.Contains(strings.ToLower(repository.Path+" "+repository.Description), needle) {
			search.Repositories = append(search.Repositories, repository)
		}
	}
	return search
}

func reachableGitHubRepositories(ctx context.Context, binary, host string) ([]GitHubRepository, error) {
	gitHubList.Lock()
	defer gitHubList.Unlock()
	if gitHubList.host == host && time.Since(gitHubList.fetchedAt) < gitHubListLifetime {
		return gitHubList.repositories, nil
	}
	output, err := runGh(ctx, binary, "api", "--paginate", reachableRepositories,
		"--jq", `.[] | {path: .full_name, description: .description, cloneUrl: .clone_url}`)
	if err != nil {
		return nil, fmt.Errorf("GitHub search failed: %s", firstLine(string(output), err))
	}
	repositories := []GitHubRepository{}
	decoder := json.NewDecoder(bytes.NewReader(output))
	for decoder.More() {
		var entry struct {
			Path        string  `json:"path"`
			Description *string `json:"description"`
			CloneURL    string  `json:"cloneUrl"`
		}
		if err := decoder.Decode(&entry); err != nil {
			return nil, fmt.Errorf("GitHub returned output this app cannot read: %s", firstLine(string(output), err))
		}
		repository := GitHubRepository{Path: entry.Path, CloneURL: entry.CloneURL}
		if entry.Description != nil {
			repository.Description = strings.TrimSpace(*entry.Description)
		}
		repositories = append(repositories, repository)
	}
	gitHubList.host, gitHubList.fetchedAt, gitHubList.repositories = host, time.Now(), repositories
	return repositories, nil
}
