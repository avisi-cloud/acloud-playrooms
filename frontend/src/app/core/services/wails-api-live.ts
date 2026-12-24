import { decodePlayroomTemplates } from '../../shared/utils/playroom-template';
import type { PlayroomTemplate } from '../../shared/models/playroom-template';
import { Browser, Events, Window } from '@wailsio/runtime';
import type { ListingDto, OpenAtLoginState } from '../../shared/models';

// Generated models keep frontend inputs aligned with the Go service.
import * as app from '../../../../bindings/github.com/avisi-cloud/acloud-playrooms/internal/gui/app.js';
import * as appModels from '../../../../bindings/github.com/avisi-cloud/acloud-playrooms/internal/gui/models.js';
import * as playhouseModels from '../../../../bindings/github.com/avisi-cloud/acloud-playrooms/backend/playhouse/models.js';
import * as playroomModels from '../../../../bindings/github.com/avisi-cloud/acloud-playrooms/backend/playroom/models.js';
import * as localModels from '../../../../bindings/github.com/avisi-cloud/acloud-playrooms/backend/local/models.js';
import * as configModels from '../../../../bindings/github.com/avisi-cloud/acloud-playrooms/backend/config/models.js';
import * as authModels from '../../../../bindings/github.com/avisi-cloud/acloud-playrooms/backend/auth/models.js';
import * as cliModels from '../../../../bindings/github.com/avisi-cloud/acloud-playrooms/backend/cli/models.js';
import * as toolsModels from '../../../../bindings/github.com/avisi-cloud/acloud-playrooms/backend/tools/models.js';

export type LoginOptions = authModels.LoginOptions;
export type CredentialStorageKind = localModels.CredentialStorageKind;
export type CredentialStorageOverview = localModels.CredentialStorageOverview;
export type ContextOptions = authModels.ContextOptions;
export type GitTokenPresence = localModels.GitTokenPresence;
export type PlayroomCreateInput = playroomModels.CreateInput;
export type PlayroomUpdateInput = playroomModels.UpdateInput;
export type PlayroomDeleteInput = playroomModels.DeleteInput;
export type PlayroomStartInput = playroomModels.StartInput;
export type PlayroomStopInput = playroomModels.StopInput;
export type PlayroomHoldInput = playroomModels.HoldInput;
export type PlayroomOpenInput = playroomModels.OpenInput;
export type PlayroomConnectInput = playroomModels.ConnectInput;
export type PlayroomListInput = playroomModels.ListInput;
export type PlayroomDefaultEntry = playroomModels.DefaultEntry;
export type PlayhouseCreateInput = playhouseModels.CreateInput;
export type PlayhouseDeleteInput = playhouseModels.DeleteInput;
export type PlayhouseUpdateInput = playhouseModels.UpdateInput;
export type PlayhouseEntry = playhouseModels.PlayhouseEntry;
export type ClusterDetails = playhouseModels.ClusterDetails;
export type NodePoolDetails = playhouseModels.NodePoolDetails;
export type ClusterVersionEntry = playhouseModels.ClusterVersionEntry;
export type UpdateChannelEntry = playhouseModels.UpdateChannelEntry;
export type CloudAccountEntry = playhouseModels.CloudAccountEntry;
export type EnvironmentEntry = playhouseModels.EnvironmentEntry;
export type OrganisationEntry = configModels.OrganisationEntry;
export type ContextEntry = configModels.ContextEntry;
export type ImageEntry = localModels.ImageEntry;
export type ToolStatus = localModels.ToolStatus;
export type AcloudCompatibility = localModels.AcloudCompatibility;
export type AcloudFeatures = localModels.AcloudFeatures;
export type AcloudFeatureSupport = localModels.AcloudFeatureSupport;
export type UpdateStatus = localModels.UpdateStatus;
export type HealthCheck = localModels.HealthCheck;
export type HealthCheckInput = localModels.HealthCheckInput;
export type AcloudBinaryStatus = cliModels.BinaryStatus;
export type TailscaleBinaryStatus = toolsModels.TailscaleBinaryStatus;
export type T3CodePathStatus = toolsModels.T3CodePathStatus;
export type GitLabSearch = toolsModels.GitLabSearch;
export type GitLabProject = toolsModels.GitLabProject;
export type GitHubSearch = toolsModels.GitHubSearch;
export type GitHubRepository = toolsModels.GitHubRepository;
export type GitBranches = toolsModels.GitBranches;
export type ScheduleSettings = localModels.ScheduleSettings;
export type ScheduleEvent = localModels.ScheduleEvent;
export type ScheduleAction = localModels.ScheduleAction;
export type MenuBarRooms = appModels.MenuBarRooms;

/** An action chosen in the menu bar, for the scope it was built from. */
export interface MenuBarRequest {
  action: 'switch-playhouse' | 'connect' | 'open-in-editor' | 'start' | 'stop' | 'create-similar';
  room?: string;
  playhouse: string;
}

export { newOperationId } from './operation-id';

const playroomInput = playroomModels;
const playhouseInput = playhouseModels;

export const wailsApi = {
  pickHttpProxyFile: (certificate: boolean): Promise<string> => app.PickHTTPProxyFile(certificate),
  httpProxyFileSizes: (paths: string[]): Promise<Record<string, number | undefined>> =>
    app.HTTPProxyFileSizes(paths),
  getPlayroomTemplates: async (): Promise<PlayroomTemplate[]> =>
    decodePlayroomTemplates(
      JSON.stringify({ version: 1, templates: await app.GetPlayroomTemplates() }),
    ),
  savePlayroomTemplates: (templates: PlayroomTemplate[]): Promise<void> =>
    app.SavePlayroomTemplates(
      templates.map(
        (template) =>
          new localModels.PlayroomTemplate({
            ...template,
            options: new localModels.PlayroomTemplateOptions(template.options),
          }),
      ),
    ),
  exportPlayroomTemplate: (template: PlayroomTemplate): Promise<void> =>
    app.ExportPlayroomTemplate(
      new localModels.PlayroomTemplate({
        ...template,
        options: new localModels.PlayroomTemplateOptions(template.options),
      }),
    ),
  importPlayroomTemplates: async (): Promise<PlayroomTemplate[]> =>
    decodePlayroomTemplates(
      JSON.stringify({ version: 1, templates: await app.ImportPlayroomTemplates() }),
    ),
  setSchedulePlayhouse: (playhouse: string): Promise<void> => app.SetSchedulePlayhouse(playhouse),
  getScheduleSettings: (): Promise<ScheduleSettings> => app.GetScheduleSettings(),
  setScheduleSettings: (settings: ScheduleSettings): Promise<void> =>
    app.SetScheduleSettings(new localModels.ScheduleSettings(settings)),
  getRoomKeepRunning: (playhouse: string, name: string): Promise<boolean> =>
    app.GetRoomKeepRunning(playhouse, name),
  setRoomKeepRunning: (playhouse: string, name: string, keep: boolean): Promise<void> =>
    app.SetRoomKeepRunning(playhouse, name, keep),
  getScheduleNotices: (): Promise<ScheduleEvent[]> => app.GetScheduleNotices(),
  runScheduleAction: (id: string, action: ScheduleAction): Promise<void> =>
    app.RunScheduleAction(id, action),
  onScheduleNotice: (receive: (event: ScheduleEvent) => void): (() => void) =>
    Events.On('schedule:notice', (event) => receive(event.data as ScheduleEvent)),
  checkGitTokens: (repositories: string[], entries: string[]): Promise<localModels.GitTokenCheck> =>
    app.CheckGitTokens(repositories, entries),
  getEnvironmentPresence: (
    entries: string[],
    readVariablesFromLoginShell: boolean,
  ): Promise<localModels.EnvironmentPresence[]> =>
    app.GetEnvironmentPresence(entries, readVariablesFromLoginShell),
  checkUpdates: (checkApp: boolean): Promise<UpdateStatus> => app.CheckUpdates(checkApp),
  getAppVersion: (): Promise<string> => app.GetAppVersion(),
  onDeepLink: (handler: (url: string) => void): (() => void) => {
    const unsubscribe = Events.On('deep-link:open', (event) => handler(event.data as string));
    void Events.Emit('deep-link:ready').catch((error: unknown) =>
      console.error('Could not receive startup links', error),
    );
    return unsubscribe;
  },
  // Session
  getAcloudVersion: (): Promise<string> => app.GetAcloudVersion(),
  isLoggedIn: (): Promise<boolean> => app.IsLoggedIn(),
  getCurrentUserName: (): Promise<string> => app.GetCurrentUserName(),
  getCachedPlayhouse: (): Promise<string> => app.GetCachedPlayhouse(),
  /** Quiet: sets acloud's default playhouse for the terminal, without an operation. */
  usePlayhouse: (slug: string): Promise<void> => app.UsePlayhouse(slug),
  getCurrentUserEmail: (): Promise<string> => app.GetCurrentUserEmail(),
  getToolStatuses: (): Promise<ToolStatus[]> => app.GetToolStatuses(),
  /** Whether the running acloud is newer than the one this GUI was verified against. */
  getAcloudCompatibility: (): Promise<AcloudCompatibility> => app.GetAcloudCompatibility(),
  /** Read-only checks for everything a working connection needs. */
  checkHealth: (input: Partial<HealthCheckInput>): Promise<HealthCheck[]> =>
    app.CheckHealth(new localModels.HealthCheckInput(input)),

  // The acloud binary itself. Nothing else works until this resolves, so these
  // stay callable when every other read is failing.
  /** Which acloud the app will run, where it came from, and what to fix. */
  getAcloudBinaryStatus: (): Promise<AcloudBinaryStatus> => app.GetAcloudBinaryStatus(),
  /** Remembers a path for later launches; rejects one that does not run. */
  setAcloudBinary: (path: string): Promise<AcloudBinaryStatus> => app.SetAcloudBinary(path),
  /** Forgets the saved path and searches again. */
  clearAcloudBinary: (): Promise<AcloudBinaryStatus> => app.ClearAcloudBinary(),
  /** Native file picker; resolves to '' when cancelled. */
  browseForAcloudBinary: (): Promise<string> => app.BrowseForAcloudBinary(),
  getTailscaleBinaryStatus: (): Promise<TailscaleBinaryStatus> => app.GetTailscaleBinaryStatus(),
  setTailscaleBinary: (path: string): Promise<void> => app.SetTailscaleBinary(path),
  clearTailscaleBinary: (): Promise<void> => app.ClearTailscaleBinary(),
  browseForTailscaleBinary: (): Promise<string> => app.BrowseForTailscaleBinary(),
  getT3CodePathStatus: (): Promise<T3CodePathStatus> => app.GetT3CodePathStatus(),
  setT3CodePath: (path: string): Promise<void> => app.SetT3CodePath(path),
  clearT3CodePath: (): Promise<void> => app.ClearT3CodePath(),
  browseForT3CodePath: (): Promise<string> => app.BrowseForT3CodePath(),

  sendDesktopNotification: (title: string, target: string): Promise<void> =>
    app.SendDesktopNotification(title, target),
  setDockBadge: (count: number): Promise<void> => app.SetDockBadge(count),
  onDesktopNotificationClick: (handler: (target: string) => void): (() => void) =>
    Events.On('notification:clicked', (event) => handler(event.data as string)),

  // Menu bar
  setMenuBarRooms: (rooms: MenuBarRooms): Promise<void> =>
    app.SetMenuBarRooms(new appModels.MenuBarRooms(rooms)),
  setKeepRunningInMenuBar: (keepRunning: boolean, choiceMade: boolean): Promise<void> =>
    app.SetKeepRunningInMenuBar(keepRunning, choiceMade),
  onWindowCloseChoice: (handler: (keepRunning: boolean) => void): (() => void) =>
    Events.On('window:close-choice', (event) => handler(event.data as boolean)),
  showMainWindow: (): Promise<void> => app.ShowMainWindow(),
  onMenuBarAction: (handler: (request: MenuBarRequest) => void): (() => void) =>
    Events.On('menu-bar:action', (event) => handler(event.data as MenuBarRequest)),

  // Open at login: macOS owns the state, so it is read each time and never cached.
  getOpenAtLogin: async (): Promise<OpenAtLoginState> =>
    (await app.GetOpenAtLogin()) as OpenAtLoginState,
  setOpenAtLogin: (open: boolean): Promise<void> => app.SetOpenAtLogin(open),

  // Window
  setWindowTitle: (title: string): Promise<void> => Window.SetTitle(title),
  onMenuAction: (handler: (action: string) => void): (() => void) =>
    Events.On('menu:action', (event) => handler(event.data as string)),
  getOperatingSystem: (): Promise<string> => app.GetOperatingSystem(),
  setWindowTheme: (theme: string): Promise<void> => app.SetWindowTheme(theme),
  /** A plain link would load the page inside the app window, with no way back. */
  openUrlInDefaultBrowser: (url: string): Promise<void> => Browser.OpenURL(url),

  // Auth
  /** Opens a terminal running the interactive login; poll isLoggedIn after. */
  loginWithTerminal: (terminal: string, options: Partial<LoginOptions>): Promise<void> =>
    app.LoginWithTerminal(terminal, new authModels.LoginOptions(options)),
  loginWithToken: (
    operationId: string,
    options: Partial<LoginOptions>,
    token: string,
  ): Promise<void> => app.LoginWithToken(operationId, new authModels.LoginOptions(options), token),
  logout: (operationID: string): Promise<void> => app.Logout(operationID),

  exportActivityLog: (content: string): Promise<void> => app.ExportActivityLog(content),
  /** Native save dialog for the settings file; cancelling saves nothing. */
  exportSettings: (content: string): Promise<void> => app.ExportSettings(content),
  /** Native open dialog; resolves to the file's text, or '' when cancelled. */
  readSettingsToImport: (): Promise<string> => app.ReadSettingsToImport(),

  // Operations
  cancelOperation: (operationID: string): Promise<boolean> => app.CancelOperation(operationID),

  // Scope switches update the shared CLI configuration.
  listOrganisations: (): Promise<OrganisationEntry[]> => app.ListOrganisations(),
  getCurrentOrganisation: (): Promise<string> => app.GetCurrentOrganisation(),
  switchOrganisation: (operationID: string, slug: string): Promise<void> =>
    app.SwitchOrganisation(operationID, slug),
  listContexts: (): Promise<ContextEntry[]> => app.ListContexts(),
  getCredentialStorage: (): Promise<CredentialStorageOverview> => app.GetCredentialStorage(),
  moveCredentialsToSystemStore: (operationId: string): Promise<string[]> =>
    app.MoveCredentialsToSystemStore(operationId),
  getCurrentContext: (): Promise<string> => app.GetCurrentContext(),
  switchContext: (operationID: string, name: string): Promise<void> =>
    app.SwitchContext(operationID, name),

  // Images
  listPlayroomImages: (): Promise<ImageEntry[]> => app.ListPlayroomImages(),

  // Git repositories (read-only, through glab)
  searchGitLabRepositories: (text: string): Promise<GitLabSearch> =>
    app.SearchGitLabRepositories(text),
  searchGitHubRepositories: (text: string): Promise<GitHubSearch> =>
    app.SearchGitHubRepositories(text),
  listGitBranches: (cloneUrl: string): Promise<GitBranches> => app.ListGitBranches(cloneUrl),

  // Playhouse
  listPlayhouses: (): Promise<PlayhouseEntry[]> => app.ListPlayhouses(),
  getPlayhouseCluster: (identity: string): Promise<ClusterDetails> =>
    app.GetPlayhouseCluster(new playhouseInput.ClusterReadInput({ Identity: identity })),
  listPlayhouseNodePools: (identity: string): Promise<NodePoolDetails[]> =>
    app.ListPlayhouseNodePools(new playhouseInput.ClusterReadInput({ Identity: identity })),
  listClusterVersions: (): Promise<ClusterVersionEntry[]> => app.ListClusterVersions(),
  listUpdateChannels: (): Promise<UpdateChannelEntry[]> => app.ListUpdateChannels(),
  listCloudAccounts: (): Promise<CloudAccountEntry[]> => app.ListCloudAccounts(),
  listEnvironments: (): Promise<EnvironmentEntry[]> => app.ListEnvironments(),
  createPlayhouse: (operationID: string, input: Partial<PlayhouseCreateInput>): Promise<void> =>
    app.CreatePlayhouse(operationID, new playhouseInput.CreateInput(input)),
  deletePlayhouse: (operationID: string, input: Partial<PlayhouseDeleteInput>): Promise<void> =>
    app.DeletePlayhouse(operationID, new playhouseInput.DeleteInput(input)),
  /** Runs `acloud playhouse update`, which converges an existing playhouse. */
  updatePlayhouse: (operationID: string, input: Partial<PlayhouseUpdateInput>): Promise<void> =>
    app.UpdatePlayhouse(operationID, new playhouseInput.UpdateInput(input)),

  // Playroom
  listPlayrooms: (input: Partial<PlayroomListInput>): Promise<ListingDto[]> =>
    app.ListPlayrooms(new playroomInput.ListInput(input)),
  createPlayroom: (operationID: string, input: Partial<PlayroomCreateInput>): Promise<void> =>
    app.CreatePlayroom(operationID, new playroomInput.CreateInput(input)),
  updatePlayroom: (operationID: string, input: Partial<PlayroomUpdateInput>): Promise<void> =>
    app.UpdatePlayroom(operationID, new playroomInput.UpdateInput(input)),
  deletePlayroom: (operationID: string, input: Partial<PlayroomDeleteInput>): Promise<void> =>
    app.DeletePlayroom(operationID, new playroomInput.DeleteInput(input)),
  startPlayroom: (operationID: string, input: Partial<PlayroomStartInput>): Promise<void> =>
    app.StartPlayroom(operationID, new playroomInput.StartInput(input)),
  stopPlayroom: (operationID: string, input: Partial<PlayroomStopInput>): Promise<void> =>
    app.StopPlayroom(operationID, new playroomInput.StopInput(input)),
  holdPlayroom: (operationID: string, input: Partial<PlayroomHoldInput>): Promise<void> =>
    app.HoldPlayroom(operationID, new playroomInput.HoldInput(input)),
  openPlayroomInEditor: (operationID: string, input: Partial<PlayroomOpenInput>): Promise<void> =>
    app.OpenPlayroomInEditor(operationID, new playroomInput.OpenInput(input)),
  /** Hands the SSH session to the user's terminal; needs a real TTY. */
  connectPlayroom: (input: Partial<PlayroomConnectInput>): Promise<void> =>
    app.ConnectPlayroom(new playroomInput.ConnectInput(input)),

  // Playroom defaults
  getPlayroomDefaults: (): Promise<PlayroomDefaultEntry[]> => app.GetPlayroomDefaults(),
  setPlayroomDefault: (operationID: string, key: string, value: string): Promise<void> =>
    app.SetPlayroomDefault(operationID, key, value),
  unsetPlayroomDefault: (operationID: string, key: string): Promise<void> =>
    app.UnsetPlayroomDefault(operationID, key),
  unsetAllPlayroomDefaults: (operationID: string): Promise<void> =>
    app.UnsetAllPlayroomDefaults(operationID),

  // Previews use the same arguments as command execution.
  previewCreatePlayroom: (input: Partial<PlayroomCreateInput>): Promise<string[]> =>
    app.PreviewCreatePlayroom(new playroomInput.CreateInput(input)),
  previewUpdatePlayroom: (input: Partial<PlayroomUpdateInput>): Promise<string[]> =>
    app.PreviewUpdatePlayroom(new playroomInput.UpdateInput(input)),
  previewDeletePlayroom: (input: Partial<PlayroomDeleteInput>): Promise<string[]> =>
    app.PreviewDeletePlayroom(new playroomInput.DeleteInput(input)),
  previewOpenPlayroomInEditor: (input: Partial<PlayroomOpenInput>): Promise<string[]> =>
    app.PreviewOpenPlayroomInEditor(new playroomInput.OpenInput(input)),
  busyLocalPorts: (ports: number[]): Promise<number[]> => app.BusyLocalPorts(ports),
  previewConnectPlayroom: (input: Partial<PlayroomConnectInput>): Promise<string[]> =>
    app.PreviewConnectPlayroom(new playroomInput.ConnectInput(input)),
  previewCreatePlayhouse: (input: Partial<PlayhouseCreateInput>): Promise<string[]> =>
    app.PreviewCreatePlayhouse(new playhouseInput.CreateInput(input)),
  previewDeletePlayhouse: (input: Partial<PlayhouseDeleteInput>): Promise<string[]> =>
    app.PreviewDeletePlayhouse(new playhouseInput.DeleteInput(input)),
  previewUpdatePlayhouse: (input: Partial<PlayhouseUpdateInput>): Promise<string[]> =>
    app.PreviewUpdatePlayhouse(new playhouseInput.UpdateInput(input)),
  viewAcloudConfig: (): Promise<string> => app.ViewAcloudConfig(),
  openAcloudConfigInEditor: (): Promise<void> => app.OpenAcloudConfigInEditor(),
  updateEphemeralShell: (
    operationID: string,
    value: EphemeralShellValue,
    contextName: string,
  ): Promise<string> => app.UpdateEphemeralShell(operationID, value, contextName),
};

export type EphemeralShellValue = Exclude<configModels.EphemeralShellValue, ''>;
