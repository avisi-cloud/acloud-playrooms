package local

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestIsVersionNewerThan(t *testing.T) {
	for _, test := range []struct {
		name, candidate, reference string
		expected                   bool
	}{
		{"a later patch is newer", "0.28.1", "0.28.0", true},
		{"a later minor is newer", "0.29.0", "0.28.9", true},
		{"a later major is newer", "1.0.0", "0.99.99", true},
		{"the same version is not newer", "0.28.0", "0.28.0", false},
		{"an earlier version is not newer", "0.27.9", "0.28.0", false},
		{"a tag prefix is accepted", "v0.29.0", "0.28.0", true},
		{"surrounding space is accepted", " 0.29.0 ", "0.28.0", true},
		{"a pre-release of the verified version is not newer", "0.28.0-rc1", "0.28.0", false},
		{"a beta of a later minor is newer", "0.42.0-beta.2", "0.41.0", true},
		{"a beta counts as its release", "0.42.0-beta.2", "0.42.0", false},
		{"a beta is not older than its release", "0.42.0", "0.42.0-beta.1", false},
		{"a development build says nothing", "0.29.0+dev", "0.28.0", true},
		{"an empty version says nothing", "", "0.28.0", false},
		{"an unreadable version says nothing", "dirty", "0.28.0", false},
		{"a two-part version says nothing", "0.29", "0.28.0", false},
		{"a non-numeric part says nothing", "0.x.0", "0.28.0", false},
	} {
		t.Run(test.name, func(t *testing.T) {
			if actual := isVersionNewerThan(test.candidate, test.reference); actual != test.expected {
				t.Fatalf("isVersionNewerThan(%q, %q) = %v, want %v",
					test.candidate, test.reference, actual, test.expected)
			}
		})
	}
}

// A typo in this constant would silently disable the warning for every user.
func TestVerifiedAgainstAcloudVersionIsReadable(t *testing.T) {
	if _, readable := releaseNumbers(VerifiedAgainstAcloudVersion); !readable {
		t.Fatalf("VerifiedAgainstAcloudVersion = %q, which is not a readable version",
			VerifiedAgainstAcloudVersion)
	}
}

// A typo here would silently disable the too-old notice for every user.
func TestMinimumAcloudVersionIsReadable(t *testing.T) {
	if _, readable := releaseNumbers(MinimumAcloudVersion); !readable {
		t.Fatalf("MinimumAcloudVersion = %q, which is not a readable version", MinimumAcloudVersion)
	}
}

func TestDescribeAcloudCompatibility(t *testing.T) {
	for _, test := range []struct {
		name, running   string
		older, newer    bool
		explanationNeed string
	}{
		{"an acloud from before playhouse update is too old", "0.37.0", true, false, "needs acloud " + MinimumAcloudVersion},
		{"an acloud from before NodePort SSH is too old", "0.38.0", true, false, "needs acloud " + MinimumAcloudVersion},
		{"an acloud from before the default connection path is too old", "0.39.2", true, false, "needs acloud " + MinimumAcloudVersion},
		{"acloud 0.40 is supported without a warning", "0.40.0", false, false, ""},
		{"acloud 0.41 is supported without a warning", "0.41.0", false, false, ""},
		{"a beta of the verified release is not newer", "0.42.0-beta.2", false, false, ""},
		{"the next acloud release still warns softly", "0.43.0", false, true, "checked against acloud " + VerifiedAgainstAcloudVersion},
		{"a newer acloud than verified warns softly", "99.0.0", false, true, "checked against acloud " + VerifiedAgainstAcloudVersion},
		{"an unreadable version stays quiet", "dirty", false, false, ""},
		{"no version stays quiet", "", false, false, ""},
	} {
		t.Run(test.name, func(t *testing.T) {
			compatibility := describeAcloudCompatibility(test.running)
			if compatibility.RunningVersionIsOlderThanMinimum != test.older {
				t.Errorf("older than minimum = %v, want %v", compatibility.RunningVersionIsOlderThanMinimum, test.older)
			}
			if compatibility.RunningVersionIsNewerThanVerified != test.newer {
				t.Errorf("newer than verified = %v, want %v", compatibility.RunningVersionIsNewerThanVerified, test.newer)
			}
			if !strings.Contains(compatibility.Explanation, test.explanationNeed) {
				t.Errorf("explanation = %q, want it to contain %q", compatibility.Explanation, test.explanationNeed)
			}
			if test.explanationNeed == "" && compatibility.Explanation != "" {
				t.Errorf("explanation = %q, want none", compatibility.Explanation)
			}
		})
	}
}

// The minimum supported release must also have been verified.
func TestTheMinimumVersionIsSupportedWithoutAWarning(t *testing.T) {
	compatibility := describeAcloudCompatibility(MinimumAcloudVersion)
	if compatibility.RunningVersionIsOlderThanMinimum || compatibility.RunningVersionIsNewerThanVerified || compatibility.Explanation != "" {
		t.Fatalf("the minimum supported acloud release warned: %+v", compatibility)
	}
}

// An unstamped build is the normal case in development and must not warn.
func TestCompatibilityStaysQuietForAnUnstampedBuild(t *testing.T) {
	compatibility := DescribeAcloudCompatibility()
	if compatibility.RunningVersion != "" {
		t.Skipf("this build reports acloud %q, so there is nothing to assert",
			compatibility.RunningVersion)
	}
	if compatibility.RunningVersionIsNewerThanVerified || compatibility.RunningVersionIsOlderThanMinimum || compatibility.Explanation != "" {
		t.Fatalf("an unstamped build warned: %+v", compatibility)
	}
}

func TestAcloudFeatureTable(t *testing.T) {
	for _, test := range []struct {
		name, running string
		available     bool
		hint          string
	}{
		{"0.41 has neither feature", "0.41.3", false, "Needs acloud 0.42 or later"},
		{"the first 0.42 beta counts as 0.42", "0.42.0-beta.1", true, ""},
		{"the second 0.42 beta counts as 0.42", "v0.42.0-beta.2", true, ""},
		{"0.42 has both features", "0.42.0", true, ""},
		{"a later acloud has both features", "0.43.1", true, ""},
		{"an unreadable version leaves the screens on", "dirty", true, ""},
		{"no version leaves the screens on", "", true, ""},
	} {
		t.Run(test.name, func(t *testing.T) {
			features := describeAcloudCompatibility(test.running).Features
			for name, support := range map[string]AcloudFeatureSupport{
				"HTTPProxy": features.HTTPProxy, "CredentialStore": features.CredentialStore,
			} {
				if support.Available != test.available {
					t.Errorf("%s available = %v, want %v", name, support.Available, test.available)
				}
				if support.Hint != test.hint {
					t.Errorf("%s hint = %q, want %q", name, support.Hint, test.hint)
				}
				if support.FirstVersion != "0.42.0" {
					t.Errorf("%s first version = %q, want 0.42.0", name, support.FirstVersion)
				}
			}
		})
	}
}

func TestIdleStopFeatureNeedsTheThirdBeta(t *testing.T) {
	needs := "Needs acloud 0.42.0-beta.3 or later"
	for _, test := range []struct {
		name, running string
		available     bool
	}{
		{"0.41 does not have it", "0.41.3", false},
		{"the first 0.42 beta does not have it", "0.42.0-beta.1", false},
		{"the second 0.42 beta does not have it", "v0.42.0-beta.2", false},
		{"the third 0.42 beta has it", "0.42.0-beta.3", true},
		{"a tagged third beta has it", "v0.42.0-beta.3", true},
		{"beta 10 is later than beta 3", "0.42.0-beta.10", true},
		{"a development build of beta 2 does not have it", "0.42.0-beta.2+dev", false},
		{"0.42 itself has it", "0.42.0", true},
		{"a later patch of 0.42 has it", "0.42.1", true},
		{"a beta of a later release has it", "0.43.0-beta.1", true},
		{"a later acloud has it", "0.43.1", true},
		{"an unreadable version leaves the screens on", "dirty", true},
		{"no version leaves the screens on", "", true},
	} {
		t.Run(test.name, func(t *testing.T) {
			support := describeAcloudCompatibility(test.running).Features.IdleStop
			if support.Available != test.available {
				t.Errorf("available = %v, want %v", support.Available, test.available)
			}
			wantHint := ""
			if !test.available {
				wantHint = needs
			}
			if support.Hint != wantHint {
				t.Errorf("hint = %q, want %q", support.Hint, wantHint)
			}
			if support.FirstVersion != FirstAcloudWithIdleStop {
				t.Errorf("first version = %q, want %q", support.FirstVersion, FirstAcloudWithIdleStop)
			}
		})
	}
}

// Naming a beta for one feature must not change when the older features count as present.
func TestEarlierFeaturesStillCountABetaAsItsRelease(t *testing.T) {
	features := describeAcloudCompatibility("0.42.0-beta.1").Features
	if !features.HTTPProxy.Available || !features.CredentialStore.Available {
		t.Errorf("features on 0.42.0-beta.1 = %+v, want both available", features)
	}
	if features.IdleStop.Available {
		t.Error("idle stop must not be available on 0.42.0-beta.1")
	}
}

func TestIsVersionAtLeast(t *testing.T) {
	for _, test := range []struct {
		name, running, first string
		expected             bool
	}{
		{"a beta counts as its release when the first version names none", "0.42.0-beta.1", "0.42.0", true},
		{"an earlier beta is too old for a named beta", "0.42.0-beta.2", "0.42.0-beta.3", false},
		{"the named beta is enough", "0.42.0-beta.3", "0.42.0-beta.3", true},
		{"the release is later than its betas", "0.42.0", "0.42.0-beta.3", true},
		{"an unknown suffix counts as the release", "0.42.0-rc1", "0.42.0-beta.3", true},
		{"an earlier minor is too old", "0.41.9", "0.42.0-beta.3", false},
	} {
		t.Run(test.name, func(t *testing.T) {
			if actual := isVersionAtLeast(test.running, test.first); actual != test.expected {
				t.Fatalf("isVersionAtLeast(%q, %q) = %v, want %v", test.running, test.first, actual, test.expected)
			}
		})
	}
}

func TestFeatureVersionsAreReadable(t *testing.T) {
	for _, version := range []string{FirstAcloudWithCredentialStore, FirstAcloudWithHTTPProxy, FirstAcloudWithIdleStop} {
		if _, readable := releaseNumbers(version); !readable {
			t.Fatalf("feature version %q is not readable", version)
		}
	}
}

func TestShortVersionDropsOnlyAZeroPatch(t *testing.T) {
	for version, expected := range map[string]string{"0.42.0": "0.42", "0.42.1": "0.42.1", "dirty": "dirty"} {
		if actual := shortVersion(version); actual != expected {
			t.Errorf("shortVersion(%q) = %q, want %q", version, actual, expected)
		}
	}
}

func TestCredentialStoreWarning(t *testing.T) {
	for _, test := range []struct {
		name, running  string
		configHasItems bool
		warns          bool
	}{
		{"an older acloud with store items warns", "0.41.0", true, true},
		{"a 0.40 acloud with store items warns", "0.40.0", true, true},
		{"an older acloud without store items stays quiet", "0.41.0", false, false},
		{"a 0.42 beta with store items stays quiet", "0.42.0-beta.1", true, false},
		{"0.42 with store items stays quiet", "0.42.0", true, false},
		{"an unreadable version stays quiet", "dirty", true, false},
	} {
		t.Run(test.name, func(t *testing.T) {
			compatibility := withCredentialStoreWarning(describeAcloudCompatibility(test.running), test.running, test.configHasItems)
			if compatibility.ConfigHasCredentialStoreItemsForNewerAcloud != test.warns {
				t.Fatalf("warns = %v, want %v", compatibility.ConfigHasCredentialStoreItemsForNewerAcloud, test.warns)
			}
			mentionsStore := strings.Contains(compatibility.Explanation, "credential store")
			if mentionsStore != test.warns {
				t.Fatalf("explanation = %q, mentions credential store = %v, want %v", compatibility.Explanation, mentionsStore, test.warns)
			}
			if test.warns && !strings.Contains(compatibility.Explanation, "brew upgrade --cask acloud") {
				t.Fatalf("explanation %q has no upgrade command", compatibility.Explanation)
			}
		})
	}
}

func TestCredentialStoreWarningAfterTheTooOldExplanationNamesTheUpgradeOnce(t *testing.T) {
	compatibility := withCredentialStoreWarning(describeAcloudCompatibility("0.39.0"), "0.39.0", true)
	if count := strings.Count(compatibility.Explanation, "brew upgrade"); count != 1 {
		t.Fatalf("explanation %q names the upgrade %d times, want once", compatibility.Explanation, count)
	}
	if !strings.Contains(compatibility.Explanation, "needs acloud "+MinimumAcloudVersion) ||
		!strings.Contains(compatibility.Explanation, "credential store") {
		t.Fatalf("explanation %q lost one of the two warnings", compatibility.Explanation)
	}
}

func TestAcloudConfigNamesCredentialStoreItems(t *testing.T) {
	directory := t.TempDir()
	for name, test := range map[string]struct {
		content  string
		expected bool
	}{
		"items": {"users:\n- user:\n    credential-store-access-token: me@api/access-token\n", true},
		"plain": {"users:\n- user:\n    token: pat\n", false},
		"empty": {"", false},
	} {
		path := filepath.Join(directory, name+".yaml")
		if err := os.WriteFile(path, []byte(test.content), 0o600); err != nil {
			t.Fatal(err)
		}
		t.Setenv("ACLOUDCONFIG", path)
		if actual := acloudConfigNamesCredentialStoreItems(); actual != test.expected {
			t.Errorf("%s: names items = %v, want %v", name, actual, test.expected)
		}
	}
	t.Setenv("ACLOUDCONFIG", filepath.Join(directory, "missing.yaml"))
	if acloudConfigNamesCredentialStoreItems() {
		t.Error("a missing config must not warn")
	}
}
