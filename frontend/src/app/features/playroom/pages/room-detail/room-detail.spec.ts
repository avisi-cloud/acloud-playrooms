import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';
import { BehaviorSubject, of } from 'rxjs';
import { By } from '@angular/platform-browser';
import { PlayroomActionsHostComponent } from '../../../../shared/components';
import { CliConsoleService } from '../../../../core/services/cli-console';
import { AcloudSessionService } from '../../../../core/services/acloud-session';
import { PlayroomConnectService } from '../../../../core/services/playroom-connect';
import { PlayroomLifecycleService } from '../../../../core/services/playroom-lifecycle';
import { ToastService } from '../../../../core/services/toast';
import { PlayroomStateService } from '../../../../core/services/playroom-state';
import { T3CodePathStatus, wailsApi } from '../../../../core/services/wails-api';
import { ListingDto } from '../../../../shared/models';
import { RoomDetailPageComponent } from './room-detail';

describe('Playroom details', () => {
  const listing: ListingDto = {
    Name: 'demo',
    Owner: 'sam@example.test',
    Status: 'Ready',
    CreatedAt: '2026-10-23T09:00:00Z',
    SSHHost: 'demo.example.test',
    Image: 'opencode',
    CPURequest: '250m',
    CPULimit: '4',
    MemRequest: '2Gi',
    MemLimit: '2Gi',
    DiskSize: '20Gi',
    DiskType: 'ephemeral',
    System: 'read-only',
    CapabilityProfile: 'minimal',
    CapabilityAdditions: ['NET_RAW'],
    Ports: [
      { Port: 80, TargetPort: 8080 },
      { Port: 3000, TargetPort: 3000 },
    ],
  };
  const missingT3Code: T3CodePathStatus = {
    Path: '',
    Source: 'none',
    Found: false,
    Version: '',
    Message: 'T3 Code is optional.',
    ConfiguredPath: '',
    IsApplication: false,
  };

  beforeEach(async () => {
    localStorage.clear();
    vi.spyOn(wailsApi, 'listPlayrooms').mockResolvedValue([]);
    vi.spyOn(wailsApi, 'getT3CodePathStatus').mockResolvedValue(missingT3Code);
    vi.spyOn(wailsApi, 'previewConnectPlayroom').mockResolvedValue([
      'acloud',
      'playroom',
      'connect',
      'demo',
      '--playhouse',
      'ph',
      '--forward-agent=false',
    ]);
    await TestBed.configureTestingModule({
      imports: [RoomDetailPageComponent],
      providers: [
        MessageService,
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(convertToParamMap({ name: 'demo' })),
            queryParamMap: of(convertToParamMap({})),
          },
        },
      ],
    }).compileComponents();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  async function render(overrides: Partial<ListingDto> = {}) {
    vi.mocked(wailsApi.listPlayrooms).mockResolvedValue([{ ...listing, ...overrides }]);
    const state = TestBed.inject(PlayroomStateService);
    state.selectPlayhouse('ph');
    const fixture = TestBed.createComponent(RoomDetailPageComponent);
    await fixture.whenStable();
    await vi.waitFor(() => expect(fixture.componentInstance.refreshing).toBe(false));
    fixture.detectChanges();
    return fixture;
  }

  function chooseMenuItem(fixture: ComponentFixture<RoomDetailPageComponent>, label: string) {
    fixture.componentInstance
      .moreMenuItems()
      .find((entry) => entry.label === label)
      ?.command?.({});
  }

  it('shows and copies the bare SSH alias when T3 Code is found', async () => {
    vi.mocked(wailsApi.getT3CodePathStatus).mockResolvedValue({
      ...missingT3Code,
      Path: '/Applications/T3 Code (Beta).app',
      Source: 'known-location',
      Found: true,
      IsApplication: true,
    });
    const copy = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { userAgent: navigator.userAgent, clipboard: { writeText: copy } });
    try {
      const fixture = await render();
      const root = fixture.nativeElement as HTMLElement;
      const terminal = root.querySelector('[aria-labelledby="terminal-title"]');
      expect(terminal?.querySelector('.t3-code-row code')?.textContent).toBe('playroom-demo');
      terminal?.querySelector<HTMLButtonElement>('[aria-label="Copy T3 Code SSH alias"]')?.click();
      expect(copy).toHaveBeenCalledExactlyOnceWith('playroom-demo');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('hides the T3 Code row when the saved path is unavailable', async () => {
    const path = '/missing/T3 Code.app';
    vi.mocked(wailsApi.getT3CodePathStatus).mockResolvedValue({
      ...missingT3Code,
      Path: path,
      Source: 'configured',
      ConfiguredPath: path,
    });
    const fixture = await render();
    expect(fixture.nativeElement.querySelector('.t3-code-row')).toBeNull();
  });

  it('keeps room details usable when the T3 Code check fails', async () => {
    vi.mocked(wailsApi.getT3CodePathStatus).mockRejectedValue(new Error('Status unavailable'));
    const fixture = await render();
    expect(fixture.nativeElement.querySelector('.t3-code-row')).toBeNull();
    expect(fixture.nativeElement.querySelector('#terminal-title')?.textContent).toBe(
      'From your own terminal',
    );
  });

  it('copies a link from the more menu and confirms it with a toast', async () => {
    const copy = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { userAgent: navigator.userAgent, clipboard: { writeText: copy } });
    try {
      const fixture = await render();
      const toast = vi.spyOn(TestBed.inject(ToastService), 'toast');
      chooseMenuItem(fixture, 'Copy link');
      await vi.waitFor(() => expect(toast).toHaveBeenCalledWith('Copied the link to demo', 'ok'));
      expect(copy).toHaveBeenCalledWith('acloud-playrooms://rooms/ph/demo');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('keeps copying available while an operation runs and disables the other menu items', async () => {
    vi.spyOn(TestBed.inject(PlayroomLifecycleService), 'pendingOperation').mockReturnValue(
      'Stopping',
    );
    const copy = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { userAgent: navigator.userAgent, clipboard: { writeText: copy } });
    try {
      const fixture = await render();
      const more = fixture.nativeElement.querySelector(
        'button[aria-label="More actions for playroom demo"]',
      ) as HTMLButtonElement;
      expect(more.disabled).toBe(false);
      const items = fixture.componentInstance.moreMenuItems();
      expect(items.map((item) => (item.separator ? '---' : item.label))).toEqual([
        'Copy link',
        'Copy details',
        '---',
        'Create similar',
        'Delete playroom',
      ]);
      expect(items.filter((item) => item.disabled).map((item) => item.label)).toEqual([
        'Create similar',
        'Delete playroom',
      ]);
      chooseMenuItem(fixture, 'Copy link');
      await vi.waitFor(() => expect(copy).toHaveBeenCalledWith('acloud-playrooms://rooms/ph/demo'));
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('reports a failed copy instead of confirming it', async () => {
    const copy = vi.fn().mockRejectedValue(new Error('denied'));
    vi.stubGlobal('navigator', { userAgent: navigator.userAgent, clipboard: { writeText: copy } });
    try {
      const fixture = await render();
      const notify = TestBed.inject(ToastService);
      const toast = vi.spyOn(notify, 'toast');
      const failure = vi.spyOn(notify, 'failure');
      chooseMenuItem(fixture, 'Copy link');
      await vi.waitFor(() =>
        expect(failure).toHaveBeenCalledWith('Could not copy link', expect.anything()),
      );
      expect(toast).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('opens Connect once after the room loads and waits for user confirmation', async () => {
    const query = new BehaviorSubject(convertToParamMap({ connect: '1' }));
    TestBed.overrideProvider(ActivatedRoute, {
      useValue: {
        paramMap: of(convertToParamMap({ name: 'demo' })),
        queryParamMap: query,
      },
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const connect = vi.spyOn(wailsApi, 'connectPlayroom');
    const fixture = await render();
    const host = fixture.debugElement.query(By.directive(PlayroomActionsHostComponent))
      .componentInstance as PlayroomActionsHostComponent;
    expect(host.showConnect).toBe(true);
    expect(host.room?.name).toBe('demo');
    expect(connect).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({ queryParams: { connect: null }, replaceUrl: true }),
    );
    host.close();
    fixture.detectChanges();
    expect(host.showConnect).toBe(false);
    query.next(convertToParamMap({ connect: '1' }));
    await fixture.whenStable();
    expect(host.showConnect).toBe(true);
    expect(connect).not.toHaveBeenCalled();
  });

  it('opens Create similar once after the room loads, then clears the request', async () => {
    TestBed.overrideProvider(ActivatedRoute, {
      useValue: {
        paramMap: of(convertToParamMap({ name: 'demo' })),
        queryParamMap: of(convertToParamMap({ 'create-similar': '1' })),
      },
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = await render();
    const host = fixture.debugElement.query(By.directive(PlayroomActionsHostComponent))
      .componentInstance as PlayroomActionsHostComponent;
    expect(host.showCreateSimilar).toBe(true);
    expect(host.room?.name).toBe('demo');
    expect(navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({ queryParams: { 'create-similar': null }, replaceUrl: true }),
    );
  });

  it('clears a Connect request for a missing room without opening a dialog', async () => {
    TestBed.overrideProvider(ActivatedRoute, {
      useValue: {
        paramMap: of(convertToParamMap({ name: 'missing' })),
        queryParamMap: of(convertToParamMap({ connect: '1' })),
      },
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    TestBed.inject(PlayroomStateService).selectPlayhouse('ph');
    const fixture = TestBed.createComponent(RoomDetailPageComponent);
    await fixture.whenStable();
    await vi.waitFor(() => expect(fixture.componentInstance.refreshing).toBe(false));
    fixture.detectChanges();
    const host = fixture.debugElement.query(By.directive(PlayroomActionsHostComponent))
      .componentInstance as PlayroomActionsHostComponent;
    expect(host.showConnect).toBe(false);
    expect(fixture.nativeElement.textContent).toContain('Playroom not found');
    expect(navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({ queryParams: { connect: null } }),
    );
  });

  it('puts the status next to the name and the image, owner and age on one line, with no breadcrumb', async () => {
    const fixture = await render({
      CreatedAt: new Date(Date.now() - 3.5 * 60 * 60 * 1000).toISOString(),
      DiskType: 'persistent',
    });
    const header = (fixture.nativeElement as HTMLElement).querySelector('header');
    expect(header?.querySelector('nav')).toBeNull();
    expect(header?.textContent).not.toContain('ph');
    expect(header?.querySelector('.detail-title-row app-playroom-status-chip')).not.toBeNull();
    expect(header?.querySelector('.page-header-sub')?.textContent?.trim()).toBe(
      'opencode · sam · 3h',
    );
    expect(
      header?.querySelector('button[aria-label="Playrooms"], .page-back-btn')?.textContent?.trim(),
    ).toBe('Playrooms');
    fixture.destroy();
  });

  it('says yours for your own room, and leaves the owner out of About', async () => {
    TestBed.inject(PlayroomStateService).setUser('sam@example.test');
    const fixture = await render({ DiskType: 'persistent' });
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.page-header-sub')?.textContent).toContain('opencode · yours ·');
    expect(rowValue(fixture, 'Owner')).toBeUndefined();
    TestBed.inject(PlayroomStateService).setUser('alex@example.test');
    fixture.detectChanges();
    expect(root.querySelector('.page-header-sub')?.textContent).toContain('opencode · sam ·');
    expect(rowValue(fixture, 'Owner')).toBe('sam@example.test');
    fixture.destroy();
  });

  it.each([
    ['Ready', 'Ready', 'ok', 'pi-check-circle'],
    ['ImagePullBackOff', 'Failed', 'bad', 'pi-exclamation-triangle'],
    ['Pending', 'Creating', 'busy', 'pi-spinner'],
    ['Stopped', 'Stopped', 'idle', 'pi-pause-circle'],
  ] as const)('shows the shared status chip for %s', async (Status, label, tone, icon) => {
    const fixture = await render({ Status });
    const chip = (fixture.nativeElement as HTMLElement).querySelector(
      'header app-playroom-status-chip .status-chip',
    );
    expect(chip?.textContent?.trim()).toBe(label);
    expect(chip?.classList.contains(tone)).toBe(true);
    expect(chip?.querySelector(`i.${icon}[aria-hidden="true"]`)).not.toBeNull();
  });

  it('shows the actions and the usage first, then the ports, the terminal and About', async () => {
    const fixture = await render();
    const root = fixture.nativeElement as HTMLElement;
    expect(
      [...root.querySelectorAll('.section-title')].map((heading) => heading.textContent?.trim()),
    ).toEqual(['In your browser', 'From your own terminal', 'About']);
    const order = [
      '.actions-row',
      '.resource-tiles',
      '#browser-title',
      '#terminal-title',
      '#about-title',
    ].map((selector) => root.querySelector(selector)!);
    order.slice(1).forEach((element, index) => {
      expect(
        order[index].compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });
    expect(
      [...root.querySelectorAll('.actions-row button')].map(
        (button) => button.textContent?.trim() || button.getAttribute('aria-label'),
      ),
    ).toEqual(['Connect', 'More ways to connect', 'Open in editor', 'Edit', 'Stop']);
    expect(root.querySelectorAll('.port-button')).toHaveLength(2);
    expect(root.querySelector('.port-button')?.textContent).toContain('80');
    expect(root.querySelector('time')?.getAttribute('datetime')).toBe('2026-10-23T09:00:00.000Z');
    expect(root.querySelector('.storage-warning')?.textContent).toContain(
      'wiped whenever this playroom restarts',
    );
    const terminal = root.querySelector('[aria-labelledby="terminal-title"]')!;
    expect(terminal.textContent).toContain('ssh playroom-demo');
    expect(terminal.textContent).toContain('Works after the first Connect or Open.');
    expect(terminal.textContent).toContain('demo.example.test');
    expect(terminal.textContent).toContain('--forward-agent=false');
  });

  it('says what the connection type is and how SSH reaches the room', async () => {
    const fixture = await render({ SSHHost: 'demo.example.ts.net' });
    const terminal = fixture.nativeElement.querySelector('[aria-labelledby="terminal-title"]');
    expect(terminal.textContent).toContain('Tailscale');
    expect(terminal.textContent).toContain('address on your tailnet');
  });

  it('shows no browser or terminal card, and no hold, on a failed room', async () => {
    TestBed.inject(AcloudSessionService);
    vi.spyOn(TestBed.inject(AcloudSessionService), 'featureSupport').mockReturnValue({
      Available: true,
      FirstVersion: '0.42.0-beta.3',
      Hint: '',
    });
    const fixture = await render({
      Status: 'ImagePullBackOff',
      Idle: { State: 'on', Timeout: '1h' },
    });
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('#browser-title')).toBeNull();
    expect(root.querySelector('#terminal-title')).toBeNull();
    expect(root.querySelector('app-room-keep-running button')).toBeNull();
    expect(root.querySelector('#about-title')).not.toBeNull();
  });

  it.each([
    ['Ready', ['0.12 / 4 cores', 'Not reported', '3.2 / 20 GiB']],
    ['Stopped', ['Not reported', 'Not reported', 'Not reported']],
  ] as const)('shows CPU, memory and home-folder usage for a %s room', async (Status, expected) => {
    const fixture = await render({ Status, CPUUsed: '120m', MemUsed: '', DiskUsed: '3.2Gi' });
    fixture.componentInstance.showUnreported.set(true);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const usage = [...root.querySelectorAll('.resource-tile .resource-value')].map((value) =>
      value.textContent?.trim(),
    );
    expect(usage).toEqual(expected);
  });

  it.each([
    ['0', '4', '0 / 4 cores', '0'],
    ['8', '4', '8 / 4 cores', '100'],
    ['', '4', 'Not reported', null],
    ['broken', '4', 'Not reported', null],
    ['1', 'none', '1 cores', null],
    ['1', '0', '1 / 0 cores', null],
  ])('draws CPU usage %s with limit %s honestly', async (CPUUsed, CPULimit, text, percent) => {
    const fixture = await render({ CPUUsed, CPULimit });
    const tile = fixture.nativeElement.querySelector('.resource-tile') as HTMLElement;
    expect(tile.querySelector('.resource-value')?.textContent?.trim()).toBe(text);
    const meter = tile.querySelector('[role="meter"]');
    expect(meter?.getAttribute('aria-valuenow') ?? null).toBe(percent);
    if (meter) {
      expect(meter.getAttribute('aria-label')).toBe('CPU used');
      expect(meter.getAttribute('aria-valuetext')).toBe(text);
    }
  });

  it('shows an Idle stop section with the timeout, the last activity and the hold', async () => {
    const minute = 60_000;
    const holdUntil = new Date(Date.now() + 120 * minute).toISOString();
    const fixture = await render({
      Idle: {
        State: 'on',
        Timeout: '2h',
        LastActivity: new Date(Date.now() - 12 * minute).toISOString(),
        LastReason: 'ssh',
        HoldUntil: holdUntil,
        StopsAt: holdUntil,
      },
    });
    const section = [...fixture.nativeElement.querySelectorAll('.list-section')].find(
      (candidate) => candidate.querySelector('.section-title')?.textContent === 'Idle stop',
    );
    const rows = [...section.querySelectorAll('.list-row')].map((row) => [
      row.querySelector('span')?.textContent,
      row.querySelector('strong')?.textContent,
    ]);
    expect(rows).toEqual([
      ['Idle stop', 'Stops after 2h without activity'],
      ['Last activity', '12m ago, SSH'],
      ['Kept running until', expect.stringMatching(/^\d\d:\d\d/)],
    ]);
  });

  it('shows no Idle stop section for an acloud that reports no idle stop', async () => {
    const fixture = await render();
    const titles = [...fixture.nativeElement.querySelectorAll('.section-title')].map(
      (title) => title.textContent,
    );
    expect(titles).not.toContain('Idle stop');
  });

  it('says a room was stopped for being idle in the status chip and the details', async () => {
    const stoppedAt = new Date(2026, 11, 24, 2, 13).toISOString();
    const fixture = await render({
      Status: 'Stopped',
      SSHHost: '',
      Idle: { State: 'on', Timeout: '1h', StoppedAt: stoppedAt },
    });
    const text = (fixture.nativeElement as HTMLElement).textContent?.replace(/\s+/g, ' ');
    expect(text).toContain('Stopped (idle)');
    expect(text).toContain('Stopped for being idle');
  });

  describe('keep running', () => {
    const idle = { State: 'on', Timeout: '1h' };
    const supported = () =>
      vi
        .spyOn(TestBed.inject(AcloudSessionService), 'featureSupport')
        .mockReturnValue({ Available: true, FirstVersion: '0.42.0-beta.3', Hint: '' });
    const menuLabels = (fixture: ComponentFixture<RoomDetailPageComponent>) =>
      fixture.componentInstance.moreMenuItems().map((item) => item.label);

    const keepRunning = (fixture: ComponentFixture<RoomDetailPageComponent>) =>
      fixture.nativeElement.querySelector(
        '.actions-end app-room-keep-running button.p-button',
      ) as HTMLButtonElement | null;

    it('puts Keep running at the right of the actions and opens the dialog for the room', async () => {
      supported();
      const fixture = await render({ Idle: idle });
      expect(keepRunning(fixture)?.textContent).toContain('Keep running…');
      expect(menuLabels(fixture)).not.toContain('Keep running…');
      const open = vi.spyOn(PlayroomActionsHostComponent.prototype, 'openHold');
      keepRunning(fixture)?.click();
      expect(open).toHaveBeenCalledWith(expect.objectContaining({ name: 'demo' }));
    });

    it('says until when a hold is active', async () => {
      supported();
      const holdUntil = new Date(Date.now() + 60 * 60_000).toISOString();
      const fixture = await render({ Idle: { ...idle, HoldUntil: holdUntil, StopsAt: holdUntil } });
      expect(keepRunning(fixture)?.textContent).toContain('Kept running until');
    });

    it('says which acloud it needs when acloud is too old', async () => {
      vi.spyOn(TestBed.inject(AcloudSessionService), 'featureSupport').mockReturnValue({
        Available: false,
        FirstVersion: '0.42.0-beta.3',
        Hint: 'Needs acloud 0.42.0-beta.3 or later',
      });
      const fixture = await render({ Idle: idle });
      expect(keepRunning(fixture)?.disabled).toBe(true);
      expect(fixture.nativeElement.querySelector('app-room-keep-running').textContent).toContain(
        'Needs acloud 0.42.0-beta.3 or later',
      );
    });

    it('has no hold on a stopped room', async () => {
      supported();
      const fixture = await render({ Status: 'Stopped', Idle: idle });
      expect(keepRunning(fixture)).toBeNull();
    });
  });

  it('keeps stopped reservations visible without usage meters', async () => {
    const fixture = await render({ Status: 'Stopped', CPUUsed: '1', MemUsed: '1Gi' });
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelectorAll('.resource-tile')).toHaveLength(3);
    expect(root.querySelector('[role="meter"]')).toBeNull();
    expect(root.querySelector('.resource-note')?.textContent).toContain(
      'Reserved 0.25 cores · limit 4 cores',
    );
    expect(rowValue(fixture, 'Home folder')).toBeUndefined();
  });

  it('folds a fully unreported metric and reveals it without a meter', async () => {
    const fixture = await render({ CPURequest: '', CPULimit: '', CPUUsed: '' });
    const root = fixture.nativeElement as HTMLElement;
    expect(
      [...root.querySelectorAll('.resource-label')].some((title) => title.textContent === 'CPU'),
    ).toBe(false);
    unreportedToggle(fixture).click();
    fixture.detectChanges();
    const tile = root.querySelector('.resource-tile')!;
    expect(tile.querySelector('.resource-label')?.textContent).toBe('CPU');
    expect(tile.querySelector('.resource-value')?.textContent?.trim()).toBe('Not reported');
    expect(tile.querySelector('.resource-note')?.textContent).toContain(
      'Reserved Not reported · limit Not reported',
    );
    expect(tile.querySelector('[role="meter"]')).toBeNull();
  });

  it.each([
    ['tunnel', 'Port-forward tunnel', 'Kubernetes API server'],
    ['demo.example.ts.net', 'Tailscale', 'address on your tailnet'],
    [':30022', 'NodePort', 'a port on a cluster node'],
    ['demo.example.test', 'Load balancer', 'hostname or IP'],
    ['', 'Not reported', ''],
  ])('shows the reported connection type for "%s"', async (SSHHost, label, description) => {
    const fixture = await render({ SSHHost });
    const root = fixture.nativeElement as HTMLElement;
    const terminal = root.querySelector('[aria-labelledby="terminal-title"]')!;
    const row = [...terminal.querySelectorAll('.terminal-row')].find(
      (candidate) => candidate.querySelector('.terminal-label')?.textContent === 'Host',
    )!;
    expect(row.querySelector('.terminal-note')?.textContent).toBe(SSHHost ? label : undefined);
    expect(root.textContent).not.toContain('Connection type');
    if (SSHHost && SSHHost !== 'tunnel') {
      expect(row.querySelector('.terminal-code')?.textContent).toBe(SSHHost);
      expect(row.querySelector('[aria-label="Copy SSH host for demo"]')).not.toBeNull();
    } else {
      expect(row.querySelector('.terminal-code')).toBeNull();
      expect(row.querySelector('[aria-label="Copy SSH host for demo"]')).toBeNull();
      if (!SSHHost) expect(row.textContent).toContain('Not yet assigned');
      else expect(row.textContent).not.toContain('Not yet assigned');
    }
    if (description) expect(terminal.textContent).toContain(description);
  });

  it('copies the exact SSH host and shows Copied', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { userAgent: navigator.userAgent, clipboard: { writeText } });
    try {
      const fixture = await render({ SSHHost: '1.2.3.4:30022' });
      const button = fixture.nativeElement.querySelector(
        '[aria-label="Copy SSH host for demo"]',
      ) as HTMLButtonElement;
      button.click();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(writeText).toHaveBeenCalledExactlyOnceWith('1.2.3.4:30022');
      expect(button.querySelector('.pi-check')).not.toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it.each(['tunnel', '', '  '])('refuses to copy a non-address host %s', async (SSHHost) => {
    const writeText = vi.fn();
    vi.stubGlobal('navigator', { userAgent: navigator.userAgent, clipboard: { writeText } });
    try {
      const fixture = await render({ SSHHost });
      await fixture.componentInstance.copyHost();
      expect(writeText).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('opens Create similar from the detail menu with the source settings', async () => {
    vi.spyOn(wailsApi, 'listPlayroomImages').mockResolvedValue([]);
    vi.spyOn(wailsApi, 'getPlayroomDefaults').mockResolvedValue([]);
    const fixture = await render();
    fixture.componentInstance
      .moreMenuItems()
      .find((item) => item.label === 'Create similar')
      ?.command?.({});
    fixture.detectChanges();
    await fixture.whenStable();
    const name = document.body.querySelector('#create-name') as HTMLInputElement;
    expect(name.value).toMatch(/^[a-z]+-[a-z]+$/);
    expect(document.body.querySelector('app-step-tabs')).not.toBeNull();
    expect(document.body.textContent).toContain('Not copied:');
    fixture.destroy();
  });

  it('shows a reported failure without pretending it is still provisioning', async () => {
    const fixture = await render({ Status: 'ImagePullBackOff' });
    const banner = fixture.nativeElement.querySelector('.status-banner') as HTMLElement;
    expect(banner.textContent).toContain('ImagePullBackOff');
    expect(banner.classList.contains('bad')).toBe(true);
    expect(banner.querySelector('.pi-spinner')).toBeNull();
  });

  it('names the image that cannot be pulled and offers Choose another image and Create similar', async () => {
    const fixture = await render({ Status: 'ImagePullBackOff' });
    const root = fixture.nativeElement as HTMLElement;
    const banner = root.querySelector('.status-banner') as HTMLElement;
    expect(banner.querySelector('strong')?.textContent).toBe('opencode');
    const actions = [...root.querySelectorAll('.actions-row button')].map((button) =>
      button.textContent?.trim(),
    );
    expect(actions).toContain('Choose another image');
    expect(actions).toContain('Create similar');
    expect(actions).not.toContain('Edit');
    expect(fixture.componentInstance.moreMenuItems().map((item) => item.label)).not.toContain(
      'Create similar',
    );
  });

  it('says Start and connect on a stopped room and moves Start into the ⋯ menu', async () => {
    const fixture = await render({ Status: 'Stopped' });
    const root = fixture.nativeElement as HTMLElement;
    const actions = [...root.querySelectorAll('.actions-row button')].map(
      (button) => button.textContent?.trim() || button.getAttribute('aria-label'),
    );
    expect(actions.slice(0, 3)).toEqual(['Start and connect', 'More ways to connect', 'Edit']);
    expect(actions).not.toContain('Keep running…');
    expect(fixture.componentInstance.moreMenuItems().map((item) => item.label)).toContain('Start');
    const connectDirectly = vi
      .spyOn(TestBed.inject(PlayroomConnectService), 'connectDirectly')
      .mockResolvedValue();
    (
      [...root.querySelectorAll('.actions-row button')].find(
        (button) => button.textContent?.trim() === 'Start and connect',
      ) as HTMLElement
    ).click();
    expect(connectDirectly).toHaveBeenCalledWith(expect.objectContaining({ name: 'demo' }));
  });

  it('keeps Edit and the reported status for a failure that is not an image pull', async () => {
    const fixture = await render({ Status: 'CrashLoopBackOff' });
    const root = fixture.nativeElement as HTMLElement;
    const banner = root.querySelector('.status-banner') as HTMLElement;
    expect(banner.textContent).toContain('Playroom failed. Reported status:');
    expect(banner.textContent).not.toContain('can’t be pulled');
    const actions = [...root.querySelectorAll('.actions-row button')].map((button) =>
      button.textContent?.trim(),
    );
    expect(actions).toContain('Edit');
    expect(actions).toContain('Create similar');
  });

  it('puts the reported status chip right after the failure label', async () => {
    const fixture = await render({ Status: 'ImagePullBackOff' });
    const banner = fixture.nativeElement.querySelector('.status-banner') as HTMLElement;
    const label = banner.querySelector('span')!;
    expect(label.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'The image opencode can’t be pulled. Reported status:',
    );
    expect(label.nextElementSibling?.tagName).toBe('CODE');
    expect(label.nextElementSibling?.getAttribute('aria-label')).toBe(
      'Reported status: ImagePullBackOff',
    );
    expect(getComputedStyle(label).flexGrow).toBe('0');
  });

  it('shows the image in About and the home folder size once, in the usage tiles', async () => {
    const fixture = await render({ DiskUsed: '3.2Gi', CPUUsed: '120m', MemUsed: '1Gi' });
    const root = fixture.nativeElement as HTMLElement;
    const sectionOf = (title: string) =>
      [...root.querySelectorAll('.list-section')].find(
        (section) => section.querySelector('.section-title')?.textContent?.trim() === title,
      )!;
    expect(root.querySelector('.resource-tiles')?.textContent).not.toContain('opencode');
    expect(sectionOf('About').textContent).toContain('opencode');
    expect(root.querySelector('.resource-tiles')?.textContent).toContain('3.2 / 20 GiB');
    expect(sectionOf('About').textContent).not.toContain('Home folder');
    expect(sectionOf('About').textContent).not.toContain('20 GiB');
    expect(sectionOf('About').textContent).toContain('Storage');
    expect(root.textContent?.match(/20\s?Gi/g)).toHaveLength(1);
  });

  it('shows the home folder size for a stopped room without inventing usage', async () => {
    const fixture = await render({ Status: 'Stopped' });
    const tile = [...fixture.nativeElement.querySelectorAll('.resource-tile')].find(
      (candidate: Element) =>
        candidate.querySelector('.resource-label')?.textContent === 'Home folder',
    )!;
    expect(tile.querySelector('.resource-value')?.textContent?.trim()).toBe('Not reported');
    expect(tile.querySelector('.resource-note')?.textContent?.trim()).toBe('Size 20 GiB');
  });

  it('writes memory reservations in GiB, like the meter', async () => {
    const fixture = await render({ MemUsed: '1Gi' });
    const memory = [...fixture.nativeElement.querySelectorAll('.resource-tile')].find(
      (candidate: Element) => candidate.querySelector('.resource-label')?.textContent === 'Memory',
    )!;
    expect(memory.querySelector('.resource-value')?.textContent?.trim()).toBe('1 / 2 GiB');
    expect(memory.querySelector('.resource-note')?.textContent?.trim()).toBe(
      'Reserved 2 GiB · limit 2 GiB',
    );
  });

  it('lays the panels out as two independent columns in reading order', async () => {
    const fixture = await render();
    const stacks = [...fixture.nativeElement.querySelectorAll('.detail-list > .detail-stack')];
    expect(
      stacks.map((stack) =>
        [...stack.querySelectorAll('.list-section')].map((section) =>
          section.getAttribute('aria-labelledby'),
        ),
      ),
    ).toEqual([['browser-title', 'terminal-title', 'latest-command-title'], ['about-title']]);
  });

  it('copies the connection command from an icon-only button', async () => {
    const fixture = await render();
    await fixture.whenStable();
    fixture.detectChanges();
    const button = fixture.nativeElement.querySelector(
      '[aria-label="Copy connection command"]',
    ) as HTMLButtonElement;
    expect(button.textContent?.trim()).toBe('');
    expect(button.querySelector('.pi-copy')).not.toBeNull();
  });

  it('says Kept when you stop under the home folder of a persistent room only', async () => {
    const note = (fixture: { nativeElement: HTMLElement }) =>
      [...fixture.nativeElement.querySelectorAll('.resource-tile')]
        .find((tile) => tile.querySelector('.resource-label')?.textContent === 'Home folder')
        ?.querySelector('.resource-note')
        ?.textContent?.trim();
    expect(note(await render({ DiskType: 'persistent', DiskUsed: '3Gi' }))).toBe(
      'Kept when you stop',
    );
    expect(note(await render({ DiskType: 'ephemeral', DiskUsed: '3Gi' }))).toBeUndefined();
  });

  it('shows the none note only when a reservation or limit is none', async () => {
    const note = (fixture: { nativeElement: HTMLElement }) =>
      fixture.nativeElement.querySelector('.none-note');
    expect(note(await render({ CPUUsed: '120m' }))).toBeNull();
    expect(note(await render({ CPURequest: 'none', CPUUsed: '120m' }))?.textContent).toContain(
      '“none” means the reservation or limit is unset.',
    );
  });

  it('does not invent a creation time or show the disposable warning for persistent storage', async () => {
    const fixture = await render({ CreatedAt: null, DiskType: 'persistent', Ports: null });
    expect(fixture.nativeElement.querySelector('time')).toBeNull();
    expect(fixture.componentInstance.ageLabel()).toBe('Not reported');
    expect(fixture.componentInstance.unreportedFields()).toEqual(
      expect.arrayContaining(['created', 'age']),
    );
    expect(fixture.nativeElement.querySelector('.storage-warning')).toBeNull();
    expect(fixture.nativeElement.querySelectorAll('.port-button')).toHaveLength(0);
  });

  it('opens only a command associated with the room in the current scope', async () => {
    const fixture = await render();
    const activity = TestBed.inject(CliConsoleService);
    const operationId = activity.recordHandoff('acloud playroom connect demo', 'Terminal');
    activity.associatePlayroom(operationId, { name: 'demo', playhouse: 'ph', scopeRevision: 0 });
    fixture.componentInstance.openRoomActivity();
    expect(activity.focus()).toBe(operationId);
    activity.close();
    TestBed.inject(PlayroomStateService).noteScopeChange();
    fixture.componentInstance.openRoomActivity();
    expect(activity.visible()).toBe(false);
  });

  it('reports an unavailable command preview and supports retrying it', async () => {
    vi.mocked(wailsApi.previewConnectPlayroom).mockRejectedValueOnce(
      new Error('Preview unavailable'),
    );
    const fixture = await render();
    expect(fixture.componentInstance.connectionCommand()).toBe('');
    expect(fixture.componentInstance.connectionCommandFailure()).toContain('Preview unavailable');
    fixture.componentInstance.retryConnectionCommand();
    await fixture.whenStable();
    expect(fixture.componentInstance.connectionCommand()).toContain('acloud playroom connect demo');
    expect(fixture.componentInstance.connectionCommandFailure()).toBe('');
  });

  it('discards a slow preview after the selected scope changes', async () => {
    let finishOldPreview = (_command: string[]) => {};
    vi.mocked(wailsApi.previewConnectPlayroom).mockReturnValueOnce(
      new Promise<string[]>((resolve) => {
        finishOldPreview = resolve;
      }),
    );
    const fixture = await render();
    TestBed.inject(PlayroomStateService).noteScopeChange();
    await fixture.whenStable();
    const currentCommand = fixture.componentInstance.connectionCommand();
    finishOldPreview(['old-scope-command']);
    await fixture.whenStable();
    expect(currentCommand).not.toBe('');
    expect(fixture.componentInstance.connectionCommand()).toBe(currentCommand);
  });
  it('opens and copies the exposed tailnet port, never the container port', async () => {
    const open = vi.spyOn(wailsApi, 'openUrlInDefaultBrowser').mockResolvedValue();
    const copy = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { userAgent: navigator.userAgent, clipboard: { writeText: copy } });
    try {
      const fixture = await render({ SSHHost: 'demo.example.ts.net' });
      const link = fixture.nativeElement.querySelector('.port-button a') as HTMLAnchorElement;
      expect(link.getAttribute('href')).toBe('http://demo.example.ts.net:80');
      expect(link.textContent).toContain('Open port 80');
      expect(link.textContent).toContain('8080 inside');
      expect(fixture.nativeElement.querySelector('.ports-hint')).toBeNull();
      link.click();
      await fixture.whenStable();
      expect(open).toHaveBeenCalledWith('http://demo.example.ts.net:80');
      await fixture.componentInstance.copyPort(80);
      expect(copy).toHaveBeenCalledWith('http://demo.example.ts.net:80');
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.port-button .pi-check')).not.toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('keeps ports without a reported tailnet host unlinked and copies their number', async () => {
    const copy = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { userAgent: navigator.userAgent, clipboard: { writeText: copy } });
    try {
      const fixture = await render();
      expect(fixture.nativeElement.querySelector('.port-button a')).toBeNull();
      const root = fixture.nativeElement as HTMLElement;
      expect(root.querySelector('.port-button')?.textContent).toContain('Port 80');
      expect(root.querySelector('.port-button')?.textContent).toContain('8080 inside');
      expect(root.querySelector('.port-button [aria-label="Copy port 80"]')).not.toBeNull();
      expect(root.querySelectorAll('.ports-hint')).toHaveLength(1);
      expect(root.querySelector('.ports-hint')?.textContent?.trim()).toBe(
        'Reachable on the tailnet only.',
      );
      await fixture.componentInstance.copyPort(80);
      expect(copy).toHaveBeenCalledWith('80');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('copies the SSH alias and details with launch metadata and the sidebar acloud version', async () => {
    vi.spyOn(wailsApi, 'getAppVersion').mockResolvedValue('0.29.1');
    const { AcloudSessionService } = await import('../../../../core/services/acloud-session');
    vi.spyOn(TestBed.inject(AcloudSessionService), 'version').mockReturnValue('0.40.0');
    const copy = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { userAgent: navigator.userAgent, clipboard: { writeText: copy } });
    try {
      const fixture = await render();
      await fixture.componentInstance.copySshCommand();
      expect(copy).toHaveBeenLastCalledWith('ssh playroom-demo');
      const toast = vi.spyOn(TestBed.inject(ToastService), 'toast');
      chooseMenuItem(fixture, 'Copy details');
      await vi.waitFor(() =>
        expect(toast).toHaveBeenCalledWith('Copied the details of demo', 'ok'),
      );
      expect(copy).toHaveBeenLastCalledWith(
        expect.stringContaining('App version: 0.29.1\nAcloud version: 0.40.0'),
      );
      expect(fixture.componentInstance.sshCopied()).toBe(true);
      fixture.detectChanges();
      const button = fixture.nativeElement.querySelector('[aria-label="Copy SSH command"]');
      expect(button.querySelector('.pi-check')).not.toBeNull();
      expect(button.textContent?.trim()).toBe('');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('shows Pin, Refresh and More actions as icon-only header buttons with accessible names', async () => {
    const fixture = await render();
    const header = fixture.nativeElement.querySelector('.page-header-right') as HTMLElement;
    const iconButtons = [...header.querySelectorAll('button')];
    expect(iconButtons.map((button) => button.getAttribute('aria-label'))).toEqual([
      'Pin playroom demo',
      'Refresh playroom demo',
      'More actions for playroom demo',
    ]);
    expect(iconButtons.map((button) => button.textContent?.trim())).toEqual(['', '', '']);
    expect(header.textContent).not.toContain('Copy link');
  });

  it('pins and unpins the room from details', async () => {
    const fixture = await render();
    const state = TestBed.inject(PlayroomStateService);
    (
      fixture.nativeElement.querySelector(
        'button[aria-label="Pin playroom demo"]',
      ) as HTMLButtonElement
    ).click();
    expect(state.isPinned('ph', 'demo')).toBe(true);
    fixture.detectChanges();
    (
      fixture.nativeElement.querySelector(
        'button[aria-label="Unpin playroom demo"]',
      ) as HTMLButtonElement
    ).click();
    expect(state.isPinned('ph', 'demo')).toBe(false);
  });

  function rowValue(fixture: { nativeElement: HTMLElement }, label: string) {
    const row = [...fixture.nativeElement.querySelectorAll('.list-row')].find(
      (candidate) => candidate.querySelector('span')?.textContent?.trim() === label,
    );
    return row?.querySelector('strong')?.textContent?.trim();
  }

  function unreportedToggle(fixture: { nativeElement: HTMLElement }) {
    return fixture.nativeElement.querySelector('.unreported-toggle button') as HTMLButtonElement;
  }

  it('shows no fold button when every detail is reported', async () => {
    const fixture = await render({ CPUUsed: '120m', MemUsed: '1Gi', DiskUsed: '3Gi' });
    expect(fixture.componentInstance.unreportedFields()).toEqual([]);
    expect(unreportedToggle(fixture)).toBeNull();
    expect(rowValue(fixture, 'Image')).toBe('opencode');
  });

  it('folds unreported rows, counts them and reveals them with the button', async () => {
    const fixture = await render({
      CPUUsed: '120m',
      MemUsed: '1Gi',
      DiskUsed: '3Gi',
      System: '',
      CreatedAt: null,
    });
    const toggle = unreportedToggle(fixture);
    expect(toggle.textContent?.trim()).toBe('Show 3 more details');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    const controlled = fixture.nativeElement.querySelector(
      `#${toggle.getAttribute('aria-controls')}`,
    );
    expect(controlled?.classList).toContain('detail-list');
    expect(rowValue(fixture, 'System files')).toBeUndefined();
    expect(rowValue(fixture, 'Created')).toBeUndefined();
    expect(rowValue(fixture, 'Age')).toBeUndefined();

    toggle.focus();
    toggle.click();
    fixture.detectChanges();
    expect(unreportedToggle(fixture)).toBe(toggle);
    expect(document.activeElement).toBe(toggle);
    expect(toggle.textContent?.trim()).toBe('Hide details that are not reported');
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(rowValue(fixture, 'System files')).toBe('Not reported');
    expect(rowValue(fixture, 'Created')).toBe('Not reported');
    expect(rowValue(fixture, 'Age')).toBe('Not reported');

    toggle.click();
    fixture.detectChanges();
    expect(rowValue(fixture, 'System files')).toBeUndefined();
  });

  it('keeps reported values like none and empty ports, and rows about reaching the room', async () => {
    const fixture = await render({
      SSHHost: '',
      CPURequest: 'none',
      Ports: [],
      Outdated: true,
      CPUUsed: '120m',
      MemUsed: '1Gi',
      DiskUsed: '3Gi',
    });
    expect(unreportedToggle(fixture)).toBeNull();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.resource-note')?.textContent).toContain(
      'Reserved none · limit 4 cores',
    );
    expect(root.querySelector('.none-note')).not.toBeNull();
    expect(root.querySelector('[aria-labelledby="browser-title"]')?.textContent).toContain('None');
    expect(rowValue(fixture, 'Configuration')).toBeTruthy();
    expect(root.querySelector('#latest-command-title + strong')?.textContent).toBe(
      'None this session',
    );
    expect(root.querySelector('.ssh-empty')?.textContent).toBe('Not yet assigned');
  });

  it('always shows connection rows and notices, even when they are unknown', async () => {
    const fixture = await render({
      SSHHost: '',
      Ports: undefined,
      Status: 'Pending',
      System: '',
    });
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('[aria-labelledby="browser-title"]')?.textContent).toContain(
      'Not reported',
    );
    expect(root.querySelector('.ssh-empty')?.textContent).toBe('Not yet assigned');
    expect(root.querySelector('.status-banner')).not.toBeNull();
    expect(root.querySelector('.storage-warning')).not.toBeNull();
    expect(unreportedToggle(fixture)).not.toBeNull();
  });

  it('keeps a fully folded section with one Not reported line', async () => {
    const fixture = await render({
      Status: 'Stopped',
      Image: '',
      CPURequest: '',
      CPULimit: '',
      MemRequest: '',
      MemLimit: '',
      DiskSize: '',
      DiskType: '',
      System: '',
      CapabilityProfile: '',
    });
    const root = fixture.nativeElement as HTMLElement;
    const usage = root.querySelector('[aria-label="Resource usage"]')!;
    expect(usage.querySelector('.unreported-section-row')?.textContent).toBe(
      'Resource usageNot reported',
    );
    expect(usage.querySelectorAll('.list-row')).toHaveLength(1);
    const about = root.querySelector('[aria-labelledby="about-title"]')!;
    expect(about.querySelector('.unreported-section-row')?.textContent).toBe(
      'Storage and securityNot reported',
    );
    expect(rowValue(fixture, 'Storage')).toBeUndefined();

    unreportedToggle(fixture).click();
    fixture.detectChanges();
    expect(root.querySelector('.unreported-section-row')).toBeNull();
    expect(rowValue(fixture, 'Image')).toBe('Not reported');
    expect(rowValue(fixture, 'Capabilities')).toBe('Not reported');
    expect(rowValue(fixture, 'Storage')).toBe('Not reported');
  });

  it('folds the rows again when another room opens', async () => {
    const fixture = await render({ System: '' });
    fixture.componentInstance.toggleUnreported();
    expect(fixture.componentInstance.showUnreported()).toBe(true);
    TestBed.inject(PlayroomStateService).noteScopeChange();
    fixture.detectChanges();
    expect(fixture.componentInstance.showUnreported()).toBe(false);
    fixture.componentInstance.toggleUnreported();
    fixture.componentInstance.roomName.set('other');
    fixture.detectChanges();
    expect(fixture.componentInstance.showUnreported()).toBe(false);
  });
});
