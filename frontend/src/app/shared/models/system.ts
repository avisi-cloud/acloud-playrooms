import type { ConnectionPath } from './playroom';
import type { PlayroomTemplateOptions } from './playroom-template';

export type Theme = 'dark' | 'light';
/** What macOS reports for the login item; matches the Go OpenAtLoginState values. */
export type OpenAtLoginState = 'on' | 'off' | 'requires-approval' | 'not-reported';
export type ThemePreference = Theme | 'system';
/** Easy is one screen with name, image and size; Advanced is the full step-by-step wizard. */
export type CreatePlayroomMode = 'easy' | 'advanced';

export type PlayroomView = 'grid' | 'list';

/** What Connect uses without asking, once "Use these choices next time" was on. Kept on this Mac only. */
export interface RememberedConnectChoices {
  user: string;
  via: ConnectionPath;
  forwardAgent: boolean;
}

export type PreferredAction = 'connect' | 'open' | 'nothing';

export type DockBadge = 'failed' | 'running' | 'off';

/** Where the repo picker searches: glab or gh. */
export type GitRepositorySource = 'gitlab' | 'github';

export interface CacheState {
  checkForUpdates: boolean;
  lastSeenAppVersion: string;
  playroomView: PlayroomView;
  /** The Colleagues list on the playroom overview is folded away. */
  colleaguesCollapsed: boolean;
  notifications: boolean;
  dockBadge: DockBadge;
  /** Warn ten minutes before acloud stops an idle playroom. */
  warnBeforeIdleStop: boolean;
  keepRunningInMenuBar: boolean;
  keepRunningInMenuBarChoiceMade: boolean;
  preferredAction: PreferredAction;
  pinnedRooms: Record<string, string[]>;
  lastPlayhouse: string;
  lastPlayroom: string;
  lastEditor: string;
  lastTerminal: string;
  /** Null until the Connect dialog was used with "Use these choices next time" on. */
  connectChoices: RememberedConnectChoices | null;
  lastTheme: ThemePreference;
  backgroundGrain: boolean;
  ameRobot: boolean;
  passGitTokens: boolean;
  /** Picking a playhouse here also sets acloud's default playhouse, and this app follows that default. */
  followTerminalPlayhouse: boolean;
  readVariablesFromLoginShell: boolean;
  createPlayroomMode: CreatePlayroomMode;
  /** The last submitted create form without name, playhouse and SSH key; null until one was submitted. */
  lastUsedCreate: PlayroomTemplateOptions | null;
  /** The Create switch "Connect when ready", kept on this Mac. It starts off. */
  connectWhenReady: boolean;
  /** Newest first, URLs only: offered as suggestions in the create drawer's git repositories. */
  recentGitRepositories: string[];
  /** Clone URLs starred in the GitLab repo picker; shown above search results. */
  /** The source last used in the repo picker; null until one was chosen. */
  lastGitRepositorySource: GitRepositorySource | null;
  /** Set once setup is finished; leaving it with "Set up later" does not set it. */
  setupCompleted: boolean;
}

export interface ToolStatus {
  Name: string;
  Command: string;
  State: string;
  Path: string;
  Message: string;
}

export interface ToastMessage {
  id: string;
  message: string;
  tone: 'ok' | 'busy' | 'warn' | 'bad' | 'idle';
}

/** A `local.HealthStatus`; the generated binding types it as a plain string. */
export type HealthStatus = 'passed' | 'warning' | 'failed' | 'unknown' | 'skipped';

/** A `local.HealthAction`: a fix the health check screen starts itself, or blank for none. */
export type HealthAction = '' | 'open-settings' | 'sign-in';

/** Whether the selected playhouse uses Tailscale, read from its rooms' reported hosts. */
export type TailscaleUse = 'used' | 'not-used' | 'not-reported';
