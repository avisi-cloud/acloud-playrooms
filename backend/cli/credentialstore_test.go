package cli

import (
	"encoding/json"
	"testing"
)

// The messages are the ones acloud's pkg/contextmanager/credentialstore.go prints.
const secretServiceStoreFailure = `store "acloud-user.api.example.com" (account "user@api.example.com/access-token") in the Secret Service keyring (GNOME Keyring or KWallet): The name org.freedesktop.secrets was not provided by any .service files`

func TestClassifyCredentialStoreProblem(t *testing.T) {
	tests := []struct {
		name        string
		stderr      string
		wantKind    CredentialStoreProblemKind
		wantCommand string
	}{
		{
			name: "no store while logging in with OpenID Connect",
			stderr: "Error: store the access token of context \"development\": " + secretServiceStoreFailure + "\n" +
				"To store it in plain text in the config file instead, log in with: acloud --context development auth login --insecure-storage\n",
			wantKind:    CredentialStoreCannotStore,
			wantCommand: "acloud --context development auth login --insecure-storage",
		},
		{
			name: "no store while logging in with a personal access token",
			stderr: "Error: store the personal access token of context \"development\": " + secretServiceStoreFailure + "\n" +
				"To store it in plain text in the config file instead, log in with: acloud --context development auth login --personal-access-token <token> --insecure-storage\n",
			wantKind:    CredentialStoreCannotStore,
			wantCommand: "acloud --context development auth login --personal-access-token <token> --insecure-storage",
		},
		{
			name: "no store for the client-secret of a context that must be created again",
			stderr: "Error: store the client-secret of context \"ci\": " + secretServiceStoreFailure + "\n" +
				"To store it in plain text in the config file instead, log in with: acloud auth login --create-context --context-name ci --api-url https://api.example.com --client-id acloud-cli --issuer-url https://id.example.com --organisation avisi --client-secret <secret> --insecure-storage\n",
			wantKind:    CredentialStoreCannotStore,
			wantCommand: "acloud auth login --create-context --context-name ci --api-url https://api.example.com --client-id acloud-cli --issuer-url https://id.example.com --organisation avisi --client-secret <secret> --insecure-storage",
		},
		{
			name: "no store, and acloud names no command",
			stderr: "Error: store the client-secret of context \"ci\": " + secretServiceStoreFailure + "\n" +
				"To store it in plain text in the config file instead, run the same acloud auth login command again with --insecure-storage.\n",
			wantKind: CredentialStoreCannotStore,
		},
		{
			name: "locked store while reading a token",
			stderr: "Error: read the access token of context \"development\": read \"acloud-user.api.example.com\" (account \"user@api.example.com/access-token\") from the macOS keychain: " +
				"the macOS keychain is locked and macOS can't ask for its password here (for example over SSH); unlock it first with `security unlock-keychain`\n" +
				"To store it in plain text in the config file instead, log in with: acloud --context development auth login --insecure-storage\n",
			wantKind:    CredentialStoreCannotRead,
			wantCommand: "acloud --context development auth login --insecure-storage",
		},
		{
			name: "item missing from the store",
			stderr: "Error: the access token of context \"development\" is missing from the Secret Service keyring (GNOME Keyring or KWallet); store it again with: acloud --context development auth login: " +
				"read \"acloud-user.api.example.com\" (account \"user@api.example.com/access-token\") from the Secret Service keyring (GNOME Keyring or KWallet): not found in the credential store\n",
			wantKind:    CredentialStoreItemMissing,
			wantCommand: "acloud --context development auth login",
		},
		{
			name: "plaintext credentials with a read-only config",
			stderr: "Error: context \"development\" has credentials in plain text in the config file, but acloud can't write the config file to move them to the macOS keychain: permission denied\n" +
				"To keep them in plain text, set insecure-storage: true on user \"development\" in the config file",
			wantKind: CredentialStoreConfigNotWritable,
		},
		{
			name:     "config file made on a system with a credential store",
			stderr:   "Error: the access token of context \"development\" is in a credential store as \"user@api.example.com/access-token\", but acloud can't use a credential store on this operating system\n",
			wantKind: CredentialStoreNotSupported,
		},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			problem, found := ClassifyCredentialStoreProblem(test.stderr)
			if !found || problem.Kind != test.wantKind || problem.SuggestedCommand != test.wantCommand {
				t.Fatalf("got %+v (found %v), want kind %q and command %q", problem, found, test.wantKind, test.wantCommand)
			}
		})
	}
}

func TestOtherFailuresAreNotCredentialStoreProblems(t *testing.T) {
	for _, stderr := range []string{
		"",
		"Error: playroom \"demo\" not found\n",
		"Error: ensure local kubeconfig: session not active\n",
		"Error: the server has asked for the client to provide credentials\n",
		// A plain mention of the flag is no failure of the store.
		"Error: unknown flag: --insecure-storage\n",
		"Error: store the access token of context \"x\": something else\n",
	} {
		if problem, found := ClassifyCredentialStoreProblem(stderr); found {
			t.Errorf("%q classified as %+v", stderr, problem)
		}
	}
}

func TestExitErrorCarriesTheCredentialStoreProblemToTheFrontend(t *testing.T) {
	failure := &ExitError{
		Arguments: []string{"playroom", "list"},
		ExitCode:  1,
		Stderr:    "Error: the access token of context \"development\" is in a credential store as \"x\", but acloud can't use a credential store on this operating system\n",
	}
	encoded, err := json.Marshal(failure)
	if err != nil {
		t.Fatal(err)
	}
	var decoded struct {
		CredentialStore *struct {
			Kind             string
			SuggestedCommand string
		}
	}
	if err := json.Unmarshal(encoded, &decoded); err != nil {
		t.Fatal(err)
	}
	if decoded.CredentialStore == nil || decoded.CredentialStore.Kind != "not-supported" {
		t.Fatalf("encoded = %s", encoded)
	}

	other, _ := json.Marshal(&ExitError{Arguments: []string{"playroom", "list"}, ExitCode: 1, Stderr: "Error: boom\n"})
	if string(other) != `{"Arguments":["playroom","list"],"ExitCode":1,"Stderr":"Error: boom\n"}` {
		t.Errorf("a failure of the store is the only one that gets the extra field: %s", other)
	}
}
