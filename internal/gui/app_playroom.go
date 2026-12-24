//go:build gui

package gui

import (
	"github.com/avisi-cloud/acloud-playrooms/backend/local"
	"github.com/avisi-cloud/acloud-playrooms/backend/playroom"
)

func (app *App) GetEnvironmentPresence(entries []string, readVariablesFromLoginShell bool) ([]local.EnvironmentPresence, error) {
	environment, err := local.ResolveEnvironment(app.commandContext(), entries, readVariablesFromLoginShell)
	return environment.Presence, err
}

func (app *App) CheckGitTokens(repositories, entries []string) local.GitTokenCheck {
	return local.CheckGitTokens(app.commandContext(), repositories, entries)
}

func (app *App) ListPlayrooms(input playroom.ListInput) ([]playroom.Listing, error) {
	operationContext, cancel := app.createReadContext()
	defer cancel()
	return playroom.List(operationContext, input)
}

func (app *App) CreatePlayroom(operationID string, input playroom.CreateInput) error {
	return playroom.Create(app.commandContext(), operationID, input)
}

func (app *App) UpdatePlayroom(operationID string, input playroom.UpdateInput) error {
	return playroom.Update(app.commandContext(), operationID, input)
}

func (app *App) DeletePlayroom(operationID string, input playroom.DeleteInput) error {
	return playroom.Delete(app.commandContext(), operationID, input)
}

func (app *App) StartPlayroom(operationID string, input playroom.StartInput) error {
	return playroom.Start(app.commandContext(), operationID, input)
}

func (app *App) StopPlayroom(operationID string, input playroom.StopInput) error {
	return playroom.Stop(app.commandContext(), operationID, input)
}

func (app *App) HoldPlayroom(operationID string, input playroom.HoldInput) error {
	return playroom.Hold(app.commandContext(), operationID, input)
}

func (app *App) OpenPlayroomInEditor(operationID string, input playroom.OpenInput) error {
	err := playroom.Open(app.commandContext(), operationID, input)
	if err == nil {
		app.recordScheduleConnection(input.Playhouse, input.Name)
	}
	return err
}

// ConnectPlayroom opens an external terminal, so it has no cancellable operation.
func (app *App) ConnectPlayroom(input playroom.ConnectInput) error {
	err := playroom.Connect(input)
	if err == nil {
		app.recordScheduleConnection(input.Playhouse, input.Name)
	}
	return err
}

func (app *App) GetPlayroomDefaults() ([]playroom.DefaultEntry, error) {
	operationContext, cancel := app.createReadContext()
	defer cancel()
	return playroom.Defaults(operationContext)
}

func (app *App) SetPlayroomDefault(operationID, key, value string) error {
	return playroom.SetDefault(app.commandContext(), operationID, key, value)
}

func (app *App) UnsetPlayroomDefault(operationID, key string) error {
	return playroom.UnsetDefault(app.commandContext(), operationID, key)
}

func (app *App) UnsetAllPlayroomDefaults(operationID string) error {
	return playroom.UnsetAllDefaults(app.commandContext(), operationID)
}

func (app *App) PreviewCreatePlayroom(input playroom.CreateInput) []string {
	return playroom.PreviewCreate(input)
}

func (app *App) PreviewUpdatePlayroom(input playroom.UpdateInput) []string {
	return playroom.PreviewUpdate(input)
}

func (app *App) PreviewDeletePlayroom(input playroom.DeleteInput) []string {
	return playroom.PreviewDelete(input)
}

func (app *App) PreviewOpenPlayroomInEditor(input playroom.OpenInput) []string {
	return playroom.PreviewOpen(input)
}

// BusyLocalPorts names which of the ports are already in use on this machine.
func (app *App) BusyLocalPorts(ports []int) ([]int, error) {
	return playroom.BusyLocalPorts(ports)
}

func (app *App) PreviewConnectPlayroom(input playroom.ConnectInput) []string {
	return playroom.PreviewConnect(input)
}
