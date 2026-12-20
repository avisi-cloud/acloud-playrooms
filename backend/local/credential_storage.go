package local

import (
	"errors"
	"os"
	"runtime"
)

type CredentialStorageKind string

const (
	CredentialStorageSystem          CredentialStorageKind = "credential-store"
	CredentialStoragePlainText       CredentialStorageKind = "plain-text"
	CredentialStoragePlainTextChoice CredentialStorageKind = "plain-text-by-choice"
	CredentialStorageSignedOut       CredentialStorageKind = "signed-out"
	CredentialStorageUnknown         CredentialStorageKind = "unknown"
)

type ContextCredentialStorage struct {
	Context string
	Storage CredentialStorageKind
}

type CredentialStorageOverview struct {
	StoreName string
	Contexts  []ContextCredentialStorage
}

// ReadCredentialStorage joins the CLI's contexts to the local config without returning credentials.
func ReadCredentialStorage(contextNames []string) (CredentialStorageOverview, error) {
	config, err := readConfigFile()
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return CredentialStorageOverview{}, errors.New("could not read credential storage from the acloud config file")
	}
	userStorage := make(map[string]CredentialStorageKind, len(config.Users))
	for _, user := range config.Users {
		userStorage[user.Name] = credentialStorageOf(user)
	}
	contextStorage := make(map[string]CredentialStorageKind, len(config.Contexts))
	for _, context := range config.Contexts {
		contextStorage[context.Name] = userStorage[context.Context.User]
	}

	overview := CredentialStorageOverview{
		StoreName: credentialStoreName(runtime.GOOS),
		Contexts:  make([]ContextCredentialStorage, 0, len(contextNames)),
	}
	for _, name := range contextNames {
		kind := contextStorage[name]
		switch {
		case errors.Is(err, os.ErrNotExist):
			kind = CredentialStorageSignedOut
		case kind == "":
			kind = CredentialStorageUnknown
		}
		overview.Contexts = append(overview.Contexts, ContextCredentialStorage{Context: name, Storage: kind})
	}
	return overview, nil
}

func credentialStorageOf(user userRef) CredentialStorageKind {
	oidc := user.User.OIDC
	pat := user.User.PersonalAccessToken
	if pat.Token != "" || oidc.Cache.AccessToken != "" || oidc.Cache.RefreshToken != "" || oidc.Config.ClientSecret != "" {
		if user.User.InsecureStorage {
			return CredentialStoragePlainTextChoice
		}
		return CredentialStoragePlainText
	}
	if pat.CredentialStorePersonalAccessToken != "" || oidc.Cache.CredentialStoreAccessToken != "" ||
		oidc.Cache.CredentialStoreRefreshToken != "" || oidc.Config.CredentialStoreClientSecret != "" {
		return CredentialStorageSystem
	}
	return CredentialStorageSignedOut
}

func credentialStoreName(goos string) string {
	switch goos {
	case "darwin":
		return "macOS keychain"
	case "linux":
		return "Secret Service"
	case "windows":
		return "Windows Credential Manager"
	default:
		return ""
	}
}
