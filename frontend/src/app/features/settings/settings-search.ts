import { rankCommands } from '../../shared/components/command-palette/rank-commands';
import { PLAYROOM_OPTION_TEXTS, type PlayroomOptionKey } from '../../shared/data/playroom-options';
import { SETTINGS_CATEGORIES } from './settings-categories';

export interface SettingsSearchEntry {
  label: string;
  path: keyof typeof SETTINGS_CATEGORIES;
  id: string;
  fallbackId?: string;
}

const playroomDefaultKeys = [
  'image',
  'storage',
  'cpu-request',
  'cpu-limit',
  'memory-request',
  'memory-limit',
  'user',
  'ssh-key',
  'forward-agent',
  'via',
  'exposure',
  'proxy-group',
  'editor',
  'wait-timeout',
  'idle-timeout',
  'ephemeral',
  'read-only',
  'capabilities',
  'workspace-namespace',
  'privileged',
] as const satisfies readonly PlayroomOptionKey[];

export const SETTINGS_SEARCH_ENTRIES: readonly SettingsSearchEntry[] = [
  { label: 'Appearance', path: 'general', id: 'appearance-title' },
  { label: 'Theme', path: 'general', id: 'theme' },
  { label: 'Background grain', path: 'general', id: 'background-grain' },
  { label: 'AME Robot', path: 'general', id: 'ame-robot' },
  { label: 'Menu bar', path: 'general', id: 'menu-bar-title' },
  { label: 'Keep running in the menu bar', path: 'general', id: 'keep-running-in-menu-bar' },
  { label: 'Open at login', path: 'general', id: 'open-at-login' },
  { label: 'Notifications', path: 'notifications', id: 'notifications-title' },
  { label: 'Desktop notifications', path: 'notifications', id: 'desktop-notifications' },
  { label: 'Dock badge', path: 'notifications', id: 'dock-badge' },
  { label: 'Warn before idle stops', path: 'notifications', id: 'warn-before-idle-stop' },
  { label: 'Evening stop', path: 'notifications', id: 'evening-stop-title' },
  {
    label: 'Stop my running playrooms',
    path: 'notifications',
    id: 'evening-stop-enabled',
    fallbackId: 'evening-stop-title',
  },
  {
    label: 'Stop at',
    path: 'notifications',
    id: 'evening-stop-time',
    fallbackId: 'evening-stop-title',
  },
  { label: 'On', path: 'notifications', id: 'evening-stop-days', fallbackId: 'evening-stop-title' },
  {
    label: 'Idle reminder after hours',
    path: 'notifications',
    id: 'idle-reminder-hours',
    fallbackId: 'evening-stop-title',
  },
  { label: 'Playroom templates', path: 'playrooms', id: 'templates-title' },
  {
    label: 'Pass my GitLab/GitHub token to new playrooms',
    path: 'playrooms',
    id: 'pass-git-tokens',
  },
  { label: 'Defaults', path: 'playrooms', id: 'defaults-title' },
  ...playroomDefaultKeys.map((key): SettingsSearchEntry => ({
    label: PLAYROOM_OPTION_TEXTS[key].label,
    path: 'playrooms',
    id: `default-${key}`,
    fallbackId: 'defaults-title',
  })),
  { label: 'Local tools', path: 'tools', id: 'local-tools-title' },
  { label: 'Tool paths', path: 'tools', id: 'tool-paths-title' },
  { label: 'Acloud command', path: 'tools', id: 'acloud-binary-summary' },
  { label: 'Path to the acloud binary', path: 'tools', id: 'acloud-binary-summary' },
  { label: 'Tailscale command', path: 'tools', id: 'tailscale-binary-summary' },
  { label: 'Path to the Tailscale binary', path: 'tools', id: 'tailscale-binary-summary' },
  { label: 'T3 Code', path: 'tools', id: 't3-code-path-summary' },
  { label: 'Path to the T3 Code app or t3 command', path: 'tools', id: 't3-code-path-summary' },
  { label: 'Environment variables', path: 'tools', id: 'environment-title' },
  {
    label: 'Read variables from my login shell',
    path: 'tools',
    id: 'read-variables-from-login-shell',
  },
  { label: 'Health check', path: 'tools', id: 'health-check-title' },
  { label: 'Ephemeral shell', path: 'acloud', id: 'ephemeral-shell-title' },
  {
    label: 'Scope',
    path: 'acloud',
    id: 'ephemeral-shell-scope',
    fallbackId: 'ephemeral-shell-title',
  },
  {
    label: 'Credential storage',
    path: 'acloud',
    id: 'ephemeral-shell-value',
    fallbackId: 'ephemeral-shell-title',
  },
  { label: 'Default playhouse', path: 'acloud', id: 'default-playhouse-title' },
  {
    label: 'Use the same playhouse as the terminal',
    path: 'acloud',
    id: 'follow-terminal-playhouse',
    fallbackId: 'default-playhouse-title',
  },
  { label: 'Version information', path: 'about', id: 'versions-title' },
  { label: 'App version', path: 'about', id: 'versions-title' },
  { label: 'Acloud version', path: 'about', id: 'versions-title' },
  { label: 'Release stage', path: 'about', id: 'versions-title' },
  { label: 'Report a problem or idea', path: 'about', id: 'versions-title' },
  { label: 'Updates', path: 'about', id: 'updates-title' },
  { label: 'Check for app updates', path: 'about', id: 'check-for-updates' },
  { label: 'Settings file', path: 'about', id: 'settings-file-title' },
];

export function searchSettings(query: string): SettingsSearchEntry[] {
  return query.trim() ? rankCommands(SETTINGS_SEARCH_ENTRIES, query, []) : [];
}
