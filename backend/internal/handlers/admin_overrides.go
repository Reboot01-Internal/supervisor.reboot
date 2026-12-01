package handlers

import "strings"

// resolvedRole deliberately ignores caller input. The role stored on the user
// row is authoritative; temporary delegates keep directory access only.
func resolvedRole(_ string, databaseRole string) string {
	return strings.ToLower(strings.TrimSpace(databaseRole))
}

// temporaryAdminUsernames is the ONLY list to edit for delegated Reboot directory access.
// Add or remove Reboot usernames here (not names or emails), then restart the API.
// Taskflow roles still come from the users table. Accounts must also exist and
// be active in Taskflow.
var temporaryAdminUsernames = []string{
	"falmoath",
}

func isTemporaryAdmin(username string) bool {
	username = strings.ToLower(strings.TrimSpace(username))
	for _, allowed := range temporaryAdminUsernames {
		if username != "" && username == strings.ToLower(strings.TrimSpace(allowed)) {
			return true
		}
	}
	return false
}
