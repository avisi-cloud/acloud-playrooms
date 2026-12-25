import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { ListingDto } from '../../shared/models';
import {
  MAX_PLAYHOUSES_READ,
  MyRoomsElsewhereService,
  type ElsewhereRead,
} from './my-rooms-elsewhere';
import { PlayroomStateService } from './playroom-state';
import { type PlayhouseEntry, wailsApi } from './wails-api';

const entry = (slug: string): PlayhouseEntry => ({ Slug: slug, Identity: `id-${slug}` }) as never;
const listing = (name: string, extra: Partial<ListingDto> = {}): ListingDto =>
  ({ Name: name, Owner: 'me@example.test', Status: 'Ready', ...extra }) as ListingDto;

describe('MyRoomsElsewhereService', () => {
  let listPlayhouses: ReturnType<typeof vi.spyOn>;
  let listPlayrooms: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    localStorage.clear();
    TestBed.inject(PlayroomStateService).selectPlayhouse('here');
    listPlayhouses = vi
      .spyOn(wailsApi, 'listPlayhouses')
      .mockResolvedValue([entry('here'), entry('a'), entry('b')]);
    listPlayrooms = vi.spyOn(wailsApi, 'listPlayrooms').mockResolvedValue([]);
  });
  afterEach(() => vi.restoreAllMocks());

  const service = () => TestBed.inject(MyRoomsElsewhereService);
  const summary = (reads: readonly ElsewhereRead[]) =>
    reads.map(({ playhouse, state, rooms, error }) => [
      playhouse.Slug,
      state,
      rooms.map((room) => room.name),
      error,
    ]);

  it('runs nothing until it is asked', () => {
    service();
    expect(listPlayhouses).not.toHaveBeenCalled();
    expect(listPlayrooms).not.toHaveBeenCalled();
    expect(service().started()).toBe(false);
  });

  it('reads your rooms once per other playhouse, one after the other', async () => {
    let inFlight = 0;
    let most = 0;
    listPlayrooms.mockImplementation(async (input: { Playhouse?: string }) => {
      inFlight += 1;
      most = Math.max(most, inFlight);
      await Promise.resolve();
      inFlight -= 1;
      return [listing(`${input.Playhouse}-room`)];
    });
    await service().find();
    expect(listPlayrooms.mock.calls.map((call: unknown[]) => call[0])).toEqual([
      { Playhouse: 'a', Mine: true },
      { Playhouse: 'b', Mine: true },
    ]);
    expect(most).toBe(1);
    expect(summary(service().reads())).toEqual([
      ['a', 'read', ['a-room'], ''],
      ['b', 'read', ['b-room'], ''],
    ]);
    expect(service().reads()[0].rooms[0].playhouse).toBe('a');
    expect(service().running()).toBe(false);
  });

  it('shows each playhouse as it arrives', async () => {
    let release: (rows: ListingDto[]) => void = () => undefined;
    listPlayrooms
      .mockResolvedValueOnce([listing('first')])
      .mockReturnValueOnce(new Promise<ListingDto[]>((resolve) => (release = resolve)));
    const done = service().find();
    await vi.waitFor(() =>
      expect(summary(service().reads())).toEqual([
        ['a', 'read', ['first'], ''],
        ['b', 'reading', [], ''],
      ]),
    );
    expect(service().running()).toBe(true);
    release([listing('second')]);
    await done;
    expect(service().reads()[1].state).toBe('read');
  });

  it('names a playhouse that cannot be read and goes on with the others', async () => {
    listPlayrooms
      .mockRejectedValueOnce(new Error('the playhouse is still provisioning'))
      .mockResolvedValueOnce([listing('kept')]);
    await service().find();
    const [a, b] = service().reads();
    expect(a.state).toBe('failed');
    expect(a.error).toContain('still provisioning');
    expect(a.rooms).toEqual([]);
    expect(b.state).toBe('read');
    expect(b.rooms.map((room) => room.name)).toEqual(['kept']);
  });

  it('skips the playhouse you are in, a repeated slug and one without a slug', async () => {
    listPlayhouses.mockResolvedValue([
      entry('here'),
      entry('a'),
      { ...entry('a'), Identity: 'other-environment' },
      { Slug: '', Identity: 'x' } as PlayhouseEntry,
    ]);
    await service().find();
    expect(listPlayrooms).toHaveBeenCalledTimes(1);
    expect(
      service()
        .reads()
        .map((read) => read.playhouse.Slug),
    ).toEqual(['a']);
  });

  it('reads at most the first playhouses and says how many it skipped', async () => {
    const many = Array.from({ length: MAX_PLAYHOUSES_READ + 3 }, (_, index) => entry(`p${index}`));
    listPlayhouses.mockResolvedValue(many);
    await service().find();
    expect(listPlayrooms).toHaveBeenCalledTimes(MAX_PLAYHOUSES_READ);
    expect(service().notRead()).toBe(3);
  });

  it('reports a failure to list the playhouses and reads nothing', async () => {
    listPlayhouses.mockRejectedValue(new Error('Could not reach the server'));
    await service().find();
    expect(service().listError()).toContain('Could not reach the server');
    expect(listPlayrooms).not.toHaveBeenCalled();
    expect(service().running()).toBe(false);
  });

  it('forgets the results, and ignores what is still coming, when the context or organisation changes', async () => {
    let release: (rows: ListingDto[]) => void = () => undefined;
    listPlayrooms
      .mockResolvedValueOnce([listing('first')])
      .mockReturnValueOnce(new Promise<ListingDto[]>((resolve) => (release = resolve)));
    const done = service().find();
    await vi.waitFor(() => expect(service().reads()[1]?.state).toBe('reading'));
    TestBed.inject(PlayroomStateService).noteScopeChange();
    TestBed.tick();
    expect(service().started()).toBe(false);
    expect(service().reads()).toEqual([]);
    release([listing('late')]);
    await done;
    expect(service().reads()).toEqual([]);
    expect(service().running()).toBe(false);
  });

  it('keeps the results when only the playhouse changes', async () => {
    listPlayrooms.mockResolvedValue([listing('kept')]);
    await service().find();
    TestBed.inject(PlayroomStateService).selectPlayhouse('a');
    TestBed.tick();
    expect(service().reads()).toHaveLength(2);
  });

  it('starts over when asked again, and not while it is still reading', async () => {
    let release: (rows: ListingDto[]) => void = () => undefined;
    listPlayrooms.mockReturnValueOnce(new Promise<ListingDto[]>((resolve) => (release = resolve)));
    const first = service().find();
    await vi.waitFor(() => expect(service().reads()[0]?.state).toBe('reading'));
    await service().find();
    expect(listPlayhouses).toHaveBeenCalledTimes(1);
    release([]);
    await first;
    listPlayrooms.mockResolvedValue([listing('again')]);
    await service().find();
    expect(listPlayhouses).toHaveBeenCalledTimes(2);
    expect(
      service()
        .reads()[0]
        .rooms.map((room) => room.name),
    ).toEqual(['again']);
  });
});
