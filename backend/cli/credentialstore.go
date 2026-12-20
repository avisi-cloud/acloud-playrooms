package cli

import (
	"regexp"
	"strings"
)

// CredentialStoreProblemKind names what acloud could not do with its credential store.
type CredentialStoreProblemKind string

const (
	// CredentialStoreCannotStore: saving a token failed, so there is no store or it is locked.
	CredentialStoreCannotStore CredentialStoreProblemKind = "cannot-store"
	// CredentialStoreCannotRead: reading a stored token failed, so the store is locked or unreachable.
	CredentialStoreCannotRead CredentialStoreProblemKind = "cannot-read"
	// CredentialStoreItemMissing: the config file names an item the store does not hold.
	CredentialStoreItemMissing CredentialStoreProblemKind = "item-missing"
	// CredentialStoreNotSupported: the config file points to a store this system does not have.
	CredentialStoreNotSupported      CredentialStoreProblemKind = "not-supported"
	CredentialStoreConfigNotWritable CredentialStoreProblemKind = "config-not-writable"
)

// CredentialStoreProblem is a command failure caused by the credential store, with the command acloud suggested.
type CredentialStoreProblem struct {
	Kind CredentialStoreProblemKind
	// SuggestedCommand is acloud's own text, empty when it did not name one.
	SuggestedCommand string
}

// Anchored on acloud's messages in pkg/contextmanager/credentialstore.go.
var (
	cannotStoreMessage  = regexp.MustCompile(`store the [^"\n]+ of context "(?:[^"\\]|\\.)*": `)
	cannotReadMessage   = regexp.MustCompile(`read the [^"\n]+ of context "(?:[^"\\]|\\.)*": `)
	itemMissingMessage  = regexp.MustCompile(`is missing from the [^;\n]+; store it again with: (.+?): read ".*: not found in the credential store`)
	notSupportedMessage = "can't use a credential store on this operating system"
	configStorageHint   = "To keep them in plain text, set insecure-storage: true on user "
	insecureStorageHint = regexp.MustCompile(`log in with: (.+--insecure-storage)`)
	insecureStorageFlag = "--insecure-storage"
)

// ClassifyCredentialStoreProblem reads what a failed command printed, and reports false for any other failure.
func ClassifyCredentialStoreProblem(stderr string) (CredentialStoreProblem, bool) {
	suggestion := func(pattern *regexp.Regexp) string {
		if match := pattern.FindStringSubmatch(stderr); match != nil {
			return strings.TrimSpace(match[1])
		}
		return ""
	}
	mentionsInsecureStorage := strings.Contains(stderr, insecureStorageFlag)
	switch {
	case itemMissingMessage.MatchString(stderr):
		return CredentialStoreProblem{Kind: CredentialStoreItemMissing, SuggestedCommand: suggestion(itemMissingMessage)}, true
	case strings.Contains(stderr, notSupportedMessage):
		return CredentialStoreProblem{Kind: CredentialStoreNotSupported}, true
	case strings.Contains(stderr, configStorageHint):
		return CredentialStoreProblem{Kind: CredentialStoreConfigNotWritable}, true
	case cannotStoreMessage.MatchString(stderr) && mentionsInsecureStorage:
		return CredentialStoreProblem{Kind: CredentialStoreCannotStore, SuggestedCommand: suggestion(insecureStorageHint)}, true
	case cannotReadMessage.MatchString(stderr) && mentionsInsecureStorage:
		return CredentialStoreProblem{Kind: CredentialStoreCannotRead, SuggestedCommand: suggestion(insecureStorageHint)}, true
	}
	return CredentialStoreProblem{}, false
}
