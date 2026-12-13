//go:build gui

package gui

import "github.com/avisi-cloud/acloud-playrooms/backend/tools"

// ListGitBranches backs the branch control on a git row in the create drawer.
func (app *App) ListGitBranches(cloneURL string) tools.GitBranches {
	ctx, cancel := app.createReadContext()
	defer cancel()
	return tools.ListGitBranches(ctx, cloneURL)
}
