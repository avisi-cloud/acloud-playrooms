package local

import "encoding/json"

// MigrateKeepRunningUser rewrites keep-running keys that a GUI wrote with the
// acloud user name in place of the email, so earlier choices keep applying.
// A key is [scope, playhouse, room] and the scope is [context, organisation, user].
func MigrateKeepRunningUser(keys []string, contextName, organisation, userName, email string) ([]string, bool) {
	if userName == "" || email == "" || userName == email {
		return keys, false
	}
	migrated := make([]string, 0, len(keys))
	seen := map[string]bool{}
	changed := false
	for _, key := range keys {
		next := key
		if rewritten, ok := keyWithUser(key, contextName, organisation, userName, email); ok {
			next = rewritten
			changed = true
		}
		if seen[next] {
			continue
		}
		seen[next] = true
		migrated = append(migrated, next)
	}
	if !changed {
		return keys, false
	}
	return migrated, true
}

func keyWithUser(key, contextName, organisation, userName, email string) (string, bool) {
	var parts []string
	if json.Unmarshal([]byte(key), &parts) != nil || len(parts) != 3 {
		return "", false
	}
	var scope []string
	if json.Unmarshal([]byte(parts[0]), &scope) != nil || len(scope) != 3 {
		return "", false
	}
	if scope[0] != contextName || scope[1] != organisation || scope[2] != userName {
		return "", false
	}
	scope[2] = email
	encodedScope, _ := json.Marshal(scope)
	parts[0] = string(encodedScope)
	encodedKey, _ := json.Marshal(parts)
	return string(encodedKey), true
}
