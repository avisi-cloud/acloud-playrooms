package local

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/avisi-cloud/acloud-playrooms/backend/cli"
	"gopkg.in/yaml.v3"
)

type configFile struct {
	CurrentContext string          `yaml:"current-context"`
	Contexts       []contextRef    `yaml:"contexts"`
	Users          []userRef       `yaml:"users"`
	APIs           []apiRef        `yaml:"apis"`
	Cache          configFileCache `yaml:"cache"`
}

type configFileCache struct {
	LastPlayhouse lastPlayhouse `yaml:"last-playhouse"`
}

type lastPlayhouse struct {
	Playhouse string `yaml:"playhouse"`
}

type contextRef struct {
	Name    string `yaml:"name"`
	Context struct {
		User string `yaml:"user"`
		API  string `yaml:"api"`
	} `yaml:"context"`
}

type apiRef struct {
	Name string `yaml:"name"`
	API  struct {
		URL string `yaml:"url"`
	} `yaml:"api"`
}

type userRef struct {
	Name string `yaml:"name"`
	User struct {
		OIDC struct {
			Config struct {
				ClientSecret                string `yaml:"client-secret"`
				CredentialStoreClientSecret string `yaml:"credential-store-client-secret"`
			} `yaml:"config"`
			Cache struct {
				AccessToken  string `yaml:"access-token"`
				RefreshToken string `yaml:"refresh-token"`
				// The credential-store fields hold the name of an item, never a secret.
				CredentialStoreAccessToken  string `yaml:"credential-store-access-token"`
				CredentialStoreRefreshToken string `yaml:"credential-store-refresh-token"`
			} `yaml:"cache"`
		} `yaml:"oidc"`
		PersonalAccessToken struct {
			Token                              string `yaml:"token"`
			CredentialStorePersonalAccessToken string `yaml:"credential-store-personal-access-token"`
		} `yaml:"personal-access-token"`
		InsecureStorage bool `yaml:"insecure-storage"`
	} `yaml:"user"`
}

// isSignedIn only looks at the yaml, never the credential store: reading an
// item another app created makes macOS ask for permission, and acloud writes
// the item name only after the secret is stored. acloud reads an item name even
// with insecure-storage set, so a name counts either way.
func (user userRef) isSignedIn() bool {
	cache := user.User.OIDC.Cache
	pat := user.User.PersonalAccessToken
	hasPersonalAccessToken := pat.Token != "" || pat.CredentialStorePersonalAccessToken != ""
	hasAccessToken := cache.AccessToken != "" || cache.CredentialStoreAccessToken != ""
	hasRefreshToken := cache.RefreshToken != "" || cache.CredentialStoreRefreshToken != ""
	return hasPersonalAccessToken || (hasAccessToken && hasRefreshToken)
}

// CachedPlayhouse returns the last-used playhouse slug from acloud's config
// cache, so the GUI opens on whatever the user last worked in.
func CachedPlayhouse() string {
	config, err := readConfigFile()
	if err != nil {
		return ""
	}
	return config.Cache.LastPlayhouse.Playhouse
}

// signedInIdentity is what the config says about who is signed in, without
// the email: acloud no longer keeps the token that carries it in the yaml.
type signedInIdentity struct {
	ContextName string
	APIURL      string
	UserName    string
	// PlainAccessToken is empty once acloud moved the token to the credential store.
	PlainAccessToken string
}

func readSignedInIdentity() (signedInIdentity, error) {
	config, err := readConfigFile()
	if err != nil {
		return signedInIdentity{}, err
	}
	user, ok := config.currentUser()
	if !ok {
		return signedInIdentity{}, errors.New("no current acloud user in config")
	}
	identity := signedInIdentity{
		ContextName:      config.CurrentContext,
		UserName:         user.Name,
		PlainAccessToken: user.User.OIDC.Cache.AccessToken,
	}
	for _, context := range config.Contexts {
		if context.Name != config.CurrentContext {
			continue
		}
		for _, api := range config.APIs {
			if api.Name == context.Context.API {
				identity.APIURL = api.API.URL
			}
		}
	}
	return identity, nil
}

// CurrentUserName is the user's name in the acloud config, only good as a label:
// it is not the email acloud puts on rooms.
func CurrentUserName() string {
	identity, err := readSignedInIdentity()
	if err != nil {
		return ""
	}
	return identity.UserName
}

// CurrentUserKeepsCredentialsInPlainText reports the user's insecure-storage choice, which acloud writes at login.
func CurrentUserKeepsCredentialsInPlainText() bool {
	config, err := readConfigFile()
	if err != nil {
		return false
	}
	user, ok := config.currentUser()
	return ok && user.User.InsecureStorage
}

// IsLoggedIn reports whether the current context holds usable credentials.
func IsLoggedIn() bool {
	config, err := readConfigFile()
	if err != nil {
		return false
	}
	user, ok := config.currentUser()
	if !ok {
		return false
	}
	return user.isSignedIn()
}

// AcloudVersion returns the installed acloud version. Empty means acloud is not
// installed, not on PATH, or printed an unrecognised version string.
func AcloudVersion() string {
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	result, err := cli.Run(ctx, []string{"version"}, cli.Options{})
	if err != nil {
		return ""
	}
	return parseAcloudVersion(result.Stdout)
}

func readConfigFile() (configFile, error) {
	path, err := acloudConfigPath()
	if err != nil {
		return configFile{}, err
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return configFile{}, err
	}
	var config configFile
	if err := yaml.Unmarshal(data, &config); err != nil {
		return configFile{}, fmt.Errorf("parse acloud config: %w", err)
	}
	return config, nil
}

func acloudConfigPath() (string, error) {
	if path := os.Getenv("ACLOUDCONFIG"); path != "" {
		return path, nil
	}
	if path := os.Getenv("ACLOUD_CONFIG"); path != "" {
		return path, nil
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(home, ".acloud.yaml"), nil
}

func (config configFile) currentUser() (userRef, bool) {
	if config.CurrentContext == "" {
		return userRef{}, false
	}
	userName := ""
	for _, context := range config.Contexts {
		if context.Name == config.CurrentContext {
			userName = context.Context.User
			break
		}
	}
	if userName == "" {
		return userRef{}, false
	}
	for _, user := range config.Users {
		if user.Name == userName {
			return user, true
		}
	}
	return userRef{}, false
}

func emailFromJWT(token string) (string, error) {
	parts := strings.Split(token, ".")
	if len(parts) < 2 {
		return "", errors.New("not a JWT")
	}
	payload, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		return "", err
	}
	var claims struct {
		Email string `json:"email"`
	}
	if err := json.Unmarshal(payload, &claims); err != nil {
		return "", err
	}
	if claims.Email == "" {
		return "", errors.New("JWT is missing email claim")
	}
	return claims.Email, nil
}

func parseAcloudVersion(output string) string {
	for _, field := range strings.Fields(output) {
		trimmed := strings.Trim(field, ",")
		if strings.HasPrefix(trimmed, "v") {
			trimmed = strings.TrimPrefix(trimmed, "v")
		}
		if looksLikeVersion(trimmed) {
			return trimmed
		}
	}
	return ""
}

func looksLikeVersion(value string) bool {
	parts := strings.Split(value, ".")
	if len(parts) < 2 {
		return false
	}
	for _, part := range parts {
		if part == "" {
			return false
		}
		for _, r := range part {
			if r < '0' || r > '9' {
				return false
			}
		}
	}
	return true
}
