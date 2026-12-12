package tools

import (
	"os"
	"path/filepath"
)

// FindGitCommand includes package-manager paths absent from Finder's environment.
func FindGitCommand(name string) string {
	return findGitCommand(name, append(filepath.SplitList(os.Getenv("PATH")), "/opt/homebrew/bin", "/usr/local/bin", "/opt/local/bin"))
}

func findGitCommand(name string, directories []string) string {
	for _, directory := range directories {
		if !filepath.IsAbs(directory) {
			continue
		}
		path := filepath.Join(directory, name)
		info, err := os.Stat(path)
		if err == nil && !info.IsDir() && info.Mode().Perm()&0o111 != 0 {
			return path
		}
	}
	return ""
}
