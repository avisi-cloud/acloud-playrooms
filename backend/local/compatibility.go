package local

import (
	"fmt"
	"os"
	"strconv"
	"strings"
)

// VerifiedAgainstAcloudVersion records the CLI contract last checked against the screens.
const VerifiedAgainstAcloudVersion = "0.42.0"

// MinimumAcloudVersion is the oldest acloud that has every command these
// screens run: 0.40.0 added --default-via (an older `playhouse update` also
// drops it), 0.39.0 the IP allowlist, NodePort SSH and --via, and 0.38.0
// `playhouse update`, while create stopped updating an existing playhouse.
const MinimumAcloudVersion = "0.40.0"

// FirstAcloudWithCredentialStore is the first release that keeps credentials in
// the system credential store (0.42.0-beta.1).
const FirstAcloudWithCredentialStore = "0.42.0"

// FirstAcloudWithHTTPProxy is the first release that can put an HTTP proxy in
// front of a playroom (0.42.0-beta.2); its betas count as the release itself.
const FirstAcloudWithHTTPProxy = "0.42.0"

// FirstAcloudWithIdleStop is the first release that stops an idle persistent
// playroom (0.42.0-beta.3). Unlike the two above it names its beta, because
// beta.2 does not have it.
const FirstAcloudWithIdleStop = "0.42.0-beta.3"

// credentialStoreConfigMarker starts the key acloud writes in place of a secret.
const credentialStoreConfigMarker = "credential-store-"

// AcloudFeatureSupport says whether the running acloud has one newer feature.
type AcloudFeatureSupport struct {
	Available bool
	// FirstVersion is the first acloud release that has the feature.
	FirstVersion string
	// Hint is a ready-to-show sentence for the place the feature would be, empty
	// when it is available.
	Hint string
}

// AcloudFeatures is the one place the frontend asks what the running acloud can do.
type AcloudFeatures struct {
	HTTPProxy       AcloudFeatureSupport
	CredentialStore AcloudFeatureSupport
	IdleStop        AcloudFeatureSupport
}

// AcloudCompatibility says whether the acloud the GUI is running inside is
// older than it needs, or newer than the one the GUI was verified against.
type AcloudCompatibility struct {
	// RunningVersion is the acloud build this GUI is part of, empty in a
	// development build.
	RunningVersion string
	// VerifiedVersion is VerifiedAgainstAcloudVersion, so the frontend keeps no
	// copy of its own.
	VerifiedVersion string
	// MinimumVersion is MinimumAcloudVersion, for the same reason.
	MinimumVersion                    string
	RunningVersionIsNewerThanVerified bool
	// RunningVersionIsOlderThanMinimum means some commands will fail; its
	// explanation wins over the newer-than-verified one.
	RunningVersionIsOlderThanMinimum bool
	// ConfigHasCredentialStoreItemsForNewerAcloud means the acloud config names
	// items in the credential store, which an acloud older than 0.42 removes
	// when it saves the file.
	ConfigHasCredentialStoreItemsForNewerAcloud bool
	Features                                    AcloudFeatures
	// Explanation is a ready-to-show sentence, empty when there is nothing to say.
	Explanation string
}

// DescribeAcloudCompatibility compares the running acloud against the versions
// this GUI needs and was verified against, staying quiet when it is in between.
func DescribeAcloudCompatibility() AcloudCompatibility {
	running := AcloudVersion()
	return withCredentialStoreWarning(describeAcloudCompatibility(running), running, acloudConfigNamesCredentialStoreItems())
}

func describeAcloudCompatibility(running string) AcloudCompatibility {
	compatibility := AcloudCompatibility{
		RunningVersion:                    running,
		VerifiedVersion:                   VerifiedAgainstAcloudVersion,
		MinimumVersion:                    MinimumAcloudVersion,
		RunningVersionIsNewerThanVerified: isVersionNewerThan(running, VerifiedAgainstAcloudVersion),
		RunningVersionIsOlderThanMinimum:  isVersionNewerThan(MinimumAcloudVersion, running),
		Features: AcloudFeatures{
			HTTPProxy:       describeFeature(running, FirstAcloudWithHTTPProxy),
			CredentialStore: describeFeature(running, FirstAcloudWithCredentialStore),
			IdleStop:        describeFeature(running, FirstAcloudWithIdleStop),
		},
	}
	switch {
	case compatibility.RunningVersionIsOlderThanMinimum:
		compatibility.Explanation = fmt.Sprintf(
			"This interface needs acloud %s or later, and you are running %s. "+
				"Some screens run commands your acloud does not have yet. "+
				"Upgrade it with: brew upgrade --cask acloud",
			MinimumAcloudVersion, running)
	case compatibility.RunningVersionIsNewerThanVerified:
		compatibility.Explanation = fmt.Sprintf(
			"This interface was checked against acloud %s, and you are running %s. "+
				"Anything added to the CLI since then may be missing from these screens. "+
				"Commands themselves are unaffected — they run the real acloud.",
			VerifiedAgainstAcloudVersion, running)
	}
	return compatibility
}

// withCredentialStoreWarning adds the mixed-format warning to what is already said.
func withCredentialStoreWarning(compatibility AcloudCompatibility, running string, configNamesItems bool) AcloudCompatibility {
	compatibility.ConfigHasCredentialStoreItemsForNewerAcloud = configNamesItems &&
		!compatibility.Features.CredentialStore.Available
	if !compatibility.ConfigHasCredentialStoreItemsForNewerAcloud {
		return compatibility
	}
	warning := fmt.Sprintf(
		"Your acloud config keeps credentials in the system credential store, and acloud %s does not know it: "+
			"it removes those items from the config when it saves, and you would have to sign in again.",
		running)
	// The too-old explanation already ends with the upgrade command.
	if !compatibility.RunningVersionIsOlderThanMinimum {
		warning += " Upgrade it with: brew upgrade --cask acloud"
	}
	compatibility.Explanation = strings.TrimSpace(compatibility.Explanation + " " + warning)
	return compatibility
}

// describeFeature treats an unreadable running version as supporting the feature:
// the command then fails with acloud's own message instead of the screen vanishing.
func describeFeature(running, firstVersion string) AcloudFeatureSupport {
	support := AcloudFeatureSupport{FirstVersion: firstVersion}
	if _, readable := releaseNumbers(running); !readable || isVersionAtLeast(running, firstVersion) {
		support.Available = true
		return support
	}
	support.Hint = "Needs acloud " + shortVersion(firstVersion) + " or later"
	return support
}

// shortVersion drops a zero patch, so "0.42.0" reads as "0.42". A beta keeps
// its name, because "0.42" would be wrong for a feature that needs beta.3.
func shortVersion(version string) string {
	numbers, readable := releaseNumbers(version)
	if !readable || numbers[2] != 0 || betaNumber(version) != noBeta {
		return version
	}
	return fmt.Sprintf("%d.%d", numbers[0], numbers[1])
}

// acloudConfigNamesCredentialStoreItems is false when the config cannot be read:
// no config means no items an older acloud could remove.
func acloudConfigNamesCredentialStoreItems() bool {
	path, err := acloudConfigPath()
	if err != nil {
		return false
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return false
	}
	return strings.Contains(string(data), credentialStoreConfigMarker)
}

// isVersionNewerThan reports whether candidate is a strictly later release than
// reference. An unreadable version counts as not newer, so it never warns.
func isVersionNewerThan(candidate, reference string) bool {
	candidateNumbers, candidateReadable := releaseNumbers(candidate)
	referenceNumbers, referenceReadable := releaseNumbers(reference)
	if !candidateReadable || !referenceReadable {
		return false
	}
	for position := range candidateNumbers {
		if candidateNumbers[position] != referenceNumbers[position] {
			return candidateNumbers[position] > referenceNumbers[position]
		}
	}
	return false
}

// isVersionAtLeast is the feature gate's comparison. It reads releases the way
// isVersionNewerThan does, where a beta counts as its release, with one
// addition: when firstVersion itself names a beta, an earlier beta of the same
// release is too old and the release itself is not. An unreadable version
// counts as new enough, so a feature never vanishes on a guess.
func isVersionAtLeast(running, firstVersion string) bool {
	if isVersionNewerThan(firstVersion, running) {
		return false
	}
	runningNumbers, runningReadable := releaseNumbers(running)
	firstNumbers, firstReadable := releaseNumbers(firstVersion)
	if !runningReadable || !firstReadable || runningNumbers != firstNumbers {
		return true
	}
	firstBeta, runningBeta := betaNumber(firstVersion), betaNumber(running)
	return firstBeta == noBeta || runningBeta == noBeta || runningBeta >= firstBeta
}

// noBeta is betaNumber's answer for a version that is not a numbered beta.
const noBeta = -1

// betaNumber returns N of "1.2.3-beta.N", and noBeta for a release or any other suffix.
func betaNumber(version string) int {
	cleaned := strings.TrimPrefix(strings.TrimSpace(version), "v")
	cleaned, _, _ = strings.Cut(cleaned, "+")
	_, suffix, found := strings.Cut(cleaned, "-")
	number, isBeta := strings.CutPrefix(suffix, "beta.")
	if !found || !isBeta {
		return noBeta
	}
	parsed, err := strconv.Atoi(number)
	if err != nil || parsed < 0 {
		return noBeta
	}
	return parsed
}

// releaseNumbers splits "1.2.3" into its three numbers, reporting whether it
// could be read. A leading "v" is accepted; "-rc1" and "+dev" are dropped.
func releaseNumbers(version string) ([3]int, bool) {
	var numbers [3]int
	cleaned := strings.TrimPrefix(strings.TrimSpace(version), "v")
	if cleaned == "" {
		return numbers, false
	}
	cleaned, _, _ = strings.Cut(cleaned, "-")
	cleaned, _, _ = strings.Cut(cleaned, "+")

	parts := strings.Split(cleaned, ".")
	if len(parts) != len(numbers) {
		return numbers, false
	}
	for position, part := range parts {
		number, err := strconv.Atoi(part)
		if err != nil || number < 0 {
			return numbers, false
		}
		numbers[position] = number
	}
	return numbers, true
}
