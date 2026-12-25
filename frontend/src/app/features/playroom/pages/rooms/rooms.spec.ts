import { vi } from 'vitest';

import { By } from '@angular/platform-browser';
import { PlayroomActionsHostComponent } from '../../../../shared/components/playroom-actions-host/playroom-actions-host';
import { ShortcutsService } from '../../../../core/services/shortcuts';
import { CreatePlayroomDrawerComponent } from '../../components/create-playroom-drawer/create-playroom-drawer';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { MessageService } from 'primeng/api';
import { RoomsPageComponent } from './rooms';
import { PlayroomStateService } from '../../../../core/services/playroom-state';
import { UiSessionService } from '../../../../core/services/ui-session';
import { ShellLayoutService } from '../../../../core/services/shell-layout';
import { TerminalPlayhouseService } from '../../../../core/services/terminal-playhouse';
import { listingToRoom, updateCache } from '../../../../shared/utils';
import { ListingDto } from '../../../../shared/models';
import { AcloudFeatureSupport, wailsApi } from '../../../../core/services/wails-api';
import { AcloudSessionService } from '../../../../core/services/acloud-session';
import { PlayroomLifecycleService } from '../../../../core/services/playroom-lifecycle';
import {
  PlayroomCardComponent,
  PlayroomColleagueRowComponent,
  PlayroomRowComponent,
} from '../../../../shared/components';
import { ConnectWhenReadyService } from '../../../../core/services/connect-when-ready';
import { PlayroomConnectService } from '../../../../core/services/playroom-connect';
import { HOLD_OFF } from '../../../../shared/utils/room-hold';

/**
 * The rooms on screen must always belong to the playhouse in the sidebar, in
 * both the cases that used to come apart.
 */
describe('RoomsPageComponent', () => {
  let listPlayrooms: ReturnType<typeof vi.fn>;

  const roomsIn = (playhouse: string): ListingDto[] => [
    { Name: `${playhouse}-room`, Owner: 'sem@avisi.nl', Status: 'Running' },
  ];

  beforeEach(async () => {
    localStorage.clear();
    vi.spyOn(wailsApi, 'getCurrentUserEmail').mockResolvedValue('sem@avisi.nl');
    listPlayrooms = vi
      .spyOn(wailsApi, 'listPlayrooms')
      .mockImplementation((input) => Promise.resolve(roomsIn(input.Playhouse ?? '')));

    await TestBed.configureTestingModule({
      imports: [RoomsPageComponent],
      providers: [MessageService, provideRouter([])],
    }).compileComponents();
  });

  afterEach(() => vi.restoreAllMocks());

  /** The playhouses each `playroom list` was asked for, in order. */
  const playhousesRead = (): (string | undefined)[] =>
    listPlayrooms.mock.calls.map(
      (call: unknown[]) => (call[0] as { Playhouse?: string }).Playhouse,
    );

  it('shows no requested totals and no breadcrumb on the overview', async () => {
    const state = TestBed.inject(PlayroomStateService);
    state.selectPlayhouse('playhouse-a');
    const fixture = TestBed.createComponent(RoomsPageComponent);
    await fixture.whenStable();
    state.setRooms([listingToRoom({ Name: 'mine', CPURequest: '1' }, 'playhouse-a')]);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('[aria-label="Requested resources"]')).toBeNull();
    expect(root.textContent).not.toContain('Requested');
    fixture.destroy();
  });

  it('names the playhouse in the header and opens the chooser only while the sidebar is a strip', async () => {
    const state = TestBed.inject(PlayroomStateService);
    state.selectPlayhouse('playhouse-a');
    const layout = TestBed.inject(ShellLayoutService);
    layout.compact.set(false);
    const fixture = TestBed.createComponent(RoomsPageComponent);
    await fixture.whenStable();
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.header-playhouse')).toBeNull();

    layout.compact.set(true);
    fixture.detectChanges();
    const button = root.querySelector('.header-playhouse') as HTMLButtonElement;
    expect(button.textContent).toContain('playhouse-a');
    expect(button.getAttribute('aria-label')).toBe('Choose playhouse: playhouse-a');
    expect(button.getAttribute('aria-haspopup')).toBe('dialog');
    button.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.showPlayhouseChooser).toBe(true);
    expect(button.getAttribute('aria-expanded')).toBe('true');
  });

  it('puts the shortcuts on the controls and writes Create playroom the way the drawer does', async () => {
    const state = TestBed.inject(PlayroomStateService);
    state.selectPlayhouse('playhouse-a');
    const fixture = TestBed.createComponent(RoomsPageComponent);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const search = root.querySelector('#room-search')!;
    expect(search.getAttribute('aria-keyshortcuts')).toBe('/');
    expect(root.querySelector('.search-key')?.textContent).toBe('/');
    const create = root.querySelector('.page-header-actions button[aria-keyshortcuts="c"]');
    expect(create?.textContent).toContain('Create playroom');
    expect(create?.querySelector('.create-key')?.textContent).toBe('C');
    expect(root.querySelector('.shortcut-hint')).toBeNull();
    fixture.destroy();
  });

  it('selects only owned rooms, toggles names and adds a visible Shift range', async () => {
    const state = TestBed.inject(PlayroomStateService);
    state.selectPlayhouse('playhouse-a');
    const fixture = TestBed.createComponent(RoomsPageComponent);
    await fixture.whenStable();
    state.setUser('developer@example.test');
    state.setRooms(
      ['alpha', 'beta', 'gamma', 'zeta'].map((name) =>
        listingToRoom(
          {
            Name: name,
            Owner: name === 'beta' ? 'other@example.test' : 'developer@example.test',
            Status: 'Ready',
          },
          'playhouse-a',
        ),
      ),
    );
    const page = fixture.componentInstance;
    page.selectRoom({ name: 'beta', shiftKey: false });
    expect(page.selectedRooms()).toEqual([]);
    page.selectRoom({ name: 'alpha', shiftKey: false });
    page.selectRoom({ name: 'gamma', shiftKey: true });
    expect(page.selectedRooms().map((room) => room.name)).toEqual(['alpha', 'gamma']);
    page.selectRoom({ name: 'alpha', shiftKey: false });
    expect(page.selectedRooms().map((room) => room.name)).toEqual(['gamma']);
    page.query.set('zeta');
    page.selectAllMine();
    expect(page.selectedNames()).toEqual(['zeta']);
    state.setUser('');
    expect(page.selectedRooms()).toEqual([]);
    page.selectAllMine();
    expect(page.selectedNames()).toEqual([]);
    fixture.destroy();
  });

  it('snapshots delete names, prevents duplicate submission and clears selection on scope changes', async () => {
    const state = TestBed.inject(PlayroomStateService);
    state.selectPlayhouse('playhouse-a');
    const fixture = TestBed.createComponent(RoomsPageComponent);
    await fixture.whenStable();
    const page = fixture.componentInstance;
    const owner = state.user();
    state.setRooms(
      ['alpha', 'beta'].map((name) =>
        listingToRoom({ Name: name, Owner: owner, Status: 'Stopped' }, 'playhouse-a'),
      ),
    );
    page.selectMode.set(true);
    page.selectAllMine();
    page.askBulkDelete();
    page.selectedNames.set(['alpha']);
    expect(page.bulkDeleteNames()).toEqual(['alpha', 'beta']);
    let finish = () => {};
    const run = vi
      .spyOn(page.actions, 'runForEach')
      .mockImplementation(async (_names, _operation, progress) => {
        progress?.([{ name: 'alpha', status: 'running', reason: '' }]);
        await new Promise<void>((resolve) => {
          finish = resolve;
        });
        progress?.([
          { name: 'alpha', status: 'failed', reason: '' },
          { name: 'beta', status: 'succeeded', reason: '' },
        ]);
        return [];
      });
    const pending = page.runBulk('delete');
    await page.runBulk('delete');
    expect(run).toHaveBeenCalledOnce();
    expect(run.mock.calls[0][0]).toEqual(['alpha', 'beta']);
    expect(page.bulkRunning()).toBe(true);
    finish();
    await pending;
    expect(page.bulkSummary()).toBe('1 succeeded, 1 failed, 0 skipped');
    expect(page.bulkRunning()).toBe(false);
    state.selectPlayhouse('playhouse-b');
    await fixture.whenStable();
    expect(page.selectedNames()).toEqual([]);
    expect(page.bulkDeleteNames()).toEqual([]);
    fixture.destroy();
  });

  it('opens Create similar when a card emits the action', async () => {
    vi.spyOn(wailsApi, 'listPlayroomImages').mockResolvedValue([]);
    vi.spyOn(wailsApi, 'getPlayroomDefaults').mockResolvedValue([]);
    TestBed.inject(PlayroomStateService).selectPlayhouse('playhouse-a');
    const fixture = TestBed.createComponent(RoomsPageComponent);
    await fixture.whenStable();
    fixture.detectChanges();
    fixture.debugElement
      .query(By.css('app-playroom-card'))
      .triggerEventHandler('createSimilarRoom', 'playhouse-a-room');
    fixture.detectChanges();
    await fixture.whenStable();
    const drawers = fixture.debugElement.queryAll(By.directive(CreatePlayroomDrawerComponent));
    const opened = drawers
      .map((drawer) => drawer.componentInstance as CreatePlayroomDrawerComponent)
      .find((drawer) => drawer.visible);
    expect(opened?.form.name).toMatch(/^[a-z]+-[a-z]+$/);
    expect(opened?.form.playhouse).toBe('playhouse-a');
    expect(opened?.mode).toBe('advanced');
    fixture.destroy();
  });

  it('waits for a room when its card switch is turned on, and stops when it is turned off', async () => {
    vi.spyOn(wailsApi, 'listPlayroomImages').mockResolvedValue([]);
    vi.spyOn(wailsApi, 'getPlayroomDefaults').mockResolvedValue([]);
    TestBed.inject(PlayroomStateService).selectPlayhouse('playhouse-a');
    const waiting = TestBed.inject(ConnectWhenReadyService);
    const fixture = TestBed.createComponent(RoomsPageComponent);
    await fixture.whenStable();
    fixture.detectChanges();
    const card = fixture.debugElement.query(By.css('app-playroom-card'));
    card.triggerEventHandler('connectWhenReadyChange', true);
    expect(waiting.isWaiting('playhouse-a-room')).toBe(true);
    card.triggerEventHandler('connectWhenReadyChange', false);
    expect(waiting.isWaiting('playhouse-a-room')).toBe(false);
    fixture.destroy();
  });

  it('offers Easy create as the first step in an empty playhouse', async () => {
    vi.spyOn(wailsApi, 'listPlayroomImages').mockResolvedValue([]);
    vi.spyOn(wailsApi, 'getPlayroomDefaults').mockResolvedValue([]);
    listPlayrooms.mockResolvedValue([]);
    updateCache({ createPlayroomMode: 'advanced' });
    TestBed.inject(PlayroomStateService).selectPlayhouse('playhouse-a');
    const fixture = TestBed.createComponent(RoomsPageComponent);
    await fixture.whenStable();
    fixture.detectChanges();

    const button = [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')].find(
      (element) => element.textContent?.includes('Create your first playroom'),
    );
    button!.click();
    fixture.detectChanges();
    await fixture.whenStable();

    const drawer = fixture.debugElement
      .queryAll(By.directive(CreatePlayroomDrawerComponent))
      .map((element) => element.componentInstance as CreatePlayroomDrawerComponent)
      .find((candidate) => candidate.visible);
    expect(drawer?.mode).toBe('easy');
    fixture.destroy();
  });

  it('says in the header when the list was last read', async () => {
    let finishTheFirstRead = (_: ListingDto[]) => {};
    listPlayrooms.mockImplementationOnce(
      () => new Promise<ListingDto[]>((resolve) => (finishTheFirstRead = resolve)),
    );
    TestBed.inject(PlayroomStateService).selectPlayhouse('playhouse-a');
    const fixture = TestBed.createComponent(RoomsPageComponent);
    TestBed.tick();
    const header = () => (fixture.nativeElement as HTMLElement).querySelector('.status-bar');
    expect(header()?.textContent).not.toContain('Updated');

    finishTheFirstRead(roomsIn('playhouse-a'));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(header()?.textContent).toContain('Updated just now');
    fixture.destroy();
  });

  it('reads the rooms once when the screen opens', async () => {
    TestBed.inject(PlayroomStateService).selectPlayhouse('playhouse-a');

    const fixture = TestBed.createComponent(RoomsPageComponent);
    await fixture.whenStable();

    expect(playhousesRead()).toEqual(['playhouse-a']);
  });

  it('closes create and room overlays when the playhouse changes while the page is reused', async () => {
    const state = TestBed.inject(PlayroomStateService);
    state.selectPlayhouse('playhouse-a');
    const fixture = TestBed.createComponent(RoomsPageComponent);
    await fixture.whenStable();
    fixture.componentInstance.showCreate = true;
    const host = fixture.debugElement.query(By.directive(PlayroomActionsHostComponent))
      .componentInstance as PlayroomActionsHostComponent;
    host.showConnect = true;
    state.selectPlayhouse('playhouse-b');
    await fixture.whenStable();
    expect(host.showConnect).toBe(false);
    expect(fixture.componentInstance.showCreate).toBe(false);
  });

  it('reads them again for a playhouse chosen while it is already open', async () => {
    const state = TestBed.inject(PlayroomStateService);
    state.selectPlayhouse('playhouse-a');
    const fixture = TestBed.createComponent(RoomsPageComponent);
    await fixture.whenStable();

    // What the sidebar does: no navigation, because this is the route it is on.
    state.selectPlayhouse('playhouse-b');
    await fixture.whenStable();

    expect(playhousesRead()).toEqual(['playhouse-a', 'playhouse-b']);
    expect(state.rooms().every((room) => room.playhouse === 'playhouse-b')).toBe(true);
  });

  it('still reads the playhouse chosen before the previous read landed', async () => {
    let finishTheFirstRead = (_: ListingDto[]) => {};
    listPlayrooms.mockImplementationOnce(
      () => new Promise<ListingDto[]>((resolve) => (finishTheFirstRead = resolve)),
    );

    const state = TestBed.inject(PlayroomStateService);
    state.selectPlayhouse('playhouse-a');
    const fixture = TestBed.createComponent(RoomsPageComponent);
    TestBed.tick();

    state.selectPlayhouse('playhouse-b');
    finishTheFirstRead(roomsIn('playhouse-a'));
    await fixture.whenStable();

    expect(playhousesRead()).toEqual(['playhouse-a', 'playhouse-b']);
    expect(state.roomsLoadedFor()).toBe('playhouse-b');
  });

  // Setup's "Create your first playroom" lands here with the drawer open.
  it('opens create again when a second link reaches the reused rooms page', async () => {
    vi.spyOn(wailsApi, 'getPlayroomDefaults').mockResolvedValue([]);
    vi.spyOn(wailsApi, 'listPlayroomImages').mockResolvedValue([]);
    TestBed.inject(Router).resetConfig([{ path: 'rooms', component: RoomsPageComponent }]);
    TestBed.inject(PlayroomStateService).selectPlayhouse('ph');
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/rooms?create=1', RoomsPageComponent);
    await harness.fixture.whenStable();
    expect(page.showCreate).toBe(true);
    page.showCreate = false;
    await harness.navigateByUrl('/rooms?create=1', RoomsPageComponent);
    await harness.fixture.whenStable();
    expect(page.showCreate).toBe(true);
    expect(TestBed.inject(Router).url).toBe('/rooms');
  });

  it('opens the create drawer when the URL asks for it, then clears the parameter', async () => {
    vi.spyOn(wailsApi, 'listPlayroomImages').mockResolvedValue([]);
    vi.spyOn(wailsApi, 'getPlayroomDefaults').mockResolvedValue([]);
    TestBed.inject(PlayroomStateService).selectPlayhouse('playhouse-a');
    const router = TestBed.inject(Router);
    router.resetConfig([{ path: 'rooms', component: RoomsPageComponent }]);
    const harness = await RouterTestingHarness.create();

    const page = await harness.navigateByUrl('/rooms?create=true', RoomsPageComponent);
    await harness.fixture.whenStable();

    expect(page.showCreate).toBe(true);
    // Cleared, so Back or a reload does not open the drawer again.
    expect(router.url).toBe('/rooms');
  });

  for (const source of ['c', 'command-n', 'menu'] as const) {
    it(`renders the create drawer from ${source} without another template event`, async () => {
      let menuAction = (_action: string) => {};
      vi.spyOn(wailsApi, 'onMenuAction').mockImplementation((handler) => {
        menuAction = handler;
        return () => undefined;
      });
      vi.spyOn(wailsApi, 'listPlayroomImages').mockResolvedValue([]);
      vi.spyOn(wailsApi, 'getPlayroomDefaults').mockResolvedValue([]);
      TestBed.inject(PlayroomStateService).selectPlayhouse('playhouse-a');
      const router = TestBed.inject(Router);
      router.resetConfig([{ path: 'rooms', component: RoomsPageComponent }]);
      const harness = await RouterTestingHarness.create();
      const page = await harness.navigateByUrl('/rooms', RoomsPageComponent);
      await harness.fixture.whenStable();
      const openCreate = vi.spyOn(page, 'openCreate');
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();

      if (source === 'menu') menuAction('new-playroom');
      else
        window.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: source === 'c' ? 'c' : 'n',
            metaKey: source === 'command-n',
            cancelable: true,
          }),
        );

      expect(openCreate).toHaveBeenCalledOnce();
      expect(page.showCreate).toBe(true);
      await harness.fixture.whenStable();
      const drawer = harness.routeDebugElement!.query(By.directive(CreatePlayroomDrawerComponent))
        .componentInstance as CreatePlayroomDrawerComponent;
      expect(drawer.visible).toBe(true);
      expect(TestBed.inject(ShortcutsService).overviewOpen()).toBe(false);
    });
  }

  it('drops a poll that ticks while a read is already running', async () => {
    const state = TestBed.inject(PlayroomStateService);
    state.selectPlayhouse('playhouse-a');
    const fixture = TestBed.createComponent(RoomsPageComponent);
    const page = fixture.componentInstance;

    let finishTheFirstRead = (_: ListingDto[]) => {};
    listPlayrooms.mockImplementationOnce(
      () => new Promise<ListingDto[]>((resolve) => (finishTheFirstRead = resolve)),
    );
    TestBed.tick();

    void page.refreshRooms(true);
    finishTheFirstRead(roomsIn('playhouse-a'));
    await fixture.whenStable();

    expect(playhousesRead()).toEqual(['playhouse-a']);
  });
  it('counts after Search and Mine, independently of the selected status', async () => {
    const state = TestBed.inject(PlayroomStateService);
    state.selectPlayhouse('playhouse-platform-dev');
    const fixture = TestBed.createComponent(RoomsPageComponent);
    await fixture.whenStable();
    const page = fixture.componentInstance;
    state.setUser('developer@example.test');
    state.setRooms([
      listingToRoom(
        { Name: 'api', Owner: 'developer@example.test', Status: 'Ready', Image: 'ubuntu' },
        'playhouse-platform-dev',
      ),
      listingToRoom(
        { Name: 'review', Owner: 'developer@example.test', Status: 'Stopped', Image: 'ubuntu' },
        'playhouse-platform-dev',
      ),
      listingToRoom(
        { Name: 'other', Owner: 'other@example.test', Status: 'Failed', Image: 'ubuntu' },
        'playhouse-platform-dev',
      ),
      listingToRoom(
        { Name: 'elsewhere', Status: 'Ready', Image: 'ubuntu' },
        'playhouse-platform-shared',
      ),
    ]);
    page.query.set(' UBUNTU ');
    page.statusFilter.set('ready');
    expect(page.statusChips()).toEqual([
      { status: '', label: 'All', count: 3 },
      { status: 'ready', label: 'Ready', count: 1 },
      { status: 'stopped', label: 'Stopped', count: 1 },
      { status: 'failed', label: 'Failed', count: 1 },
    ]);
    expect(page.filteredRooms().map((room) => room.name)).toEqual(['api']);
    page.query.set('review');
    expect(page.statusChips()).toContainEqual({ status: 'ready', label: 'Ready', count: 0 });
    expect(page.filteredRooms()).toEqual([]);
    fixture.detectChanges();
    const active = fixture.nativeElement.querySelectorAll('.status-chip[aria-pressed="true"]');
    expect(active.length).toBe(1);
    expect(active[0].textContent).toContain('Ready 0');
    (fixture.nativeElement.querySelector('.status-chip') as HTMLButtonElement).click();
    expect(page.filteredRooms().map((room) => room.name)).toEqual(['review']);
    page.query.set('');
    expect(page.statusChips()[0].count).toBe(3);
  });

  for (const sort of ['name', 'age', 'status'] as const) {
    it(`keeps pins first while preserving ${sort} ordering in each group`, async () => {
      const state = TestBed.inject(PlayroomStateService);
      state.selectPlayhouse('playhouse-platform-dev');
      const fixture = TestBed.createComponent(RoomsPageComponent);
      await fixture.whenStable();
      const page = fixture.componentInstance;
      state.setRooms([
        {
          ...listingToRoom({ Name: 'alpha', Status: 'Stopped' }, 'playhouse-platform-dev'),
          ageMin: 1,
        },
        {
          ...listingToRoom({ Name: 'beta', Status: 'Ready' }, 'playhouse-platform-dev'),
          ageMin: 3,
        },
        {
          ...listingToRoom({ Name: 'gamma', Status: 'Failed' }, 'playhouse-platform-dev'),
          ageMin: 4,
        },
        {
          ...listingToRoom({ Name: 'zeta', Status: 'Stopped' }, 'playhouse-platform-dev'),
          ageMin: 2,
        },
      ]);
      state.togglePinned('playhouse-platform-dev', 'gamma');
      state.togglePinned('playhouse-platform-dev', 'zeta');
      page.sort.set(sort);
      const expected =
        sort === 'name'
          ? ['gamma', 'zeta', 'alpha', 'beta']
          : sort === 'age'
            ? ['zeta', 'gamma', 'alpha', 'beta']
            : ['gamma', 'zeta', 'beta', 'alpha'];
      expect(page.filteredRooms().map((room) => room.name)).toEqual(expected);
      state.togglePinned('playhouse-platform-dev', 'gamma');
      expect(page.filteredRooms()[0].name).toBe('zeta');
    });
  }
  it('remembers the layout and the folded Colleagues list across screen recreation and app sessions', async () => {
    const state = TestBed.inject(PlayroomStateService);
    state.selectPlayhouse('playhouse-a');
    const fixture = TestBed.createComponent(RoomsPageComponent);
    await fixture.whenStable();
    state.setUser('developer@example.test');
    state.setRooms([
      listingToRoom({ Name: 'mine', Owner: 'developer@example.test' }, 'playhouse-a'),
      listingToRoom({ Name: 'theirs', Owner: 'other@example.test' }, 'playhouse-a'),
    ]);
    fixture.detectChanges();
    const page = fixture.componentInstance;
    const root = fixture.nativeElement as HTMLElement;
    expect(page.colleaguesCollapsed()).toBe(false);
    page.session.setPlayroomView('list');
    root.querySelector<HTMLButtonElement>('.section-toggle')!.click();
    await fixture.whenStable();
    expect(page.playroomView()).toBe('list');
    expect(page.colleaguesCollapsed()).toBe(true);
    expect(root.querySelectorAll('table tbody tr')).toHaveLength(1);
    const { readCache } = await import('../../../../shared/utils/cache');
    expect(readCache()).toMatchObject({ playroomView: 'list', colleaguesCollapsed: true });
    fixture.destroy();
    const restored = TestBed.createComponent(RoomsPageComponent);
    await restored.whenStable();
    expect(restored.componentInstance.playroomView()).toBe('list');
    expect(restored.componentInstance.colleaguesCollapsed()).toBe(true);
    const { UiSessionService } = await import('../../../../core/services/ui-session');
    const restarted = TestBed.runInInjectionContext(() => new UiSessionService());
    expect(restarted.playroomView()).toBe('list');
    expect(restarted.colleaguesCollapsed()).toBe(true);
  });

  it('keeps the Colleagues choice when the playhouse changes', async () => {
    const state = TestBed.inject(PlayroomStateService);
    state.selectPlayhouse('playhouse-a');
    const fixture = TestBed.createComponent(RoomsPageComponent);
    await fixture.whenStable();
    fixture.componentInstance.toggleColleagues();
    state.selectPlayhouse('playhouse-b');
    await fixture.whenStable();
    expect(fixture.componentInstance.colleaguesCollapsed()).toBe(true);
    fixture.destroy();
  });

  describe('Yours and Colleagues', () => {
    const mine = (name: string, status = 'Ready') =>
      listingToRoom({ Name: name, Owner: 'developer@example.test', Status: status }, 'playhouse-a');
    const theirs = (name: string, status = 'Ready') =>
      listingToRoom({ Name: name, Owner: 'sam@example.test', Status: status }, 'playhouse-a');

    async function open(
      rooms: ReturnType<typeof listingToRoom>[],
      user = 'developer@example.test',
    ) {
      const state = TestBed.inject(PlayroomStateService);
      state.selectPlayhouse('playhouse-a');
      const fixture = TestBed.createComponent(RoomsPageComponent);
      await fixture.whenStable();
      state.setUser(user);
      state.setRooms(rooms);
      fixture.detectChanges();
      return { state, fixture, root: fixture.nativeElement as HTMLElement };
    }

    const headings = (root: HTMLElement) =>
      [...root.querySelectorAll('h2.section-heading')].map((heading) =>
        heading.textContent?.replace(/\s+/g, ' ').trim(),
      );

    it('shows your rooms as cards first and colleagues in a compact list below', async () => {
      const { root, fixture } = await open([theirs('alpha'), mine('zeta'), mine('beta')]);
      expect(headings(root)).toEqual(['Yours 2', 'Colleagues 1']);
      const yours = root.querySelector('section[aria-labelledby="yours-heading"]')!;
      expect(
        [...yours.querySelectorAll('.card-name')].map((name) =>
          name.textContent?.trim().replace(/\.$/, ''),
        ),
      ).toEqual(['beta', 'zeta']);
      const colleagues = [...root.querySelectorAll('li[app-playroom-colleague-row]')];
      expect(colleagues).toHaveLength(1);
      expect(colleagues[0].textContent).toContain('alpha');
      expect(colleagues[0].textContent).toContain('sam');
      expect(root.querySelector('.owner-heading')).toBeNull();
      fixture.destroy();
    });

    it('keeps pinned rooms first in both lists, then the chosen sort', async () => {
      const { state, root, fixture } = await open([
        mine('alpha'),
        mine('zeta'),
        theirs('beta'),
        theirs('omega'),
      ]);
      state.togglePinned('playhouse-a', 'zeta');
      state.togglePinned('playhouse-a', 'omega');
      fixture.detectChanges();
      expect(
        [...root.querySelectorAll('.card-name')].map((name) =>
          name.textContent?.trim().replace(/\.$/, ''),
        ),
      ).toEqual(['zeta', 'alpha']);
      expect(
        [...root.querySelectorAll('li[app-playroom-colleague-row] .colleague-name')].map((name) =>
          name.textContent?.trim(),
        ),
      ).toEqual(['omega', 'beta']);
      fixture.destroy();
    });

    it('searches and filters by status in both lists, and the chips count every room', async () => {
      const { root, fixture } = await open([
        mine('api', 'Ready'),
        mine('web', 'Stopped'),
        theirs('api-sam', 'Ready'),
        theirs('db', 'Stopped'),
      ]);
      const page = fixture.componentInstance;
      expect(page.statusChips()[0]).toEqual({ status: '', label: 'All', count: 4 });
      page.query.set('api');
      fixture.detectChanges();
      expect(headings(root)).toEqual(['Yours 1', 'Colleagues 1']);
      expect(page.statusChips()[0].count).toBe(2);
      page.query.set('');
      page.statusFilter.set('stopped');
      fixture.detectChanges();
      expect(headings(root)).toEqual(['Yours 1', 'Colleagues 1']);
      expect(root.querySelector('li[app-playroom-colleague-row]')?.textContent).toContain('db');
      fixture.destroy();
    });

    it('says so when none of your rooms match, and drops an empty Colleagues list', async () => {
      const { root, fixture } = await open([theirs('db')]);
      expect(root.querySelector('.section-empty')?.textContent).toContain(
        'You have no playrooms in this playhouse.',
      );
      fixture.componentInstance.query.set('db');
      fixture.detectChanges();
      expect(root.querySelector('.section-empty')?.textContent).toContain(
        'None of your playrooms match.',
      );
      fixture.destroy();
    });

    it('shows no Colleagues heading when nobody else has a room', async () => {
      const { root, fixture } = await open([mine('api')]);
      expect(headings(root)).toEqual(['Yours 1']);
      fixture.destroy();
    });

    it('folds the Colleagues list and keeps the heading and count', async () => {
      const { root, fixture } = await open([mine('api'), theirs('db')]);
      const toggle = root.querySelector<HTMLButtonElement>('.section-toggle')!;
      expect(toggle.getAttribute('aria-expanded')).toBe('true');
      expect(toggle.getAttribute('aria-controls')).toBe('colleagues-rooms');
      toggle.click();
      fixture.detectChanges();
      expect(toggle.getAttribute('aria-expanded')).toBe('false');
      expect(root.querySelector<HTMLElement>('#colleagues-rooms')!.hidden).toBe(true);
      expect(headings(root)).toEqual(['Yours 1', 'Colleagues 1']);
      fixture.destroy();
    });

    it('gives a colleague’s ready room Connect and moves Stop, Edit and Delete into the menu', async () => {
      const { root, fixture } = await open([theirs('db', 'Ready'), theirs('old', 'Stopped')]);
      const connect = root.querySelector(
        'li[app-playroom-colleague-row] button[aria-label="Connect to playroom db"]',
      );
      expect(connect).not.toBeNull();
      expect(
        root.querySelector('li[app-playroom-colleague-row] [aria-label="Stop playroom db"]'),
      ).toBeNull();
      const row = fixture.debugElement.query(By.directive(PlayroomColleagueRowComponent))
        .componentInstance as PlayroomColleagueRowComponent;
      expect(row.menuItems().map((item) => item.label)).toEqual([
        'Open details',
        'Copy SSH command',
        'Connect with other options…',
        'Open in editor',
        'Stop',
        'Edit',
        'Create similar',
        undefined,
        'Delete',
      ]);
      // A stopped room of someone else is refused by acloud, so it keeps Start rather than Start and connect.
      expect(root.querySelectorAll('li[app-playroom-colleague-row]')[1].textContent).toContain(
        'Start',
      );
      expect(root.querySelectorAll('li[app-playroom-colleague-row]')[1].textContent).not.toContain(
        'Start and connect',
      );
      fixture.destroy();
    });

    it('connects with one click and opens the dialog only for other options', async () => {
      const { root, fixture } = await open([mine('api'), theirs('db', 'Ready')]);
      const connectDirectly = vi
        .spyOn(TestBed.inject(PlayroomConnectService), 'connectDirectly')
        .mockResolvedValue();
      (
        root.querySelector(
          'li[app-playroom-colleague-row] button[aria-label="Connect to playroom db"]',
        ) as HTMLButtonElement
      ).click();
      expect(connectDirectly).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ name: 'db' }),
      );
      const host = fixture.debugElement.query(By.directive(PlayroomActionsHostComponent))
        .componentInstance as PlayroomActionsHostComponent;
      expect(host.showConnect).toBe(false);
      fixture.destroy();
    });

    it('says Start and connect on your own stopped room, with Start in its menu', async () => {
      const { root, fixture } = await open([mine('mine-stopped', 'Stopped')]);
      const card = root.querySelector('app-playroom-card') as HTMLElement;
      expect(card.textContent).toContain('Start and connect');
      const cardComponent = fixture.debugElement.query(By.directive(PlayroomCardComponent))
        .componentInstance as PlayroomCardComponent;
      expect(cardComponent.menuItems().map((item) => item.label)).toContain('Start');
      expect(cardComponent.connectMenuItems().map((item) => item.label)).toEqual([
        'Connect with other options…',
      ]);
      fixture.destroy();
    });

    it('does not offer a colleague’s rooms for selection', async () => {
      const { fixture, root } = await open([mine('api'), theirs('db')]);
      const page = fixture.componentInstance;
      page.toggleSelectMode();
      fixture.detectChanges();
      expect(
        root.querySelectorAll('li[app-playroom-colleague-row] input[type="checkbox"]'),
      ).toHaveLength(0);
      page.selectRoom({ name: 'db', shiftKey: false });
      expect(page.selectedNames()).toEqual([]);
      page.selectAllMine();
      expect(page.selectedNames()).toEqual(['api']);
      fixture.destroy();
    });

    it('shows one list and says nothing about ownership while acloud does not report who you are', async () => {
      const { root, fixture } = await open(
        [mine('api'), theirs('db'), listingToRoom({ Name: 'x' }, 'playhouse-a')],
        '',
      );
      expect(headings(root)).toEqual([]);
      expect(root.querySelector('li[app-playroom-colleague-row]')).toBeNull();
      expect(root.textContent).not.toContain('Yours');
      expect(root.textContent).not.toContain('Colleagues');
      expect(root.querySelectorAll('app-playroom-card')).toHaveLength(3);
      fixture.destroy();
    });

    it('leaves the Owner column out of Yours, and keeps it while the owner of a room is not known', async () => {
      const columns = (root: HTMLElement) =>
        [...root.querySelectorAll('.room-table th')].map((th) => th.textContent?.trim());
      TestBed.inject(UiSessionService).setPlayroomView('list');
      const known = await open([mine('api'), theirs('db')]);
      expect(columns(known.root)).toEqual(['Name', 'Status', 'Size', 'Actions']);
      expect(known.root.querySelector('.room-owner')).toBeNull();
      known.fixture.destroy();
      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [RoomsPageComponent],
        providers: [MessageService, provideRouter([])],
      }).compileComponents();
      TestBed.inject(UiSessionService).setPlayroomView('list');
      const unknown = await open([mine('api'), theirs('db')], '');
      expect(columns(unknown.root)).toEqual(['Name', 'Status', 'Owner', 'Size', 'Actions']);
      expect(unknown.root.querySelectorAll('.room-owner')).toHaveLength(2);
      unknown.fixture.destroy();
    });

    describe('Find mine in all playhouses', () => {
      const elsewhereRoom = (name: string): ListingDto => ({
        Name: name,
        Owner: 'developer@example.test',
        Status: 'Ready',
        Image: 'opencode',
      });

      const link = (root: HTMLElement) => root.querySelector<HTMLButtonElement>('.find-mine');

      it('is a link beside Yours and reads nothing until it is clicked', async () => {
        const listPlayhouses = vi
          .spyOn(wailsApi, 'listPlayhouses')
          .mockResolvedValue([{ Slug: 'playhouse-a' }, { Slug: 'playhouse-b' }] as never);
        const { root, fixture } = await open([mine('api')]);
        expect(link(root)?.textContent?.trim()).toBe('Find mine in all playhouses');
        expect(
          link(root)?.closest('.section-head')?.querySelector('#yours-heading'),
        ).not.toBeNull();
        expect(headings(root)).toEqual(['Yours 1']);
        expect(listPlayhouses).not.toHaveBeenCalled();
        expect(root.querySelector('.elsewhere')).toBeNull();
        fixture.destroy();
      });

      it('lists your rooms per playhouse, names one that cannot be read, and opens a room in its playhouse', async () => {
        vi.spyOn(wailsApi, 'listPlayhouses').mockResolvedValue([
          { Slug: 'playhouse-a' },
          { Slug: 'playhouse-b' },
          { Slug: 'playhouse-c' },
        ] as never);
        listPlayrooms.mockImplementation((input: { Playhouse?: string; Mine?: boolean }) => {
          if (input.Mine && input.Playhouse === 'playhouse-c')
            return Promise.reject(new Error('the playhouse is still provisioning'));
          if (input.Mine) return Promise.resolve([elsewhereRoom('lost-room')]);
          return Promise.resolve([]);
        });
        const choose = vi
          .spyOn(TestBed.inject(TerminalPlayhouseService), 'choose')
          .mockResolvedValue();
        const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
        const { root, fixture } = await open([mine('api')]);

        link(root)!.click();
        await vi.waitFor(() => expect(fixture.componentInstance.elsewhere.running()).toBe(false));
        fixture.detectChanges();

        const groups = [...root.querySelectorAll('.elsewhere-group')];
        expect(groups.map((group) => group.getAttribute('aria-label'))).toEqual([
          'playhouse-b',
          'playhouse-c',
        ]);
        expect(groups[0].textContent).toContain('lost-room');
        expect(groups[0].textContent).toContain('Ready');
        expect(groups[1].textContent).toContain('Could not read this playhouse');
        expect(groups[1].textContent).toContain('still provisioning');
        expect(root.querySelector('.elsewhere-summary')?.textContent).toContain(
          '1 could not be read',
        );

        root
          .querySelector<HTMLButtonElement>(
            'button[aria-label="Open playroom lost-room in playhouse playhouse-b"]',
          )!
          .click();
        expect(choose).toHaveBeenCalledWith('playhouse-b');
        expect(navigate).toHaveBeenCalledWith(['/rooms', 'lost-room']);
        fixture.destroy();
      });

      it('hides the results, and does not offer the search while acloud does not say who you are', async () => {
        vi.spyOn(wailsApi, 'listPlayhouses').mockResolvedValue([{ Slug: 'playhouse-b' }] as never);
        listPlayrooms.mockResolvedValue([]);
        const { root, fixture } = await open([mine('api')]);
        link(root)!.click();
        await vi.waitFor(() => expect(fixture.componentInstance.elsewhere.running()).toBe(false));
        fixture.detectChanges();
        expect(root.querySelector('.elsewhere-summary')?.textContent).toContain(
          'none of your playrooms are in them',
        );
        root.querySelector<HTMLButtonElement>('.elsewhere-hide')!.click();
        fixture.detectChanges();
        expect(root.querySelector('.elsewhere')).toBeNull();
        fixture.destroy();

        const unknown = await open([mine('api')], '');
        expect(link(unknown.root)).toBeNull();
        unknown.fixture.destroy();
      });
    });

    it('sets sort and layout from the View menu and offers Select playrooms there', async () => {
      const { root, fixture } = await open([mine('api'), mine('web')]);
      const page = fixture.componentInstance;
      const view = [
        ...root.querySelectorAll<HTMLButtonElement>('.page-header-actions button'),
      ].find((button) => button.textContent?.trim() === 'View')!;
      view.click();
      await fixture.whenStable();
      const choose = (name: string, value: string) =>
        document.body
          .querySelector<HTMLInputElement>(`input[name="${name}"][value="${value}"]`)!
          .click();
      choose('playroom-sort', 'status');
      choose('playroom-layout', 'list');
      expect(page.sort()).toBe('status');
      expect(page.playroomView()).toBe('list');
      document.body.querySelector<HTMLButtonElement>('.view-select-button')!.click();
      await fixture.whenStable();
      expect(page.selectMode()).toBe(true);
      expect(root.textContent).toContain('Done selecting');
      fixture.destroy();
    });
  });

  describe('Keep running in the list view', () => {
    const holdUntil = new Date(Date.now() + 60 * 60_000).toISOString();
    const supported: AcloudFeatureSupport = {
      Available: true,
      FirstVersion: '0.42.0-beta.3',
      Hint: '',
    };

    async function renderList(support: AcloudFeatureSupport | null) {
      const state = TestBed.inject(PlayroomStateService);
      state.selectPlayhouse('playhouse-a');
      vi.spyOn(TestBed.inject(AcloudSessionService), 'featureSupport').mockReturnValue(support);
      const fixture = TestBed.createComponent(RoomsPageComponent);
      await fixture.whenStable();
      state.setUser('developer@example.test');
      state.setRooms([
        listingToRoom(
          {
            Name: 'plain',
            Owner: 'developer@example.test',
            Status: 'Ready',
            Idle: { State: 'on', Timeout: '1h' },
          },
          'playhouse-a',
        ),
        listingToRoom(
          {
            Name: 'held',
            Owner: 'developer@example.test',
            Status: 'Ready',
            Idle: { State: 'on', Timeout: '1h', HoldUntil: holdUntil, StopsAt: holdUntil },
          },
          'playhouse-a',
        ),
        listingToRoom(
          { Name: 'asleep', Owner: 'developer@example.test', Status: 'Stopped' },
          'playhouse-a',
        ),
      ]);
      fixture.componentInstance.session.playroomView.set('list');
      await fixture.whenStable();
      fixture.detectChanges();
      return fixture;
    }

    const rowOf = (fixture: Awaited<ReturnType<typeof renderList>>, name: string) =>
      fixture.debugElement
        .queryAll(By.directive(PlayroomRowComponent))
        .find((debug) => debug.componentInstance.room.name === name)!
        .componentInstance as PlayroomRowComponent;

    const rowMenuLabels = (fixture: Awaited<ReturnType<typeof renderList>>, name: string) =>
      rowOf(fixture, name)
        .menuItems()
        .map((item) => item.label)
        .filter(Boolean);

    it('offers Keep running… on a running row and Stop keeping running while it is held', async () => {
      const fixture = await renderList(supported);
      expect(rowMenuLabels(fixture, 'plain')).toContain('Keep running…');
      expect(rowMenuLabels(fixture, 'plain')).not.toContain('Stop keeping running');
      expect(rowMenuLabels(fixture, 'held')).toEqual(
        expect.arrayContaining(['Keep running…', 'Stop keeping running']),
      );
      expect(rowMenuLabels(fixture, 'asleep')).not.toContain('Keep running…');
    });

    it('shows Keep running… disabled, with the acloud it needs, when acloud is too old', async () => {
      const fixture = await renderList({
        Available: false,
        FirstVersion: '0.42.0-beta.3',
        Hint: 'Needs acloud 0.42.0-beta.3',
      });
      const entry = rowOf(fixture, 'plain')
        .menuItems()
        .find((item) => item.label === 'Keep running…');
      expect(entry?.disabled).toBe(true);
      expect(entry?.['title']).toBe('Needs acloud 0.42.0-beta.3');
    });

    it('has no hold entries before the acloud features are known', async () => {
      const fixture = await renderList(null);
      expect(rowMenuLabels(fixture, 'plain')).not.toContain('Keep running…');
    });

    it('opens the hold dialog for the row and clears a hold through the same actions as cards', async () => {
      const fixture = await renderList(supported);
      const host = fixture.debugElement.query(By.directive(PlayroomActionsHostComponent))
        .componentInstance as PlayroomActionsHostComponent;
      const openHold = vi.spyOn(host, 'openHold');
      const hold = vi
        .spyOn(TestBed.inject(PlayroomLifecycleService), 'hold')
        .mockResolvedValue(true);

      rowOf(fixture, 'plain')
        .menuItems()
        .find((item) => item.label === 'Keep running…')
        ?.command?.({});
      expect(openHold).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ name: 'plain' }));

      rowOf(fixture, 'held')
        .menuItems()
        .find((item) => item.label === 'Stop keeping running')
        ?.command?.({});
      expect(hold).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ name: 'held' }),
        HOLD_OFF,
      );
    });
  });

  it('keeps filters, pins and selection across both views, and selects only your rooms', async () => {
    const state = TestBed.inject(PlayroomStateService);
    state.selectPlayhouse('playhouse-a');
    const fixture = TestBed.createComponent(RoomsPageComponent);
    await fixture.whenStable();
    state.setUser('developer@example.test');
    state.setRooms([
      listingToRoom(
        { Name: 'alpha', Owner: 'developer@example.test', Status: 'Ready' },
        'playhouse-a',
      ),
      listingToRoom(
        { Name: 'zeta', Owner: 'developer@example.test', Status: 'Ready' },
        'playhouse-a',
      ),
      listingToRoom(
        { Name: 'beta', Owner: 'developer@example.test', Status: 'Stopped' },
        'playhouse-a',
      ),
      listingToRoom({ Name: 'other', Owner: 'other@example.test', Status: 'Ready' }, 'playhouse-a'),
    ]);
    const page = fixture.componentInstance;
    state.togglePinned('playhouse-a', 'zeta');
    page.statusFilter.set('ready');
    page.selectRoom({ name: 'alpha', shiftKey: false });
    for (const view of ['grid', 'list'] as const) {
      page.session.setPlayroomView(view);
      fixture.detectChanges();
      const split = page.ownership();
      expect(split.known && [split.yours.length, split.colleagues.length]).toEqual([2, 1]);
      const names = [
        ...fixture.nativeElement.querySelectorAll(view === 'grid' ? '.card-name' : '.row-name'),
      ].map((element) => (element as HTMLElement).textContent?.trim().replace(/\.$/, ''));
      expect(names).toEqual(['zeta', 'alpha']);
      expect(
        fixture.nativeElement.querySelectorAll(
          view === 'grid' ? 'article.selected' : 'tr.selected',
        ),
      ).toHaveLength(1);
      expect(page.selectedNames()).toEqual(['alpha']);
    }
    page.query.set('nothing-like-this');
    const none = page.ownership();
    expect(none.known && [none.yours.length, none.colleagues.length]).toEqual([0, 0]);
    expect(page.selectedNames()).toEqual(['alpha']);
  });

  it('uses the displayed order of your rooms for Shift ranges and skips colleagues', async () => {
    const state = TestBed.inject(PlayroomStateService);
    state.selectPlayhouse('playhouse-a');
    const fixture = TestBed.createComponent(RoomsPageComponent);
    await fixture.whenStable();
    state.setUser('developer@example.test');
    state.setRooms(
      [
        ['alpha', 'developer@example.test'],
        ['bravo', 'other@example.test'],
        ['gamma', 'developer@example.test'],
        ['zeta', 'developer@example.test'],
      ].map(([name, owner]) =>
        listingToRoom({ Name: name, Owner: owner, Status: 'Ready' }, 'playhouse-a'),
      ),
    );
    const page = fixture.componentInstance;
    page.selectRoom({ name: 'alpha', shiftKey: false });
    page.selectRoom({ name: 'zeta', shiftKey: true });
    expect(page.selectedNames()).toEqual(['alpha', 'gamma', 'zeta']);
    state.selectPlayhouse('playhouse-b');
    await fixture.whenStable();
    expect(page.selectedNames()).toEqual([]);
    expect(page.playroomView()).toBe('grid');
  });

  describe('while the window is hidden', () => {
    let visibility: DocumentVisibilityState;
    const setWindowVisibility = (next: DocumentVisibilityState) => {
      visibility = next;
      document.dispatchEvent(new Event('visibilitychange'));
    };

    beforeEach(() => {
      visibility = 'visible';
      vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    });
    afterEach(() => vi.useRealTimers());

    it('stops the age and clock ticks and catches up from createdAt when shown again', async () => {
      const state = TestBed.inject(PlayroomStateService);
      state.selectPlayhouse('playhouse-a');
      const createdAt = new Date(Date.now() - 5 * 60000).toISOString();
      const listing = { Name: 'old', Status: 'Running', CreatedAt: createdAt };
      listPlayrooms.mockResolvedValue([listing]);
      const fixture = TestBed.createComponent(RoomsPageComponent);
      await fixture.whenStable();
      state.setRooms([listingToRoom(listing, 'playhouse-a')]);
      const before = state.rooms();
      expect(before[0].ageMin).toBe(5);

      setWindowVisibility('hidden');
      await vi.advanceTimersByTimeAsync(10 * 60000);
      expect(state.rooms()).toBe(before);

      setWindowVisibility('visible');
      expect(state.rooms()[0].ageMin).toBe(15);
      await vi.advanceTimersByTimeAsync(60000);
      expect(state.rooms()[0].ageMin).toBe(16);
      fixture.destroy();
    });

    it('keeps an unknown age unknown when shown again', async () => {
      const state = TestBed.inject(PlayroomStateService);
      state.selectPlayhouse('playhouse-a');
      const listing = { Name: 'undated', Status: 'Running' };
      listPlayrooms.mockResolvedValue([listing]);
      const fixture = TestBed.createComponent(RoomsPageComponent);
      await fixture.whenStable();
      state.setRooms([listingToRoom(listing, 'playhouse-a')]);

      setWindowVisibility('hidden');
      await vi.advanceTimersByTimeAsync(10 * 60000);
      setWindowVisibility('visible');
      await vi.advanceTimersByTimeAsync(60000);
      expect(state.rooms()[0].ageMin).toBeNull();
      fixture.destroy();
    });
  });
});
