import { DestroyRef, Injectable, effect, inject, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { CONNECT_PLAYROOM_QUERY_PARAM } from '../../shared/data';
import { Playroom } from '../../shared/models';
import { readCache, updateCache } from '../../shared/utils';
import { formatClockTime, wasStoppedForBeingIdle } from '../../shared/utils/idle-stop';
import { DesktopNotificationsService } from './desktop-notifications';
import { PlayroomLifecycleService } from './playroom-lifecycle';
import { PlayroomStateService } from './playroom-state';

/** How long before `stopsAt` the warning shows. */
export const IDLE_STOP_WARNING_LEAD_MS = 10 * 60_000;
/** How often the warning checks the clock between two reads of the room list. */
export const IDLE_STOP_WARNING_CLOCK_MS = 30_000;
/** The hold the warning's Keep running button asks for. */
export const IDLE_STOP_WARNING_HOLD = '2h';

export type IdleStopNoticeKind = 'warning' | 'stopped';

export interface IdleStopNotice {
  /** One per room and `stopsAt` (warning), or per room and `stoppedAt` (stopped). */
  id: string;
  kind: IdleStopNoticeKind;
  /** The `stopsAt` (warning) or `stoppedAt` (stopped) the notice is about. */
  at: string;
  name: string;
  playhouse: string;
  title: string;
}

function roomKey(room: Pick<Playroom, 'playhouse' | 'name'>): string {
  return `${room.playhouse}/${room.name}`;
}

/** The `stopsAt` a room is about to reach, or null when this room must not warn. */
function warnedStopsAt(room: Playroom, user: string, now: number): string | null {
  const idle = room.idleStop;
  if (!user || room.owner !== user || room.status !== 'ready') return null;
  if (idle?.state !== 'on' || idle.stopsAt === null) return null;
  const untilStop = new Date(idle.stopsAt).getTime() - now;
  return untilStop > 0 && untilStop <= IDLE_STOP_WARNING_LEAD_MS ? idle.stopsAt : null;
}

function warningNotice(room: Playroom, stopsAt: string, now: number): IdleStopNotice {
  return {
    id: `warning:${roomKey(room)}:${stopsAt}`,
    kind: 'warning',
    at: stopsAt,
    name: room.name,
    playhouse: room.playhouse,
    title: `${room.name} stops at ${formatClockTime(stopsAt, now)} if it stays idle`,
  };
}

function stoppedNotice(room: Playroom, stoppedAt: string, now: number): IdleStopNotice {
  return {
    id: `stopped:${roomKey(room)}:${stoppedAt}`,
    kind: 'stopped',
    at: stoppedAt,
    name: room.name,
    playhouse: room.playhouse,
    title: `${room.name} was stopped for being idle at ${formatClockTime(stoppedAt, now)}`,
  };
}

/**
 * The notices that apply to these rooms right now. A "was stopped" notice needs the room as the
 * app saw it before: a room that was already stopped when the app first read it says nothing.
 * Only the signed-in user's own rooms are considered.
 */
export function findIdleStopNotices(
  rooms: readonly Playroom[],
  previousRooms: ReadonlyMap<string, Playroom>,
  user: string,
  now: number,
): IdleStopNotice[] {
  const notices: IdleStopNotice[] = [];
  for (const room of rooms) {
    if (!user || room.owner !== user) continue;
    const stopsAt = warnedStopsAt(room, user, now);
    if (stopsAt) notices.push(warningNotice(room, stopsAt, now));
    const stoppedAt = room.idleStop?.stoppedAt;
    const previous = previousRooms.get(roomKey(room));
    if (
      stoppedAt &&
      wasStoppedForBeingIdle(room) &&
      previous &&
      previous.idleStop?.stoppedAt !== stoppedAt
    )
      notices.push(stoppedNotice(room, stoppedAt, now));
  }
  return notices;
}

/** Whether a notice shown earlier still describes its room; a warning ends when the stop moves. */
export function noticeStillApplies(
  notice: IdleStopNotice,
  rooms: readonly Playroom[],
  user: string,
  now: number,
): boolean {
  const room = rooms.find(
    (entry) => entry.name === notice.name && entry.playhouse === notice.playhouse,
  );
  if (!room) return false;
  return notice.kind === 'stopped'
    ? wasStoppedForBeingIdle(room) && room.idleStop?.stoppedAt === notice.at
    : warnedStopsAt(room, user, now) === notice.at;
}

/**
 * Warns before acloud stops one of your idle playrooms, and says so when it did. Works from the
 * room list the app already polls; the warning is only as early as the next read, so the
 * polling delays in `playroom-lifecycle` stay under half the warning lead.
 */
@Injectable({ providedIn: 'root' })
export class IdleStopWarningService {
  private readonly state = inject(PlayroomStateService);
  private readonly lifecycle = inject(PlayroomLifecycleService);
  private readonly desktop = inject(DesktopNotificationsService);
  private readonly router = inject(Router);
  private readonly now = signal(Date.now());
  private readonly announced = new Set<string>();
  private previousRooms = new Map<string, Playroom>();
  private baseline = '';
  readonly warnBeforeIdleStop = signal(readCache().warnBeforeIdleStop);
  readonly notices = signal<IdleStopNotice[]>([]);
  readonly busy = signal(false);

  constructor() {
    const clock = setInterval(() => this.now.set(Date.now()), IDLE_STOP_WARNING_CLOCK_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(clock));
    effect(() => {
      const playhouse = this.state.playhouse();
      const loaded = this.state.roomsLoadedFor() === playhouse;
      const rooms = this.state.rooms();
      const user = this.state.user();
      const now = this.now();
      const warn = this.warnBeforeIdleStop();
      untracked(() => this.update(loaded ? playhouse : '', rooms, user, now, warn));
    });
  }

  setWarnBeforeIdleStop(warnBeforeIdleStop: boolean): void {
    this.warnBeforeIdleStop.set(warnBeforeIdleStop);
    updateCache({ warnBeforeIdleStop });
  }

  private update(
    playhouse: string,
    allRooms: readonly Playroom[],
    user: string,
    now: number,
    warn: boolean,
  ): void {
    const rooms = allRooms.filter((room) => room.playhouse === playhouse);
    const baseline = playhouse ? `${playhouse}|${user}` : '';
    // Another playhouse or user starts from a clean slate: nothing "changed" between the two.
    if (baseline !== this.baseline) {
      this.baseline = baseline;
      this.previousRooms = new Map();
    }
    const found = playhouse
      ? findIdleStopNotices(rooms, this.previousRooms, user, now).filter(
          (notice) => warn || notice.kind === 'stopped',
        )
      : [];
    if (playhouse) this.previousRooms = new Map(rooms.map((room) => [roomKey(room), room]));
    const fresh = found.filter((notice) => !this.announced.has(notice.id));
    for (const notice of fresh) this.announced.add(notice.id);
    const kept = this.notices().filter((notice) => noticeStillApplies(notice, rooms, user, now));
    if (!fresh.length && kept.length === this.notices().length) return;
    this.notices.set([...kept, ...fresh]);
    for (const notice of fresh) this.notifyOnTheDesktop(notice);
  }

  private notifyOnTheDesktop(notice: IdleStopNotice): void {
    this.desktop.idleStopNotice(notice.title, notice.name, this.state.captureSelection());
  }

  private roomOf(notice: IdleStopNotice): Playroom | undefined {
    return this.state
      .rooms()
      .find((room) => room.name === notice.name && room.playhouse === notice.playhouse);
  }

  dismiss(id: string): void {
    this.notices.update((notices) => notices.filter((notice) => notice.id !== id));
  }

  async keepRunning(notice: IdleStopNotice): Promise<void> {
    const room = this.roomOf(notice);
    if (!room || this.busy()) return;
    this.busy.set(true);
    try {
      if (await this.lifecycle.hold(room, IDLE_STOP_WARNING_HOLD)) this.dismiss(notice.id);
    } finally {
      this.busy.set(false);
    }
  }

  async start(notice: IdleStopNotice): Promise<void> {
    const room = this.roomOf(notice);
    if (!room || this.busy()) return;
    this.busy.set(true);
    try {
      if (await this.lifecycle.start(room)) this.dismiss(notice.id);
    } finally {
      this.busy.set(false);
    }
  }

  /** The room's Connect flow, which starts a stopped room by itself. */
  connect(notice: IdleStopNotice): void {
    this.dismiss(notice.id);
    void this.router.navigate(['/rooms', notice.name], {
      queryParams: { [CONNECT_PLAYROOM_QUERY_PARAM]: '1' },
    });
  }
}
