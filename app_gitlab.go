//go:build gui

package gui

import "github.com/avisi-cloud/acloud-playrooms/backend/tools"

// SearchGitLabRepositories backs the create drawer's GitLab repo picker.
func (app *App) SearchGitLabRepositories(text string) tools.GitLabSearch {
	ctx, cancel := app.createReadContext()
	defer cancel()
	return tools.SearchGitLabProjects(ctx, text)
}
