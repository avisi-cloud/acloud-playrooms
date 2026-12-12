package local

import (
	"bytes"
	"context"
	"errors"
	"net/url"
	"os/exec"
	"slices"
	"strings"
	"time"

	"github.com/avisi-cloud/acloud-playrooms/backend/tools"
)

type GitTokenProvider string

const (
	GitTokenGitLab GitTokenProvider = "GitLab"
	GitTokenGitHub GitTokenProvider = "GitHub"
)

type GitTokenStatus string

const (
	GitTokenUnavailable GitTokenStatus = "not available"
	GitTokenManual      GitTokenStatus = "forwarded manually"
	GitTokenGlab        GitTokenStatus = "passed from glab"
	GitTokenGh          GitTokenStatus = "passed from gh"
)

type GitTokenPresence struct {
	Repository string
	Provider   GitTokenProvider
	Status     GitTokenStatus
}

type GitTokenCheck struct {
	Presence []GitTokenPresence
	Problem  string
}

// CheckGitTokens returns only status; credentials never cross the backend boundary.
func CheckGitTokens(ctx context.Context, repositories, entries []string) GitTokenCheck {
	environment := Environment{}
	check := GitTokenCheck{Presence: []GitTokenPresence{}}
	if err := environment.resolveGitTokens(ctx, repositories, entries, &check, tools.FindGitCommand); err != nil {
		check.Problem = err.Error()
	}
	statuses := map[string]GitTokenPresence{}
	for _, presence := range check.Presence {
		statuses[presence.Repository] = presence
	}
	check.Presence = []GitTokenPresence{}
	for _, repository := range repositories {
		if strings.TrimSpace(repository) == "" {
			continue
		}
		presence, found := statuses[repository]
		if !found {
			presence = GitTokenPresence{Repository: repository, Provider: GitTokenGitLab, Status: GitTokenUnavailable}
			if gitRepositoryHost(repository) == "github.com" {
				presence.Provider = GitTokenGitHub
			}
		}
		check.Presence = append(check.Presence, presence)
	}
	return check
}

// ResolveGitTokens extends the same private child environment as login-shell forwarding.
func (environment *Environment) ResolveGitTokens(ctx context.Context, repositories, entries []string) error {
	return environment.resolveGitTokens(ctx, repositories, entries, &GitTokenCheck{}, tools.FindGitCommand)
}

func (environment *Environment) resolveGitTokens(ctx context.Context, repositories, entries []string, check *GitTokenCheck, findCommand func(string) string) error {
	automaticKeys := GitTokenEnvironmentKeys(repositories, entries)
	if len(automaticKeys) > 0 {
		cloneKeys := append([]string{}, automaticKeys...)
		for _, entry := range entries {
			key, _, _ := strings.Cut(strings.TrimSpace(entry), "=")
			if slices.Contains([]string{"GITLAB_TOKEN", "GITHUB_TOKEN", "GH_TOKEN"}, key) && !slices.Contains(cloneKeys, key) {
				cloneKeys = append(cloneKeys, key)
			}
		}
		if len(cloneKeys) > 1 {
			return errors.New("acloud uses one clone token for all repositories; create GitLab and GitHub repositories separately, forward a token manually, or turn off passing Git tokens in Settings")
		}
	}
	hosts := map[string]string{}
	forwarded := map[string]bool{}
	for _, entry := range entries {
		key, _, _ := strings.Cut(strings.TrimSpace(entry), "=")
		forwarded[key] = true
	}
	for _, repository := range repositories {
		if strings.TrimSpace(repository) == "" {
			continue
		}
		host := gitRepositoryHost(repository)
		provider, command, key := GitTokenGitLab, "glab", "GITLAB_TOKEN"
		if host == "github.com" {
			provider, command, key = GitTokenGitHub, "gh", "GITHUB_TOKEN"
		}
		presence := GitTokenPresence{Repository: repository, Provider: provider, Status: GitTokenUnavailable}
		if forwarded[key] || (command == "gh" && forwarded["GH_TOKEN"]) {
			presence.Status = GitTokenManual
			check.Presence = append(check.Presence, presence)
			continue
		}
		if host == "" {
			check.Presence = append(check.Presence, presence)
			return errors.New("Cannot determine the Git token host; use an HTTPS or SSH repository URL, or turn off passing Git tokens in Settings")
		}
		if previous := hosts[key]; previous != "" {
			if previous != host {
				return errors.New("Only one host per Git provider can receive an automatic token; create separately, forward a token manually, or turn off passing Git tokens in Settings")
			}
			presence.Status = GitTokenGlab
			if command == "gh" {
				presence.Status = GitTokenGh
			}
			check.Presence = append(check.Presence, presence)
			continue
		}
		binary := findCommand(command)
		arguments := []string{"auth", "token", "--hostname", host}
		if command == "glab" {
			help := gitTokenCommandOutput(ctx, binary, []string{"auth", "token", "--help"})
			if !strings.Contains(help, "glab auth token") {
				help = gitTokenCommandOutput(ctx, binary, []string{"config", "get", "--help"})
				if strings.Contains(help, "--host") {
					arguments = []string{"config", "get", "token", "--host", host}
				} else {
					binary = ""
				}
			}
		}
		token := strings.TrimSpace(gitTokenCommandOutput(ctx, binary, arguments))
		if token == "" || strings.ContainsAny(token, "\r\n\x00") {
			check.Presence = append(check.Presence, presence)
			return errors.New(string(provider) + " token not available; install " + command + " and run " + command + " auth login --hostname " + host + ", or turn off passing Git tokens in Settings")
		}
		hosts[key] = host
		environment.values = append(environment.values, key+"="+token)
		environment.Presence = append(environment.Presence, EnvironmentPresence{Key: key, Set: true})
		presence.Status = GitTokenGlab
		if command == "gh" {
			presence.Status = GitTokenGh
		}
		check.Presence = append(check.Presence, presence)
	}
	return nil
}

func gitRepositoryHost(repository string) string {
	repository = strings.TrimSpace(repository)
	if !strings.Contains(repository, "://") {
		if _, address, found := strings.Cut(repository, "@"); found {
			host, _, _ := strings.Cut(address, ":")
			return strings.ToLower(host)
		}
		return ""
	}
	if ref := strings.LastIndex(repository, "@"); ref > strings.Index(repository, "://")+3 && strings.Contains(repository[strings.Index(repository, "://")+3:ref], "/") {
		repository = repository[:ref]
	}
	parsed, err := url.Parse(repository)
	if err != nil || (parsed.Scheme != "https" && parsed.Scheme != "http" && parsed.Scheme != "ssh") {
		return ""
	}
	return strings.ToLower(parsed.Hostname())
}

func gitTokenCommandOutput(ctx context.Context, binary string, arguments []string) string {
	if binary == "" {
		return ""
	}
	commandContext, cancel := context.WithTimeout(ctx, environmentTimeout)
	defer cancel()
	command := exec.CommandContext(commandContext, binary, arguments...)
	command.WaitDelay = 100 * time.Millisecond
	var output bytes.Buffer
	command.Stdout = &output
	if err := command.Run(); err != nil {
		return ""
	}
	return output.String()
}

// GitTokenEnvironmentKeys adds bare keys only, keeping previews identical to execution.
func GitTokenEnvironmentKeys(repositories, entries []string) []string {
	keys := []string{}
	forwarded := map[string]bool{}
	for _, entry := range entries {
		key, _, _ := strings.Cut(strings.TrimSpace(entry), "=")
		forwarded[key] = true
	}
	for _, repository := range repositories {
		if strings.TrimSpace(repository) == "" {
			continue
		}
		key := "GITLAB_TOKEN"
		if gitRepositoryHost(repository) == "github.com" {
			key = "GITHUB_TOKEN"
			if forwarded["GH_TOKEN"] {
				continue
			}
		}
		if !forwarded[key] {
			keys = append(keys, key)
			forwarded[key] = true
		}
	}
	return keys
}
