package local

import (
	"context"
	"encoding/json"
	"io"
	"log"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/avisi-cloud/acloud-playrooms/backend/cli"
)

const latestReleaseAPI = "https://api.github.com/repos/avisi-cloud/acloud-playrooms/releases/latest"

// AcloudChannel is the Homebrew release channel the installed acloud comes from. Unknown means it was not installed by Homebrew.
type AcloudChannel string

const (
	AcloudChannelStable  AcloudChannel = "stable"
	AcloudChannelBeta    AcloudChannel = "beta"
	AcloudChannelUnknown AcloudChannel = "unknown"
)

// acloudCask is the Homebrew cask the installed acloud comes from; the stable and beta casks conflict, so exactly one can be installed.
type acloudCask string

const (
	acloudStableCask  acloudCask = "acloud"
	acloudBetaCask    acloudCask = "acloud-beta"
	acloudUnknownCask acloudCask = ""
)

const homebrewTap = "avisi-cloud/tools"

func (cask acloudCask) fullToken() string { return homebrewTap + "/" + string(cask) }

func (cask acloudCask) channel() AcloudChannel {
	switch cask {
	case acloudStableCask:
		return AcloudChannelStable
	case acloudBetaCask:
		return AcloudChannelBeta
	}
	return AcloudChannelUnknown
}

// UpdateStatus contains only versions reported as newer by their release source.
type UpdateStatus struct {
	AppVersion    string
	AcloudVersion string
	AcloudChannel AcloudChannel
}

type updateCache struct {
	AppCheckedAt  time.Time
	BrewCheckedAt time.Time
	AppVersion    string
	AcloudVersion string
	AcloudCask    acloudCask
}

type updateChecker struct {
	mutex  sync.Mutex
	cache  updateCache
	loaded bool
	path   string
	client *http.Client
	now    func() time.Time
	// installedCask is read on every check so a channel switch shows at once, not after a day.
	installedCask     func() acloudCask
	latestCaskVersion func(context.Context, acloudCask) string
}

var updates = updateChecker{
	client:            &http.Client{Timeout: 5 * time.Second, CheckRedirect: func(_ *http.Request, _ []*http.Request) error { return http.ErrUseLastResponse }},
	now:               time.Now,
	installedCask:     detectInstalledAcloudCask,
	latestCaskVersion: checkHomebrewUpdate,
}

// CheckUpdates caches attempts, including failures, so offline launches stay quiet for a day.
func CheckUpdates(ctx context.Context, appVersion string, checkApp bool) UpdateStatus {
	updates.mutex.Lock()
	defer updates.mutex.Unlock()
	if !updates.loaded {
		directory, err := os.UserCacheDir()
		if err != nil {
			log.Print("Version check cache unavailable; using session cache")
		} else {
			updates.path = filepath.Join(directory, "acloud-playrooms", "updates.json")
		}
	}
	return updates.check(ctx, appVersion, checkApp)
}

func (checker *updateChecker) check(ctx context.Context, appVersion string, checkApp bool) UpdateStatus {
	if !checker.loaded {
		checker.loaded = true
		raw, err := os.ReadFile(checker.path)
		if err == nil {
			if err := json.Unmarshal(raw, &checker.cache); err != nil {
				log.Print("Version check cache unreadable; checking releases again")
			}
		} else if !os.IsNotExist(err) {
			log.Print("Version check cache unavailable; using session cache")
		}
	}
	now := checker.now()
	changed := false
	if checkApp && (checker.cache.AppCheckedAt.IsZero() || now.Sub(checker.cache.AppCheckedAt) >= 24*time.Hour) {
		checker.cache.AppCheckedAt = now
		checker.cache.AppVersion = checker.latestRelease(ctx)
		changed = true
	}
	cask := checker.installedCask()
	if checker.cache.BrewCheckedAt.IsZero() || now.Sub(checker.cache.BrewCheckedAt) >= 24*time.Hour || checker.cache.AcloudCask != cask {
		checker.cache.BrewCheckedAt = now
		checker.cache.AcloudCask = cask
		checker.cache.AcloudVersion = ""
		if cask != acloudUnknownCask {
			checker.cache.AcloudVersion = checker.latestCaskVersion(ctx, cask)
		}
		changed = true
	}
	if changed && checker.path != "" {
		raw, err := json.Marshal(checker.cache)
		if err == nil {
			err = os.MkdirAll(filepath.Dir(checker.path), 0o700)
		}
		if err == nil {
			err = os.WriteFile(checker.path, raw, 0o600)
		}
		if err != nil {
			log.Print("Version check cache could not be saved; using session cache")
		}
	}
	status := UpdateStatus{AcloudVersion: checker.cache.AcloudVersion, AcloudChannel: cask.channel()}
	if checkApp && isUpdateVersionNewer(checker.cache.AppVersion, appVersion) {
		status.AppVersion = checker.cache.AppVersion
	}
	return status
}

func (checker *updateChecker) latestRelease(ctx context.Context) string {
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, latestReleaseAPI, nil)
	if err != nil {
		return ""
	}
	request.Header.Set("User-Agent", "desktop-version-check")
	request.Header.Set("Accept", "application/vnd.github+json")
	response, err := checker.client.Do(request)
	if err != nil {
		log.Print("App version check failed; waiting a day before retrying")
		return ""
	}
	defer response.Body.Close()
	var release struct {
		TagName    string `json:"tag_name"`
		Draft      bool   `json:"draft"`
		Prerelease bool   `json:"prerelease"`
	}
	if response.StatusCode != http.StatusOK {
		log.Print("App version check failed; waiting a day before retrying")
		return ""
	}
	if err := json.NewDecoder(io.LimitReader(response.Body, 1<<20)).Decode(&release); err != nil || release.Draft || release.Prerelease || !isUpdateVersionReadable(release.TagName) {
		log.Print("App release was not readable; waiting a day before retrying")
		return ""
	}
	return strings.TrimPrefix(release.TagName, "v")
}

func detectInstalledAcloudCask() acloudCask {
	binary := cli.DescribeBinary()
	if !binary.Found {
		return acloudUnknownCask
	}
	resolved, err := filepath.EvalSymlinks(binary.Path)
	if err != nil {
		return acloudUnknownCask
	}
	return caskFromResolvedPath(resolved)
}

func caskFromResolvedPath(resolvedPath string) acloudCask {
	path := filepath.ToSlash(resolvedPath)
	for _, cask := range []acloudCask{acloudStableCask, acloudBetaCask} {
		if strings.Contains(path, "/Caskroom/"+string(cask)+"/") {
			return cask
		}
	}
	return acloudUnknownCask
}

func checkHomebrewUpdate(ctx context.Context, cask acloudCask) string {
	brew, err := exec.LookPath("brew")
	if err != nil {
		for _, candidate := range []string{"/opt/homebrew/bin/brew", "/usr/local/bin/brew"} {
			if info, err := os.Stat(candidate); err == nil && !info.IsDir() && info.Mode()&0o111 != 0 {
				brew = candidate
				break
			}
		}
	}
	if brew == "" {
		return ""
	}
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	command := exec.CommandContext(ctx, brew, "outdated", "--cask", "--json=v2", cask.fullToken())
	command.Env = append(os.Environ(), "HOMEBREW_NO_AUTO_UPDATE=1", "HOMEBREW_NO_ANALYTICS=1")
	output, err := command.Output()
	if err != nil {
		log.Print("Homebrew version check failed; waiting a day before retrying")
		return ""
	}
	return parseHomebrewUpdate(output, cask)
}

func parseHomebrewUpdate(output []byte, cask acloudCask) string {
	var outdated struct {
		Casks []struct {
			Name              string   `json:"name"`
			FullToken         string   `json:"full_token"`
			InstalledVersions []string `json:"installed_versions"`
			CurrentVersion    string   `json:"current_version"`
		} `json:"casks"`
	}
	if err := json.Unmarshal(output, &outdated); err != nil {
		log.Print("Homebrew update output was not readable")
		return ""
	}
	for _, entry := range outdated.Casks {
		if entry.FullToken != cask.fullToken() && entry.Name != string(cask) {
			continue
		}
		for _, installed := range entry.InstalledVersions {
			if isUpdateVersionNewer(entry.CurrentVersion, installed) {
				return strings.TrimPrefix(entry.CurrentVersion, "v")
			}
		}
	}
	return ""
}

var updateVersionPattern = regexp.MustCompile(`^v?(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$`)

func isUpdateVersionReadable(version string) bool {
	if !updateVersionPattern.MatchString(version) {
		return false
	}
	release, metadata, hasMetadata := strings.Cut(version, "+")
	if hasMetadata {
		for _, identifier := range strings.Split(metadata, ".") {
			if identifier == "" {
				return false
			}
		}
	}
	_, prerelease, hasPrerelease := strings.Cut(release, "-")
	if hasPrerelease {
		for _, identifier := range strings.Split(prerelease, ".") {
			if identifier == "" {
				return false
			}
			if strings.Trim(identifier, "0123456789") == "" && len(identifier) > 1 && identifier[0] == '0' {
				return false
			}
		}
	}
	return true
}

func isUpdateVersionNewer(candidate, current string) bool {
	if !isUpdateVersionReadable(candidate) || !isUpdateVersionReadable(current) {
		return false
	}
	candidateNumbers, candidateOK := releaseNumbers(candidate)
	currentNumbers, currentOK := releaseNumbers(current)
	if !candidateOK || !currentOK {
		return false
	}
	for index := range candidateNumbers {
		if candidateNumbers[index] != currentNumbers[index] {
			return candidateNumbers[index] > currentNumbers[index]
		}
	}
	candidate, _, _ = strings.Cut(candidate, "+")
	current, _, _ = strings.Cut(current, "+")
	_, candidatePre, _ := strings.Cut(candidate, "-")
	_, currentPre, _ := strings.Cut(current, "-")
	if candidatePre == currentPre {
		return false
	}
	if candidatePre == "" {
		return true
	}
	if currentPre == "" {
		return false
	}
	candidateParts, currentParts := strings.Split(candidatePre, "."), strings.Split(currentPre, ".")
	for index := 0; index < len(candidateParts) && index < len(currentParts); index++ {
		left, right := candidateParts[index], currentParts[index]
		if left == right {
			continue
		}
		leftNumeric := strings.Trim(left, "0123456789") == ""
		rightNumeric := strings.Trim(right, "0123456789") == ""
		if leftNumeric && rightNumeric && len(left) != len(right) {
			return len(left) > len(right)
		}
		if leftNumeric != rightNumeric {
			return rightNumeric
		}
		return left > right
	}
	return len(candidateParts) > len(currentParts)
}
