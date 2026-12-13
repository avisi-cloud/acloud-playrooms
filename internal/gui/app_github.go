//go:build gui

package gui

import "github.com/avisi-cloud/acloud-playrooms/backend/tools"

// SearchGitHubRepositories backs the create drawer's GitHub repo picker.
func (app *App) SearchGitHubRepositories(text string) tools.GitHubSearch {
	ctx, cancel := app.createReadContext()
	defer cancel()
	return tools.SearchGitHubRepositories(ctx, text)
}
