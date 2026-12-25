import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { MessageService } from 'primeng/api';
import { dummyClusterDetails, dummyPlayhouses } from '../../../../core/dummy/fixtures';
import { PlayhouseJobsService } from '../../../../core/services/playhouse-jobs';
import { PlayroomStateService } from '../../../../core/services/playroom-state';
import { ScopeService } from '../../../../core/services/scope';
import { PlayhouseEntry, wailsApi } from '../../../../core/services/wails-api';
import { listingToRoom } from '../../../../shared/utils';
import { PlayhouseSelectPageComponent } from './playhouse-select';

describe('Playhouse versions', () => {
  beforeEach(async () => {
    vi.spyOn(wailsApi, 'listPlayhouses').mockResolvedValue([]);
    vi.spyOn(wailsApi, 'listClusterVersions').mockResolvedValue([]);
    vi.spyOn(wailsApi, 'listPlayrooms').mockResolvedValue([]);
    await TestBed.configureTestingModule({
      imports: [PlayhouseSelectPageComponent],
      providers: [MessageService, provideRouter([])],
    }).compileComponents();
  });

  afterEach(() => vi.restoreAllMocks());

  it('shows cluster transitions and keeps the listed status if a cluster read fails', async () => {
    const [running, provisioning] = dummyPlayhouses['development/platform'];
    vi.mocked(wailsApi.listPlayhouses).mockResolvedValue([running, provisioning]);
    vi.spyOn(wailsApi, 'getPlayhouseCluster').mockImplementation((identity) =>
      identity === provisioning.Identity
        ? Promise.resolve(dummyClusterDetails(provisioning))
        : Promise.reject(new Error('Cluster detail unavailable')),
    );
    const fixture = TestBed.createComponent(PlayhouseSelectPageComponent);
    fixture.detectChanges();

    await vi.waitFor(() => {
      expect(fixture.componentInstance.facts.status(provisioning)?.label).toBe('Provisioning');
    });
    expect(fixture.componentInstance.facts.status(running)?.label).toBe('Running');
    expect(wailsApi.getPlayhouseCluster).toHaveBeenCalledTimes(2);
  });

  async function renderVersions(
    LayoutStatus: string,
    LayoutVersion: number | null = 3,
    Version = '1.33.4',
  ) {
    TestBed.inject(PlayroomStateService).selectPlayhouse('playhouse-demo');
    const fixture = TestBed.createComponent(PlayhouseSelectPageComponent);
    await fixture.whenStable();
    const playhouse: PlayhouseEntry = {
      Slug: 'playhouse-demo',
      Identity: 'demo',
      Region: 'eu',
      Status: 'ready',
      LayoutStatus,
      LayoutVersion,
      Version,
      Organisation: '',
      Environment: '',
      Context: '',
      CloudAccount: '',
      HTTPProxySupport: 'unknown',
      IdleStopSupport: 'unknown',
    };
    fixture.componentInstance.playhouses.set([playhouse]);
    fixture.detectChanges();
    return fixture;
  }

  it.each([
    ['current', null, false],
    ['outdated', 'Layout update available', true],
    ['newer', 'Needs newer acloud', false],
    ['unknown', null, false],
  ] as const)(
    'says what is up with a %s layout in a line under the row',
    async (status, title, actionable) => {
      const fixture = await renderVersions(status);
      const root = fixture.nativeElement as HTMLElement;
      const note = root.querySelector('.layout-row');
      expect(root.querySelector('td.col-version')?.textContent).toContain('1.33.4');
      if (!title) {
        expect(note).toBeNull();
        return;
      }
      expect(note?.textContent).toContain(title);
      const button = note!.querySelector('button');
      expect(!!button).toBe(actionable);
      if (actionable) {
        const openUpdate = vi
          .spyOn(fixture.componentInstance, 'askUpdate')
          .mockImplementation(() => {});
        expect(button!.textContent).toContain('Bring up to date');
        button!.click();
        expect(openUpdate).toHaveBeenCalledWith(
          expect.objectContaining({ Slug: 'playhouse-demo' }),
          expect.any(MouseEvent),
        );
      }
    },
  );

  it('names the playhouse in use and offers to open its playrooms, the others to use', async () => {
    const fixture = await renderVersions('current', 5);
    const base = fixture.componentInstance.playhouses()[0];
    fixture.componentInstance.playhouses.set([
      { ...base, Identity: 'a', Slug: 'one', Environment: 'development', CloudAccount: 'Demo' },
      { ...base, Identity: 'b', Slug: 'two', Environment: 'development', CloudAccount: 'Demo' },
    ]);
    TestBed.inject(PlayroomStateService).selectPlayhouse('one');
    fixture.detectChanges();
    const rows = [...fixture.nativeElement.querySelectorAll('tr.playhouse-row')] as HTMLElement[];
    expect(rows[0].querySelector('.slug-scope')?.textContent).toBe(
      'In use now · development · Demo · eu',
    );
    expect(rows[1].querySelector('.slug-scope')?.textContent).toBe('development · Demo · eu');
    expect(rows[0].querySelector('[aria-label="Open playrooms of one"]')).not.toBeNull();
    expect(rows[0].querySelector('[aria-label="Use playhouse one"]')).toBeNull();
    expect(rows[1].querySelector('[aria-label="Use playhouse two"]')).not.toBeNull();
    expect(rows[1].querySelector('[aria-label="Edit playhouse two"]')).not.toBeNull();
  });

  it('shows each playhouse environment and cloud account and selects the one in its own environment', async () => {
    const fixture = await renderVersions('current', 5);
    const base = fixture.componentInstance.playhouses()[0];
    fixture.componentInstance.playhouses.set([
      { ...base, Identity: 'a', Environment: 'production', CloudAccount: 'Hetzner prod (hetzner)' },
      { ...base, Identity: 'b', Environment: 'staging', CloudAccount: 'hetzner' },
    ]);
    TestBed.inject(PlayroomStateService).selectPlayhouse('staging/playhouse-demo');
    fixture.detectChanges();

    const rows = [...fixture.nativeElement.querySelectorAll('tr.playhouse-row')] as HTMLElement[];
    expect(rows[0].querySelector('.slug-scope')?.textContent).toContain(
      'production · Hetzner prod (hetzner)',
    );
    expect(rows[1].querySelector('.slug-scope')?.textContent).toContain('staging · hetzner');
    expect(rows[0].classList).not.toContain('selected-row');
    expect(rows[1].classList).toContain('selected-row');
  });

  describe('requested resources', () => {
    const rooms = () => [
      listingToRoom({ Name: 'mine', Owner: 'me@example.test', CPURequest: '1' }, 'playhouse-demo'),
      listingToRoom(
        { Name: 'theirs', Owner: 'sam@example.test', CPURequest: '2' },
        'playhouse-demo',
      ),
    ];

    it('sits under the room count of the playhouse in use once its rooms are read', async () => {
      const fixture = await renderVersions('current');
      const state = TestBed.inject(PlayroomStateService);
      const root = fixture.nativeElement as HTMLElement;
      expect(root.querySelector('.requested-totals')).toBeNull();
      state.setUser('me@example.test');
      state.setRooms(rooms());
      state.markRoomsLoaded('playhouse-demo');
      fixture.detectChanges();
      const totals = root.querySelectorAll('.requested-totals');
      expect(totals.length).toBeGreaterThan(0);
      expect(totals[0].textContent).toContain('3 CPU');
      const details = fixture.componentInstance.requestedTotals(
        fixture.componentInstance.playhouses()[0],
      )!.details;
      expect(details.find((line) => line.startsWith('Yours:'))).toContain('1 CPU');
    });

    it('is not shown for a playhouse that is not in use, and never as zero before the read', async () => {
      const fixture = await renderVersions('current');
      const state = TestBed.inject(PlayroomStateService);
      const base = fixture.componentInstance.playhouses()[0];
      state.setRooms(rooms());
      expect(
        fixture.componentInstance.requestedTotals({ ...base, Slug: 'another', Identity: 'x' }),
      ).toBeNull();
      state.selectPlayhouse('playhouse-other');
      expect(fixture.componentInstance.requestedTotals(base)).toBeNull();
    });
  });

  it('links the missing-playhouse hint to the context and organisation switchers', async () => {
    const fixture = await renderVersions('current', 5);
    const root = fixture.nativeElement as HTMLElement;
    const hint = root.querySelector('.select-footer-hint')!;
    expect(hint.textContent).toContain(
      'Don’t see your playhouse? It may be in another organisation or context.',
    );
    expect(hint.textContent).not.toContain('context list');
    const button = (label: string) =>
      [...hint.querySelectorAll('button')].find((element) => element.textContent?.includes(label))!;

    button('Switch organisation').click();
    expect(fixture.componentInstance.showPlayhouseChooser).toBe(true);
    expect(fixture.componentInstance.playhouseChooserField).toBe('organisation');

    fixture.componentInstance.showPlayhouseChooser = false;
    button('Switch context').click();
    expect(fixture.componentInstance.showPlayhouseChooser).toBe(true);
    expect(fixture.componentInstance.playhouseChooserField).toBe('context');
  });

  it('shows no environment line when acloud did not report one, only where it runs', async () => {
    const fixture = await renderVersions('current', 5);
    expect(fixture.nativeElement.querySelector('.slug-scope')?.textContent).toBe('In use now · eu');
  });

  it('shows a dash for versions and room counts that are not reported', async () => {
    const fixture = await renderVersions('unknown', null, '');
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('td.col-version')?.textContent?.trim()).toBe('-');
    expect(root.querySelector('td.col-rooms')?.textContent?.trim()).toBe('-');
    expect(root.textContent).not.toContain('Kubernetes v0');
  });

  it('keeps setup resume available instead of offering an ordinary layout update', async () => {
    const jobs = TestBed.inject(PlayhouseJobsService);
    vi.spyOn(jobs, 'canResume').mockReturnValue(true);
    const resume = vi.spyOn(jobs, 'resume').mockImplementation(() => {});
    const fixture = await renderVersions('outdated');
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.layout-row')).toBeNull();
    root
      .querySelector<HTMLButtonElement>('[aria-label="Resume the setup of playhouse-demo"]')!
      .click();
    expect(resume).toHaveBeenCalledWith('playhouse-demo');
  });
});

describe('No playhouses in the organisation', () => {
  beforeEach(async () => {
    vi.spyOn(wailsApi, 'listPlayhouses').mockResolvedValue([]);
    vi.spyOn(wailsApi, 'getCurrentContext').mockResolvedValue('development');
    vi.spyOn(wailsApi, 'getCurrentOrganisation').mockResolvedValue('new-team');
    vi.spyOn(wailsApi, 'listContexts').mockResolvedValue([]);
    vi.spyOn(wailsApi, 'listOrganisations').mockResolvedValue([]);
    await TestBed.configureTestingModule({
      imports: [PlayhouseSelectPageComponent],
      providers: [MessageService, provideRouter([])],
    }).compileComponents();
  });

  afterEach(() => vi.restoreAllMocks());

  async function renderEmptyOrganisation() {
    await TestBed.inject(ScopeService).loadContextAndOrganisation();
    const fixture = TestBed.createComponent(PlayhouseSelectPageComponent);
    await fixture.whenStable();
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const button = (label: string) =>
      [...root.querySelectorAll('button')].find((element) => element.textContent?.includes(label))!;
    return { fixture, root, button };
  }

  it('says the organisation has none and offers to create one or switch', async () => {
    const { fixture, root, button } = await renderEmptyOrganisation();
    expect(root.querySelector('.empty-state-title')?.textContent).toContain(
      'No playhouses in new-team',
    );

    button('Create a playhouse').click();
    expect(fixture.componentInstance.showCreate).toBe(true);

    button('Switch organisation').click();
    expect(fixture.componentInstance.showPlayhouseChooser).toBe(true);
    expect(fixture.componentInstance.playhouseChooserField).toBe('organisation');

    fixture.componentInstance.showPlayhouseChooser = false;
    button('Switch context').click();
    expect(fixture.componentInstance.showPlayhouseChooser).toBe(true);
    expect(fixture.componentInstance.playhouseChooserField).toBe('context');
  });
});

describe('Playhouse read failures', () => {
  const playhouses = dummyPlayhouses['development/platform'].slice(0, 1);

  beforeEach(async () => {
    vi.spyOn(wailsApi, 'listPlayhouses').mockResolvedValue(playhouses);
    vi.spyOn(wailsApi, 'listClusterVersions').mockResolvedValue([]);
    vi.spyOn(wailsApi, 'getPlayhouseCluster').mockResolvedValue(dummyClusterDetails(playhouses[0]));
    await TestBed.configureTestingModule({
      imports: [PlayhouseSelectPageComponent],
      providers: [MessageService, provideRouter([])],
    }).compileComponents();
  });

  afterEach(() => vi.restoreAllMocks());

  async function renderList() {
    const fixture = TestBed.createComponent(PlayhouseSelectPageComponent);
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  it('keeps the rows and shows the problem, remedy and fix after a background failure', async () => {
    TestBed.inject(PlayroomStateService).selectPlayhouse(playhouses[0].Slug);
    const fixture = await renderList();
    const root = fixture.nativeElement as HTMLElement;
    const row = root.querySelector('.ph-table tbody tr');
    vi.mocked(wailsApi.listPlayhouses).mockRejectedValueOnce(
      new Error('ensure local kubeconfig: session not active\nsign in again.'),
    );

    await fixture.componentInstance.refreshPlayhouses(true);
    fixture.detectChanges();

    expect(root.querySelector('.ph-table tbody tr')).toBe(row);
    expect(root.querySelector('.state-center')).toBeNull();
    const banner = root.querySelector('[role="alert"]')!;
    expect(banner.textContent).toContain('Ensure local kubeconfig: session not active');
    expect(banner.textContent).toContain('Sign in again.');
    expect(banner.textContent).toContain('Sign in to the playhouse again');
    expect(banner.textContent).toContain('may be out of date');
  });

  it('keeps the centred error state when the first read fails', async () => {
    vi.mocked(wailsApi.listPlayhouses).mockRejectedValue(new Error('Server unavailable'));
    const fixture = await renderList();
    const root = fixture.nativeElement as HTMLElement;

    expect(fixture.componentInstance.loaded()).toBe(false);
    expect(root.querySelector('.state-center')?.textContent).toContain('Server unavailable');
    expect(root.querySelector('.ph-table')).toBeNull();
    expect(root.querySelector('[role="alert"]')).toBeNull();
  });

  it('keeps the banner until Retry succeeds and then clears it', async () => {
    const fixture = await renderList();
    const root = fixture.nativeElement as HTMLElement;
    vi.mocked(wailsApi.listPlayhouses).mockRejectedValueOnce(new Error('Server unavailable'));
    await fixture.componentInstance.refreshPlayhouses(true);
    fixture.detectChanges();
    let finishRead!: (entries: PlayhouseEntry[]) => void;
    vi.mocked(wailsApi.listPlayhouses).mockImplementationOnce(
      () => new Promise((resolve) => (finishRead = resolve)),
    );

    root.querySelector<HTMLButtonElement>('[role="alert"] button')!.click();
    fixture.detectChanges();
    expect(root.querySelector('[role="alert"]')).not.toBeNull();
    expect(fixture.componentInstance.refreshing()).toBe(true);
    finishRead(playhouses);
    await vi.waitFor(() => expect(fixture.componentInstance.failure()).toBeNull());
    await fixture.whenStable();
    fixture.detectChanges();

    expect(root.querySelector('[role="alert"]')).toBeNull();
    expect(fixture.componentInstance.failureFix()).toBeUndefined();
    expect(root.querySelector('.ph-table tbody tr')).not.toBeNull();
  });

  it('retains a successfully loaded empty list after a refresh fails', async () => {
    vi.mocked(wailsApi.listPlayhouses).mockResolvedValue([]);
    const fixture = await renderList();
    vi.mocked(wailsApi.listPlayhouses).mockRejectedValueOnce(new Error('Server unavailable'));

    await fixture.componentInstance.refreshPlayhouses(true);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;

    expect(root.querySelector('[role="alert"]')).not.toBeNull();
    expect(root.querySelector('.empty-state')).not.toBeNull();
    expect(root.querySelector('.state-center')).toBeNull();
  });

  it('serializes reads and queues a user refresh without spinning during a background read', async () => {
    const fixture = await renderList();
    const page = fixture.componentInstance;
    vi.mocked(wailsApi.listPlayhouses).mockClear();
    let finishRead!: (entries: PlayhouseEntry[]) => void;
    vi.mocked(wailsApi.listPlayhouses).mockImplementationOnce(
      () => new Promise((resolve) => (finishRead = resolve)),
    );
    const backgroundRead = page.refreshPlayhouses(true);
    fixture.detectChanges();
    expect(page.refreshing()).toBe(false);
    expect(fixture.nativeElement.querySelector('.page-header .p-button-loading-icon')).toBeNull();

    await page.refreshPlayhouses(true);
    await page.refreshPlayhouses();
    expect(wailsApi.listPlayhouses).toHaveBeenCalledTimes(1);
    finishRead(playhouses);
    await backgroundRead;
    expect(wailsApi.listPlayhouses).toHaveBeenCalledTimes(2);
    expect(page.refreshing()).toBe(false);
  });

  it('discards the previous list when a read in a new scope fails', async () => {
    const fixture = await renderList();
    vi.mocked(wailsApi.listPlayhouses).mockRejectedValue(new Error('New scope unavailable'));

    TestBed.inject(PlayroomStateService).noteScopeChange();
    await fixture.whenStable();
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;

    expect(fixture.componentInstance.loaded()).toBe(false);
    expect(root.querySelector('.ph-table')).toBeNull();
    expect(root.querySelector('.state-center')?.textContent).toContain('New scope unavailable');
  });
});

describe('Update playhouse link from an idle stop hint', () => {
  const [, layoutFive] = dummyPlayhouses['development/product'];
  const queryParams = new BehaviorSubject(convertToParamMap({}));

  async function render(identity: string | null) {
    queryParams.next(convertToParamMap(identity ? { 'update-playhouse': identity } : {}));
    vi.spyOn(wailsApi, 'listPlayhouses').mockResolvedValue([layoutFive]);
    vi.spyOn(wailsApi, 'listClusterVersions').mockResolvedValue([]);
    vi.spyOn(wailsApi, 'listPlayrooms').mockResolvedValue([]);
    await TestBed.configureTestingModule({
      imports: [PlayhouseSelectPageComponent],
      providers: [
        MessageService,
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { queryParamMap: queryParams } },
      ],
    }).compileComponents();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(PlayhouseSelectPageComponent);
    fixture.detectChanges();
    await vi.waitFor(() => expect(fixture.componentInstance.loaded()).toBe(true));
    fixture.detectChanges();
    return { component: fixture.componentInstance, navigate };
  }

  afterEach(() => vi.restoreAllMocks());

  it('opens the edit drawer for the playhouse the link names and clears the link', async () => {
    const { component, navigate } = await render(layoutFive.Identity);
    expect(component.showUpdate).toBe(true);
    expect(component.updateTarget?.Slug).toBe(layoutFive.Slug);
    expect(navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({ queryParams: { 'update-playhouse': null } }),
    );
  });

  it('opens nothing for a playhouse that is not listed', async () => {
    const { component, navigate } = await render('demo-not-listed');
    expect(component.showUpdate).toBe(false);
    expect(navigate).toHaveBeenCalled();
  });

  it('does nothing without the link', async () => {
    const { component, navigate } = await render(null);
    expect(component.showUpdate).toBe(false);
    expect(navigate).not.toHaveBeenCalled();
  });
});
