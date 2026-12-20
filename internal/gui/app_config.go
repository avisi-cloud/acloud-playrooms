//go:build gui

package gui

import (
	"errors"

	"github.com/avisi-cloud/acloud-playrooms/backend/config"
	"github.com/avisi-cloud/acloud-playrooms/backend/local"
)

// Scope switches update the shared CLI configuration; the frontend then reloads.

func (app *App) ListOrganisations() ([]config.OrganisationEntry, error) {
	operationContext, cancel := app.createReadContext()
	defer cancel()
	return config.ListOrganisations(operationContext)
}

func (app *App) GetCurrentOrganisation() (string, error) {
	operationContext, cancel := app.createReadContext()
	defer cancel()
	return config.CurrentOrganisation(operationContext)
}

func (app *App) SwitchOrganisation(operationID, slug string) error {
	app.schedule.run.Lock()
	defer app.schedule.run.Unlock()
	err := config.UseOrganisation(app.commandContext(), operationID, slug)
	if err == nil {
		app.schedule.playhouse = ""
		app.schedule.scope = ""
	}
	return err
}

// GetCachedPlayhouse is the playhouse acloud itself defaults to; empty means none is set.
func (app *App) GetCachedPlayhouse() (string, error) {
	operationContext, cancel := app.createReadContext()
	defer cancel()
	slug, err := config.CurrentPlayhouse(operationContext)
	if errors.Is(err, config.ErrPlayhouseCommandsMissing) {
		return local.CachedPlayhouse(), nil
	}
	return slug, err
}

// UsePlayhouse makes the terminal default to this playhouse; it is quiet, so no operation is shown.
func (app *App) UsePlayhouse(slug string) error {
	operationContext, cancel := app.createReadContext()
	defer cancel()
	return config.UsePlayhouse(operationContext, slug)
}

func (app *App) ListContexts() ([]config.ContextEntry, error) {
	operationContext, cancel := app.createReadContext()
	defer cancel()
	return config.ListContexts(operationContext)
}

func (app *App) GetCurrentContext() (string, error) {
	operationContext, cancel := app.createReadContext()
	defer cancel()
	return config.CurrentContext(operationContext)
}

func (app *App) SwitchContext(operationID, name string) error {
	app.schedule.run.Lock()
	defer app.schedule.run.Unlock()
	err := config.UseContext(app.commandContext(), operationID, name)
	if err == nil {
		app.schedule.playhouse = ""
		app.schedule.scope = ""
	}
	return err
}

func (app *App) UpdateEphemeralShell(operationID string, value config.EphemeralShellValue, contextName string) (string, error) {
	app.schedule.run.Lock()
	defer app.schedule.run.Unlock()
	return config.UpdateEphemeralShell(app.commandContext(), operationID, value, contextName)
}

func (app *App) GetCredentialStorage() (local.CredentialStorageOverview, error) {
	contexts, err := app.ListContexts()
	if err != nil {
		return local.CredentialStorageOverview{}, err
	}
	names := make([]string, 0, len(contexts))
	for _, entry := range contexts {
		names = append(names, entry.Name)
	}
	return local.ReadCredentialStorage(names)
}

func (app *App) MoveCredentialsToSystemStore(operationID string) ([]string, error) {
	app.schedule.run.Lock()
	defer app.schedule.run.Unlock()
	return config.MoveCredentialsToSystemStore(app.commandContext(), operationID)
}

func (app *App) ViewAcloudConfig() (string, error) {
	operationContext, cancel := app.createReadContext()
	defer cancel()
	return config.View(operationContext)
}

func (app *App) OpenAcloudConfigInEditor() error {
	operationContext, cancel := app.createReadContext()
	defer cancel()
	return local.OpenAcloudConfigInEditor(operationContext)
}
