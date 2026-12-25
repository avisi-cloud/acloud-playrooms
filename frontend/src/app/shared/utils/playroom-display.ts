import { STATUS } from '../data/status';
import { Playroom, StatusKey } from '../models/playroom';
import { STOPPED_IDLE_STATUS_LABEL, describeIdleStop, wasStoppedForBeingIdle } from './idle-stop';

export type Severity = 'success' | 'info' | 'warn' | 'danger' | 'secondary';

/**
 * Playroom statuses that warrant polling and a pulsing indicator. `unknown` is
 * here on purpose: an unseen status is more likely a new phase than a final one.
 */
export const TRANSITIONAL_STATUSES = new Set<StatusKey>([
  'creating',
  'starting',
  'no-host',
  'deleting',
  'unknown',
]);

export function isTransitional(status: StatusKey): boolean {
  return TRANSITIONAL_STATUSES.has(status);
}

/** Map a GUI status key to a PrimeNG tag/severity value. */
export function statusSeverity(status: StatusKey): Severity {
  const tone = STATUS[status]?.tone;
  if (tone === 'ok') return 'success';
  if (tone === 'busy') return 'info';
  if (tone === 'warn') return 'warn';
  if (tone === 'bad') return 'danger';
  return 'secondary';
}

export function statusLabel(room: Playroom): string {
  if (wasStoppedForBeingIdle(room)) return STOPPED_IDLE_STATUS_LABEL;
  return room.status === 'unknown'
    ? room.rawStatus || STATUS.unknown.label
    : STATUS[room.status]?.label || room.status;
}

/** The statuses Kubernetes reports when it cannot fetch the room's image. */
export type ImagePullStatus = 'ImagePullBackOff' | 'ErrImagePull' | 'InvalidImageName';

const IMAGE_PULL_STATUSES: readonly ImagePullStatus[] = [
  'ImagePullBackOff',
  'ErrImagePull',
  'InvalidImageName',
];

/** Only a status acloud reports as an image pull problem; any other failure stays unexplained. */
export function failsToPullImage(room: Playroom): boolean {
  return (
    room.status === 'failed' &&
    IMAGE_PULL_STATUSES.some((status) => status.toLowerCase() === room.rawStatus?.toLowerCase())
  );
}

export function showsStartupProgress(status: StatusKey): boolean {
  return status === 'creating' || status === 'starting';
}

export function statusDescription(room: Playroom): string {
  return STATUS[room.status]?.desc || '';
}

/** Only the spinner turns, so a steady status never reads as activity. */
export function statusIconClass(status: StatusKey): string {
  const icon = STATUS[status].icon;
  return icon === 'pi pi-spinner' ? `${icon} pi-spin` : icon;
}

/** The raw CLI status goes here, so the visible label stays short and scannable. */
export function statusTooltip(room: Playroom, now = Date.now()): string {
  const stoppedForBeingIdle = describeIdleStop(room, now);
  if (stoppedForBeingIdle) return stoppedForBeingIdle;
  const reportedStatus =
    room.rawStatus && room.rawStatus.toLowerCase() !== statusLabel(room).toLowerCase()
      ? `Reported status: ${room.rawStatus}`
      : '';
  return [statusDescription(room), reportedStatus].filter(Boolean).join('. ');
}

/** "you" for the current user, otherwise the local-part of the owner email,
    with an "· ephemeral" suffix for ephemeral rooms. An unknown current user is nobody's "you". */
export function ownerLabel(room: Playroom, currentUser: string): string {
  const owner = currentUser !== '' && room.owner === currentUser ? 'you' : room.owner.split('@')[0];
  return `${owner}${room.ephemeral ? ' · ephemeral' : ''}`;
}

/**
 * acloud starts a stopped room as part of Connect, but refuses one owned by someone else
 * ("pass --force"), so only a room that is yours, or whose owner or user is unknown, starts then.
 */
export function startsAsPartOfConnect(room: Playroom, currentUser: string): boolean {
  return !room.owner || !currentUser || room.owner === currentUser;
}

/** The grey line under "Connect with other options…" in every menu that has it. */
export const CONNECT_WITH_OPTIONS_DESCRIPTION = 'User, terminal, route, ports';

export function sshAlias(name: string): string {
  return `playroom-${name}`;
}

/** What Copy SSH command puts on the clipboard, on the card, the details and the menu bar. */
export function sshCommand(name: string): string {
  return `ssh ${sshAlias(name)}`;
}

// The listing has no exposure field; only a reported MagicDNS host establishes tailnet access.
export function hasTailnetHost(room: Playroom): boolean {
  return /^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.ts\.net\.?$/i.test(room.host);
}

export function forwardedPortUrl(room: Playroom, port: number): string {
  return hasTailnetHost(room) && Number.isInteger(port) && port > 0 && port <= 65535
    ? `http://${room.host}:${port}`
    : '';
}
