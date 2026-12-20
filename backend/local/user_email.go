package local

import (
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"sync"
	"time"
)

// ErrUserEmailUnknown means no source could tell who is signed in. Callers must
// not substitute the acloud user name: it never equals the owner acloud puts on rooms.
var ErrUserEmailUnknown = errors.New("the signed-in user's email is not known")

// ErrAcloudReportsNoEmail means this acloud has no command or field with the email yet.
var ErrAcloudReportsNoEmail = errors.New("this acloud does not report the signed-in user's email")

// UserEmailSources are the ways to learn the email that do not come from the config file.
type UserEmailSources struct {
	// AskAcloud reads the email from acloud's own JSON. ErrAcloudReportsNoEmail
	// moves on to the next step, so an older acloud keeps working.
	AskAcloud func() (string, error)
	// ReadOwnRoomOwners lists the owners of `acloud playroom list --mine`. Nil skips
	// that step, for callers that must not run a command.
	ReadOwnRoomOwners func() ([]string, error)
	// RememberedEmailsPath is the file of remembered emails, empty for the GUI's own state folder.
	RememberedEmailsPath string
}

// DefaultUserEmailSources wires acloud's own report and the given room lister.
func DefaultUserEmailSources(readOwnRoomOwners func() ([]string, error)) UserEmailSources {
	return UserEmailSources{AskAcloud: emailReportedByAcloud, ReadOwnRoomOwners: readOwnRoomOwners}
}

// emailReportedByAcloud is the seam for #343: acloud has no email output yet.
func emailReportedByAcloud() (string, error) {
	return "", ErrAcloudReportsNoEmail
}

// ResolveUserEmail tries, in order: acloud's own report, the plain access token
// in the config, the email remembered from an earlier run, and the owner of the user's rooms.
func ResolveUserEmail(sources UserEmailSources) (string, error) {
	identity, err := readSignedInIdentity()
	if err != nil {
		return "", err
	}
	store := rememberedEmailStore{path: sources.RememberedEmailsPath}

	if sources.AskAcloud != nil {
		email, err := sources.AskAcloud()
		if err == nil && email != "" {
			store.remember(identity, email)
			return email, nil
		}
		if err != nil && !errors.Is(err, ErrAcloudReportsNoEmail) {
			log.Printf("Could not read the email from acloud: %v", err)
		}
	}
	if email, err := emailFromJWT(identity.PlainAccessToken); err == nil {
		store.remember(identity, email)
		return email, nil
	}
	if email := store.recall(identity); email != "" {
		return email, nil
	}
	if sources.ReadOwnRoomOwners != nil {
		if owners, err := sources.ReadOwnRoomOwners(); err == nil {
			for _, owner := range owners {
				if owner != "" {
					store.remember(identity, owner)
					return owner, nil
				}
			}
		}
	}
	return "", ErrUserEmailUnknown
}

// ForgetRememberedUserEmail drops the email of the current context, after a
// sign-out: whoever signs in next may be somebody else.
func ForgetRememberedUserEmail(sources UserEmailSources) error {
	identity, err := readSignedInIdentity()
	if err != nil {
		return err
	}
	return rememberedEmailStore{path: sources.RememberedEmailsPath}.forgetContext(identity.ContextName)
}

// ForgetRememberedUserEmailIfSignedOut also covers a sign-out in the terminal:
// whoever signs in next on this context may be somebody else.
func ForgetRememberedUserEmailIfSignedOut(sources UserEmailSources) {
	if IsLoggedIn() {
		return
	}
	if _, err := readSignedInIdentity(); err != nil {
		return
	}
	if err := ForgetRememberedUserEmail(sources); err != nil {
		log.Printf("Could not forget the remembered email: %v", err)
	}
}

// ThrottleRoomOwnerLookups runs the lookup at most once per interval: it starts
// an acloud command, and the schedule asks for the email once per room.
func ThrottleRoomOwnerLookups(read func() ([]string, error), interval time.Duration) func() ([]string, error) {
	var lock sync.Mutex
	var lastRun time.Time
	var lastOwners []string
	var lastErr error
	return func() ([]string, error) {
		lock.Lock()
		defer lock.Unlock()
		if !lastRun.IsZero() && time.Since(lastRun) < interval {
			return lastOwners, lastErr
		}
		lastOwners, lastErr = read()
		lastRun = time.Now()
		return lastOwners, lastErr
	}
}

type rememberedEmail struct {
	Context string
	API     string
	User    string
	Email   string
}

type rememberedEmailStore struct {
	path string
}

var rememberedEmailsLock sync.Mutex

func (store rememberedEmailStore) filePath() (string, error) {
	if store.path != "" {
		return store.path, nil
	}
	dir, err := os.UserConfigDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(dir, "acloud", "gui-user-email.json"), nil
}

func (store rememberedEmailStore) read() ([]rememberedEmail, error) {
	path, err := store.filePath()
	if err != nil {
		return nil, err
	}
	data, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var entries []rememberedEmail
	if err := json.Unmarshal(data, &entries); err != nil {
		return nil, fmt.Errorf("parse remembered emails: %w", err)
	}
	return entries, nil
}

func (store rememberedEmailStore) write(entries []rememberedEmail) error {
	path, err := store.filePath()
	if err != nil {
		return err
	}
	data, err := json.Marshal(entries)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return err
	}
	temporary, err := os.CreateTemp(filepath.Dir(path), "gui-user-email-*")
	if err != nil {
		return err
	}
	defer os.Remove(temporary.Name())
	if _, err := temporary.Write(data); err != nil {
		_ = temporary.Close()
		return err
	}
	if err := temporary.Close(); err != nil {
		return err
	}
	return os.Rename(temporary.Name(), path)
}

func (identity signedInIdentity) matches(entry rememberedEmail) bool {
	return entry.Context == identity.ContextName && entry.API == identity.APIURL && entry.User == identity.UserName
}

// remember keeps one email per context, so a changed API or user replaces the old one.
func (store rememberedEmailStore) remember(identity signedInIdentity, email string) {
	rememberedEmailsLock.Lock()
	defer rememberedEmailsLock.Unlock()
	entries, err := store.read()
	if err != nil {
		log.Printf("Could not read the remembered email: %v", err)
		entries = nil
	}
	next := []rememberedEmail{{Context: identity.ContextName, API: identity.APIURL, User: identity.UserName, Email: email}}
	for _, entry := range entries {
		if entry.Context == identity.ContextName {
			if identity.matches(entry) && entry.Email == email {
				return
			}
			continue
		}
		next = append(next, entry)
	}
	if err := store.write(next); err != nil {
		log.Printf("Could not remember the signed-in email: %v", err)
	}
}

// recall forgets an entry whose API or user no longer matches the context.
func (store rememberedEmailStore) recall(identity signedInIdentity) string {
	rememberedEmailsLock.Lock()
	defer rememberedEmailsLock.Unlock()
	entries, err := store.read()
	if err != nil {
		log.Printf("Could not read the remembered email: %v", err)
		return ""
	}
	kept := make([]rememberedEmail, 0, len(entries))
	found := ""
	for _, entry := range entries {
		switch {
		case identity.matches(entry):
			found = entry.Email
			kept = append(kept, entry)
		case entry.Context != identity.ContextName:
			kept = append(kept, entry)
		}
	}
	if len(kept) != len(entries) {
		if err := store.write(kept); err != nil {
			log.Printf("Could not forget a stale remembered email: %v", err)
		}
	}
	return found
}

func (store rememberedEmailStore) forgetContext(contextName string) error {
	rememberedEmailsLock.Lock()
	defer rememberedEmailsLock.Unlock()
	entries, err := store.read()
	if err != nil {
		return err
	}
	kept := make([]rememberedEmail, 0, len(entries))
	for _, entry := range entries {
		if entry.Context != contextName {
			kept = append(kept, entry)
		}
	}
	if len(kept) == len(entries) {
		return nil
	}
	return store.write(kept)
}
