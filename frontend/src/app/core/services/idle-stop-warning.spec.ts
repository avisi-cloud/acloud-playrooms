import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { Playroom } from '../../shared/models';
import { readCache } from '../../shared/utils';
import { DesktopNotificationsService } from './desktop-notifications';
import {
  IDLE_STOP_WARNING_CLOCK_MS,
  IDLE_STOP_WARNING_LEAD_MS,
  IdleStopWarningService,
  findIdleStopNotices,
  noticeStillApplies,
} from './idle-stop-warning';
import {
  PlayroomLifecycleService,
  REFRESH_BACK_OFF_MS,
  REFRESH_DELAY_WHILE_HIDDEN_AND_A_ROOM_CHANGES_MS,
  REFRESH_DELAY_WHILE_HIDDEN_MS,
} from './playroom-lifecycle';
import { PlayroomStateService } from './playroom-state';

const user = 'alex@example.test';
const now = Date.parse('2026-12-24T14:00:00Z');
const minutesFromNow = (minutes: number) => new Date(now + minutes * 60_000).toISOString();

function room(overrides: Partial<Playroom> & { idle?: Partial<Playroom['idleStop']> }): Playroom {
  const { idle, ...rest } = overrides;
  return {
    name: 'my-room',
    owner: user,
    playhouse: 'ph',
    status: 'ready',
    idleStop: {
      state: 'on',
      timeout: '1h',
      lastActivity: null,
      lastReason: '',
      holdUntil: null,
      stopsAt: minutesFromNow(9),
      stoppedAt: null,
      ...idle,
    },
    ...rest,
  } as Playroom;
}

const noPrevious = new Map<string, Playroom>();
const kinds = (rooms: Playroom[], previous = noPrevious) =>
  findIdleStopNotices(rooms, previous, user, now).map((notice) => notice.kind);

describe('findIdleStopNotices', () => {
  it('warns about an own, ready room that stops in less than 10 minutes', () => {
    const [notice] = findIdleStopNotices([room({})], noPrevious, user, now);
    expect(notice).toMatchObject({ kind: 'warning', name: 'my-room', at: minutesFromNow(9) });
    expect(notice.title).toMatch(/^my-room stops at \d\d:\d\d if it stays idle$/);
  });

  it('warns from exactly 10 minutes ahead, not before and not after the stop', () => {
    expect(kinds([room({ idle: { stopsAt: minutesFromNow(10) } })])).toEqual(['warning']);
    expect(kinds([room({ idle: { stopsAt: minutesFromNow(10.1) } })])).toEqual([]);
    expect(kinds([room({ idle: { stopsAt: minutesFromNow(0) } })])).toEqual([]);
    expect(kinds([room({ idle: { stopsAt: minutesFromNow(-3) } })])).toEqual([]);
  });

  it.each(['off', 'no-reporter', 'unknown'] as const)('never warns for state %s', (state) => {
    expect(kinds([room({ idle: { state } })])).toEqual([]);
  });

  it('never warns without a stop time, for a room of someone else or one that is not ready', () => {
    expect(kinds([room({ idle: { stopsAt: null } })])).toEqual([]);
    expect(kinds([room({ owner: 'sam@example.test' })])).toEqual([]);
    expect(kinds([room({ status: 'stopped' })])).toEqual([]);
    expect(kinds([room({ idleStop: null })])).toEqual([]);
    expect(findIdleStopNotices([room({})], noPrevious, '', now)).toEqual([]);
  });

  it('gives each stopsAt its own id', () => {
    const first = findIdleStopNotices([room({})], noPrevious, user, now)[0];
    const later = findIdleStopNotices(
      [room({ idle: { stopsAt: minutesFromNow(8) } })],
      noPrevious,
      user,
      now,
    )[0];
    expect(first.id).not.toBe(later.id);
  });

  const stopped = room({
    status: 'stopped',
    idle: { stopsAt: null, stoppedAt: minutesFromNow(-2) },
  });
  const wasRunning = new Map([['ph/my-room', room({})]]);

  it('says a room was stopped for being idle once it changed since the last read', () => {
    const [notice] = findIdleStopNotices([stopped], wasRunning, user, now);
    expect(notice).toMatchObject({ kind: 'stopped', at: minutesFromNow(-2) });
    expect(notice.title).toMatch(/^my-room was stopped for being idle at \d\d:\d\d$/);
  });

  it('says nothing about a room that was already stopped when it was first read', () => {
    expect(kinds([stopped])).toEqual([]);
    expect(kinds([stopped], new Map([['ph/my-room', stopped]]))).toEqual([]);
  });

  it('says nothing about a room that a person stopped', () => {
    const byHand = room({ status: 'stopped', idle: { stopsAt: null, stoppedAt: null } });
    expect(kinds([byHand], wasRunning)).toEqual([]);
  });

  it('says nothing about the stopped room of someone else', () => {
    expect(kinds([{ ...stopped, owner: 'sam@example.test' }], wasRunning)).toEqual([]);
  });

  it('after a wake that is later than the stop, shows only the "was stopped" notice', () => {
    const staleList = new Map([['ph/my-room', room({ idle: { stopsAt: minutesFromNow(-20) } })]]);
    expect(kinds([stopped], staleList)).toEqual(['stopped']);
    expect(kinds([room({ idle: { stopsAt: minutesFromNow(-20) } })], staleList)).toEqual([]);
  });
});

describe('noticeStillApplies', () => {
  const warning = findIdleStopNotices([room({})], noPrevious, user, now)[0];

  it('keeps a warning until the stop moves, passes or the room is gone', () => {
    expect(noticeStillApplies(warning, [room({})], user, now + 60_000)).toBe(true);
    const held = room({ idle: { stopsAt: minutesFromNow(120), holdUntil: minutesFromNow(120) } });
    expect(noticeStillApplies(warning, [held], user, now)).toBe(false);
    expect(noticeStillApplies(warning, [room({})], user, now + 10 * 60_000)).toBe(false);
    expect(noticeStillApplies(warning, [], user, now)).toBe(false);
    expect(noticeStillApplies(warning, [room({ status: 'stopped' })], user, now)).toBe(false);
  });

  it('keeps a "was stopped" notice while the room is still stopped for being idle', () => {
    const stopped = room({
      status: 'stopped',
      idle: { stopsAt: null, stoppedAt: minutesFromNow(-2) },
    });
    const notice = findIdleStopNotices(
      [stopped],
      new Map([['ph/my-room', room({})]]),
      user,
      now,
    )[0];
    expect(noticeStillApplies(notice, [stopped], user, now)).toBe(true);
    expect(noticeStillApplies(notice, [room({ status: 'starting' })], user, now)).toBe(false);
  });
});

describe('the polling delays and the warning lead', () => {
  it('read the list at least twice inside the warning lead, even in the background', () => {
    const slowest = Math.max(REFRESH_DELAY_WHILE_HIDDEN_MS, ...REFRESH_BACK_OFF_MS);
    expect(slowest).toBeLessThanOrEqual(IDLE_STOP_WARNING_LEAD_MS / 2);
    expect(REFRESH_DELAY_WHILE_HIDDEN_AND_A_ROOM_CHANGES_MS).toBeLessThan(slowest);
    expect(IDLE_STOP_WARNING_CLOCK_MS).toBeLessThan(slowest);
  });
});

describe('IdleStopWarningService', () => {
  const hold = vi.fn();
  const start = vi.fn();
  const send = vi.fn();
  let state: PlayroomStateService;
  let service: IdleStopWarningService;
  let router: Router;

  function show(rooms: Playroom[]) {
    state.setRooms(rooms);
    state.markRoomsLoaded('ph');
    TestBed.tick();
  }

  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ now });
    hold.mockReset().mockResolvedValue(true);
    start.mockReset().mockResolvedValue(true);
    send.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: PlayroomLifecycleService, useValue: { hold, start } },
        { provide: DesktopNotificationsService, useValue: { idleStopNotice: send } },
      ],
    });
    state = TestBed.inject(PlayroomStateService);
    state.selectPlayhouse('ph');
    state.setUser(user);
    router = TestBed.inject(Router);
    service = TestBed.inject(IdleStopWarningService);
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
    localStorage.clear();
  });

  it('shows one notice per room and stopsAt, and a desktop notification with it', () => {
    show([room({})]);
    expect(service.notices().map((notice) => notice.kind)).toEqual(['warning']);
    expect(send).toHaveBeenCalledTimes(1);
    show([room({})]);
    vi.advanceTimersByTime(IDLE_STOP_WARNING_CLOCK_MS * 3);
    TestBed.tick();
    expect(service.notices().length).toBe(1);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('does not show a dismissed notice again for the same stopsAt', () => {
    show([room({})]);
    service.dismiss(service.notices()[0].id);
    show([room({})]);
    expect(service.notices()).toEqual([]);
    show([room({ idle: { stopsAt: minutesFromNow(8) } })]);
    expect(service.notices().length).toBe(1);
  });

  it('warns when the clock reaches the lead between two reads', () => {
    show([room({ idle: { stopsAt: minutesFromNow(10.4) } })]);
    expect(service.notices()).toEqual([]);
    vi.advanceTimersByTime(IDLE_STOP_WARNING_CLOCK_MS);
    TestBed.tick();
    expect(service.notices().length).toBe(1);
  });

  it('turns the warning off with the setting, but still says a room was stopped', () => {
    service.setWarnBeforeIdleStop(false);
    expect(readCache().warnBeforeIdleStop).toBe(false);
    show([room({})]);
    expect(service.notices()).toEqual([]);
    show([room({ status: 'stopped', idle: { stopsAt: null, stoppedAt: minutesFromNow(-1) } })]);
    expect(service.notices().map((notice) => notice.kind)).toEqual(['stopped']);
  });

  it('is on by default', () => {
    expect(service.warnBeforeIdleStop()).toBe(true);
  });

  it('removes the warning and shows "was stopped" when the room stops', () => {
    show([room({})]);
    show([room({ status: 'stopped', idle: { stopsAt: null, stoppedAt: minutesFromNow(-0.5) } })]);
    expect(service.notices().map((notice) => notice.kind)).toEqual(['stopped']);
  });

  it('starts from nothing when the playhouse changes', () => {
    show([room({})]);
    state.selectPlayhouse('other');
    TestBed.tick();
    expect(service.notices()).toEqual([]);
  });

  it('keeps the room running for 2 hours and closes the notice', async () => {
    show([room({})]);
    await service.keepRunning(service.notices()[0]);
    expect(hold).toHaveBeenCalledWith(expect.objectContaining({ name: 'my-room' }), '2h');
    expect(service.notices()).toEqual([]);
    expect(service.busy()).toBe(false);
  });

  it('keeps the notice when the hold failed', async () => {
    hold.mockResolvedValue(false);
    show([room({})]);
    await service.keepRunning(service.notices()[0]);
    expect(service.notices().length).toBe(1);
  });

  it('starts a stopped room and opens its connect flow', async () => {
    show([room({})]);
    show([room({ status: 'stopped', idle: { stopsAt: null, stoppedAt: minutesFromNow(-1) } })]);
    const notice = service.notices()[0];
    await service.start(notice);
    expect(start).toHaveBeenCalledWith(expect.objectContaining({ name: 'my-room' }));
    expect(service.notices()).toEqual([]);

    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    service.connect(notice);
    expect(navigate).toHaveBeenCalledWith(['/rooms', 'my-room'], {
      queryParams: { connect: '1' },
    });
  });
});
