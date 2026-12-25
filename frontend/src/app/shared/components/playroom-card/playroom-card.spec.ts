import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Tooltip } from 'primeng/tooltip';
import { IdleStop, Playroom } from '../../models';
import { PlayroomCardComponent } from './playroom-card';

/** Angular may reorder classes when a binding changes, so compare them as a set. */
const iconClasses = (chip: HTMLElement): string[] =>
  [...(chip.querySelector('i')?.classList ?? [])].sort();

/** The tooltip text of the p-button that wraps the given inner button. */
const tooltipOf = (fixture: ComponentFixture<PlayroomCardComponent>, button: HTMLElement) =>
  fixture.debugElement
    .queryAll(By.css('p-button'))
    .find((host) => host.nativeElement.contains(button))
    ?.injector.get(Tooltip).content;

const room: Playroom = {
  name: 'demo',
  owner: 'me',
  status: 'ready',
  rawStatus: '',
  ageMin: 1,
  disk: '10Gi',
  diskType: 'persistent',
  host: 'demo.example',
  image: 'default',
  cpuReq: '1',
  cpuLim: '2',
  memReq: '1Gi',
  memLim: '2Gi',
  ports: '',
  system: 'writable',
  capabilityProfile: 'minimal',
  capabilityAdditions: [],
  outdated: false,
  idleStop: null,
  playhouse: 'playhouse-demo',
  ephemeral: false,
  env: [],
  git: [],
  copy: [],
};

describe('PlayroomCardComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [PlayroomCardComponent] }).compileComponents();
  });

  describe('Connect when it is ready', () => {
    const creating: Playroom = { ...room, status: 'creating' };
    const switchOf = (root: HTMLElement) =>
      root.querySelector<HTMLInputElement>('.card-connect-when-ready input[type="checkbox"]');

    function cardFor(overrides: Partial<Playroom> = {}, user = 'me') {
      const fixture = TestBed.createComponent(PlayroomCardComponent);
      fixture.componentRef.setInput('room', { ...creating, ...overrides });
      fixture.componentRef.setInput('currentUser', user);
      fixture.detectChanges();
      return fixture;
    }

    it('has a labelled switch on your room that is being created, off at first', () => {
      const root = cardFor().nativeElement as HTMLElement;
      const input = switchOf(root);
      expect(input).not.toBeNull();
      expect(input?.checked).toBe(false);
      expect(root.querySelector('.card-connect-when-ready label')?.textContent).toContain(
        "Connect when it's ready",
      );
    });

    it('shows the switch on when the room is waiting', async () => {
      const fixture = cardFor();
      fixture.componentRef.setInput('connectWhenReady', true);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(switchOf(fixture.nativeElement)?.checked).toBe(true);
    });

    it('says when the switch is turned on and off', () => {
      const fixture = cardFor();
      const changes: boolean[] = [];
      fixture.componentInstance.connectWhenReadyChange.subscribe((on) => changes.push(on));
      switchOf(fixture.nativeElement)?.click();
      fixture.componentRef.setInput('connectWhenReady', true);
      fixture.detectChanges();
      switchOf(fixture.nativeElement)?.click();
      expect(changes).toEqual([true, false]);
    });

    it('has no switch on a colleague room, or on a room that is not being created', () => {
      expect(switchOf(cardFor({}, 'someone-else').nativeElement)).toBeNull();
      expect(switchOf(cardFor({ status: 'ready' }).nativeElement)).toBeNull();
      expect(switchOf(cardFor({ status: 'failed' }).nativeElement)).toBeNull();
    });
  });

  it('shows reported usage and removes it when a refreshed room has no stats', () => {
    const fixture = TestBed.createComponent(PlayroomCardComponent);
    const root = fixture.nativeElement as HTMLElement;
    fixture.componentRef.setInput('room', { ...room, memUsed: '1.1Gi' });
    fixture.detectChanges();

    const usage = root.querySelector('[aria-label="Live usage"]');
    expect(usage?.textContent).toContain('Memory used');
    expect(usage?.textContent).toContain('1.1 / 2 GiB');
    expect(usage?.querySelectorAll('.card-usage-item')).toHaveLength(1);

    fixture.componentRef.setInput('room', room);
    fixture.detectChanges();
    expect(root.querySelector('[aria-label="Live usage"]')).toBeNull();
  });

  describe('idle stop', () => {
    const minute = 60_000;
    const idle = (extra: Partial<IdleStop>): IdleStop => ({
      state: 'on',
      timeout: '1h',
      lastActivity: null,
      lastReason: '',
      holdUntil: null,
      stopsAt: null,
      stoppedAt: null,
      ...extra,
    });
    const now = new Date(2026, 11, 24, 15, 30).getTime();
    const render = (extra: Partial<Playroom>, clock = now) => {
      const fixture = TestBed.createComponent(PlayroomCardComponent);
      fixture.componentRef.setInput('room', { ...room, ...extra });
      fixture.componentRef.setInput('now', clock);
      fixture.detectChanges();
      return fixture;
    };
    const line = (fixture: ComponentFixture<PlayroomCardComponent>) =>
      fixture.nativeElement.querySelector('.card-idle-stop')?.textContent.trim() ?? null;

    it('says when a running room stops, and counts down as the page clock moves', () => {
      const stopsAt = new Date(now + 40 * minute).toISOString();
      const fixture = render({ idleStop: idle({ stopsAt }) });
      expect(line(fixture)).toBe('Stops in 40m if idle');

      fixture.componentRef.setInput('now', now + 15 * minute);
      fixture.detectChanges();
      expect(line(fixture)).toBe('Stops in 25m if idle');
    });

    it('says until when a hold keeps the room running', () => {
      const holdUntil = new Date(2026, 11, 24, 18, 0).toISOString();
      const fixture = render({ idleStop: idle({ holdUntil, stopsAt: holdUntil }) });
      expect(line(fixture)).toBe('Kept running until 18:00');
    });

    it('says why a room does not stop, and nothing for an unknown state', () => {
      expect(line(render({ idleStop: idle({ state: 'off', timeout: '' }) }))).toBe('Idle stop off');
      expect(line(render({ idleStop: idle({ state: 'no-reporter' }) }))).toBe(
        "Doesn't stop when idle — update the room",
      );
      expect(line(render({ idleStop: idle({ state: 'unknown' }) }))).toBeNull();
      expect(line(render({ idleStop: null }))).toBeNull();
    });

    it('shows no idle line on a room that is not running', () => {
      const fixture = render({ status: 'stopped', idleStop: idle({ state: 'off' }) });
      expect(line(fixture)).toBeNull();
    });

    it('tells a room stopped for being idle from a manual stop', () => {
      const stoppedAt = new Date(2026, 11, 24, 2, 13).toISOString();
      const chipText = (fixture: ComponentFixture<PlayroomCardComponent>) =>
        fixture.nativeElement.querySelector('.status-chip').textContent.trim();
      const idleStopped = render({
        status: 'stopped',
        rawStatus: 'Stopped',
        idleStop: idle({ stoppedAt }),
      });
      expect(chipText(idleStopped)).toBe('Stopped (idle)');
      const manual = render({ status: 'stopped', rawStatus: 'Stopped', idleStop: idle({}) });
      expect(chipText(manual)).toBe('Stopped');
    });
  });

  it('shows the owner only for rooms of someone else', () => {
    const fixture = TestBed.createComponent(PlayroomCardComponent);
    const sub = () => fixture.nativeElement.querySelector('.card-sub-text').textContent;
    fixture.componentRef.setInput('currentUser', 'me');
    fixture.componentRef.setInput('room', room);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.card-owner')).toBeNull();
    expect(sub()).not.toContain('you');

    fixture.componentRef.setInput('room', { ...room, owner: 'sam@example.com' });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.card-owner').textContent).toBe('sam');
    expect(sub().replace(/\s+/g, ' ').trim()).toBe('sam · default · 1m · 10 GiB disk');
  });

  it('shows image and age in the sub line, and omits an unreported age', () => {
    const fixture = TestBed.createComponent(PlayroomCardComponent);
    fixture.componentRef.setInput('currentUser', 'me');
    fixture.componentRef.setInput('room', room);
    fixture.detectChanges();
    const sub = () =>
      fixture.nativeElement.querySelector('.card-sub-text').textContent.replace(/\s+/g, ' ').trim();
    expect(sub()).toBe('default · 1m · 10 GiB disk');

    fixture.componentRef.setInput('room', { ...room, ageMin: null });
    fixture.detectChanges();
    expect(sub()).toBe('default · 10 GiB disk');
  });

  it('shows the disk size in the sub line only for a ready room without usage', () => {
    const fixture = TestBed.createComponent(PlayroomCardComponent);
    const disk = () => fixture.nativeElement.querySelector('.card-disk')?.textContent ?? null;
    fixture.componentRef.setInput('room', room);
    fixture.detectChanges();
    expect(disk()).toBe('10 GiB disk');

    fixture.componentRef.setInput('room', { ...room, diskUsed: '1Gi' });
    fixture.detectChanges();
    expect(disk()).toBeNull();

    fixture.componentRef.setInput('room', { ...room, disk: '' });
    fixture.detectChanges();
    expect(disk()).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('Age');
  });

  it('tags a disposable room and shows nothing for a persistent one', () => {
    const fixture = TestBed.createComponent(PlayroomCardComponent);
    fixture.componentRef.setInput('room', room);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.card-tag')).toBeNull();

    fixture.componentRef.setInput('room', { ...room, diskType: 'ephemeral' });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.card-tag').textContent.trim()).toBe('Disposable');
    expect(fixture.nativeElement.querySelector('.card-storage-kind')).toBeNull();

    fixture.componentRef.setInput('room', { ...room, diskType: '' });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.card-tag')).toBeNull();
  });

  it('shows the warning tone and Almost full from 80% used, not below', () => {
    const fixture = TestBed.createComponent(PlayroomCardComponent);
    const root = fixture.nativeElement as HTMLElement;
    fixture.componentRef.setInput('room', { ...room, memUsed: '1.5Gi', diskUsed: '8Gi' });
    fixture.detectChanges();

    const items = root.querySelectorAll('.card-usage-item');
    expect([...items].map((item) => item.classList.contains('warning'))).toEqual([false, true]);
    expect(root.querySelectorAll('.card-usage-warning')).toHaveLength(1);
    expect(items[1].textContent).toContain('Almost full');
    expect(items[0].textContent).not.toContain('Almost full');
    const meters = root.querySelectorAll('.usage-meter');
    expect(meters[0].classList.contains('warning')).toBe(false);
    expect(meters[1].classList.contains('warning')).toBe(true);
  });

  it('keeps an unreadable disk size as reported', () => {
    const fixture = TestBed.createComponent(PlayroomCardComponent);
    fixture.componentRef.setInput('room', { ...room, status: 'stopped', disk: 'lots' });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.card-note').textContent).toBe(
      'Your files are kept (lots).',
    );
  });

  it('says why a failed room failed, from what it reports', () => {
    const fixture = TestBed.createComponent(PlayroomCardComponent);
    const note = () => fixture.nativeElement.querySelector('.card-note-bad');
    fixture.componentRef.setInput('room', {
      ...room,
      status: 'failed',
      rawStatus: 'CrashLoopBackOff',
    });
    fixture.detectChanges();
    expect(note().textContent).toContain('Provisioning failed');
    expect(note().textContent).toContain('Reported status: CrashLoopBackOff');
    expect(note().querySelector('.pi-exclamation-triangle')).not.toBeNull();

    fixture.componentRef.setInput('room', room);
    fixture.detectChanges();
    expect(note()).toBeNull();
  });

  it('notes that a stopped persistent room keeps its files', () => {
    const fixture = TestBed.createComponent(PlayroomCardComponent);
    const note = () => fixture.nativeElement.querySelector('.card-note')?.textContent ?? null;
    fixture.componentRef.setInput('room', { ...room, status: 'stopped' });
    fixture.detectChanges();
    expect(note()).toBe('Your files are kept (10 GiB).');

    fixture.componentRef.setInput('room', { ...room, status: 'stopped', disk: '' });
    fixture.detectChanges();
    expect(note()).toBe('Your files are kept.');

    fixture.componentRef.setInput('room', { ...room, status: 'stopped', diskType: 'ephemeral' });
    fixture.detectChanges();
    expect(note()).toBeNull();

    fixture.componentRef.setInput('room', room);
    fixture.detectChanges();
    expect(note()).toBeNull();
  });

  it('keeps an empty usage band for the divider when no usage is reported', () => {
    const fixture = TestBed.createComponent(PlayroomCardComponent);
    const root = fixture.nativeElement as HTMLElement;
    fixture.componentRef.setInput('room', room);
    fixture.detectChanges();
    const band = root.querySelector('.card-usage-none');
    expect(band?.getAttribute('aria-hidden')).toBe('true');
    expect(band?.textContent?.trim()).toBe('');

    fixture.componentRef.setInput('room', { ...room, memUsed: '1Gi' });
    fixture.detectChanges();
    expect(root.querySelector('.card-usage-none')).toBeNull();
  });

  it('shows the status as one icon chip with the raw status in its tooltip', () => {
    const fixture = TestBed.createComponent(PlayroomCardComponent);
    fixture.componentRef.setInput('room', {
      ...room,
      status: 'creating',
      rawStatus: 'Pending',
    });
    fixture.detectChanges();

    const chip = fixture.debugElement.query(By.css('.card-status-chip .status-chip'));
    const element = chip.nativeElement as HTMLElement;
    expect(element.textContent?.trim()).toBe('Creating');
    expect(element.getAttribute('tabindex')).toBe('0');
    expect(iconClasses(element)).toEqual(['pi', 'pi-spin', 'pi-spinner']);
    expect(element.querySelector('i')?.getAttribute('aria-hidden')).toBe('true');
    expect(chip.injector.get(Tooltip).content).toBe(
      'Provisioning · waiting for readiness. Reported status: Pending',
    );
    expect(fixture.nativeElement.textContent).not.toContain('Pending');

    fixture.componentRef.setInput('room', room);
    fixture.detectChanges();
    expect(element.textContent?.trim()).toBe('Ready');
    expect(iconClasses(element)).toEqual(['pi', 'pi-check-circle']);
    expect(chip.injector.get(Tooltip).content).toBe('Running · host assigned');
  });

  describe('Startup progress', () => {
    it.each([
      ['creating', 'Provisioning · waiting for readiness'],
      ['starting', 'Scaled to 1 · waiting for readiness'],
    ] as const)('shows %s progress and preserves the actions row', (status, description) => {
      const fixture = TestBed.createComponent(PlayroomCardComponent);
      fixture.componentRef.setInput('room', { ...room, status, host: '' });
      fixture.detectChanges();
      const root = fixture.nativeElement as HTMLElement;
      const progress = root.querySelector<HTMLElement>('.card-progress')!;
      expect(progress.textContent?.trim()).toBe(description);
      expect(iconClasses(progress)).toEqual(['pi', 'pi-spin', 'pi-spinner']);
      expect(progress.querySelector('i')?.getAttribute('aria-hidden')).toBe('true');
      expect(progress.hasAttribute('role')).toBe(false);
      expect(root.querySelector('article')?.hasAttribute('aria-describedby')).toBe(false);
      expect(root.querySelectorAll('.card-actions button')).toHaveLength(1);
      expect(root.querySelector('.card-actions button')?.getAttribute('aria-label')).toBe(
        'More actions for playroom demo',
      );

      const hint = 'Starting a node can take a few minutes.';
      fixture.componentRef.setInput('nodeStartHint', hint);
      fixture.componentRef.setInput('pendingOperation', 'Starting');
      fixture.detectChanges();
      expect(progress.querySelector('.card-progress-hint')?.textContent?.trim()).toBe(hint);
      const hintId = root.querySelector('article')?.getAttribute('aria-describedby');
      expect(progress.querySelector('.card-progress-hint')?.id).toBe(hintId);
      expect(root.querySelector('.card-head')?.textContent).not.toContain(hint);
      expect(root.querySelector('.card-actions [role="status"]')?.textContent).toBe('Starting…');
      expect(root.querySelector<HTMLButtonElement>('.card-actions button')?.disabled).toBe(true);

      fixture.componentRef.setInput('nodeStartHint', null);
      fixture.detectChanges();
      expect(progress.querySelector('.card-progress-hint')).toBeNull();
      expect(root.querySelector('article')?.hasAttribute('aria-describedby')).toBe(false);

      fixture.componentRef.setInput('room', room);
      fixture.detectChanges();
      expect(root.querySelector('.card-progress')).toBeNull();
    });

    it.each(['ready', 'stopped', 'failed', 'deleting', 'no-host', 'unknown'] as const)(
      'shows no startup progress for %s',
      (status) => {
        const fixture = TestBed.createComponent(PlayroomCardComponent);
        fixture.componentRef.setInput('room', { ...room, status });
        fixture.detectChanges();
        expect(fixture.nativeElement.querySelector('.card-progress')).toBeNull();
      },
    );
  });

  it('draws a meter only when usage and limit are both reported', () => {
    const fixture = TestBed.createComponent(PlayroomCardComponent);
    const root = fixture.nativeElement as HTMLElement;
    fixture.componentRef.setInput('room', { ...room, memUsed: '1Gi', cpuUsed: '1', cpuLim: '' });
    fixture.detectChanges();

    const meters = root.querySelectorAll('[role="meter"]');
    expect(meters).toHaveLength(1);
    expect(meters[0].getAttribute('aria-label')).toBe('Memory used');
    expect(meters[0].getAttribute('aria-valuenow')).toBe('50');
    expect(meters[0].getAttribute('aria-valuetext')).toBe('1 / 2 GiB');
    expect(root.querySelector('[aria-label="Live usage"]')?.textContent).toContain('1 cores');
  });

  it('emits the connect action without opening the card', () => {
    const fixture = TestBed.createComponent(PlayroomCardComponent);
    const component = fixture.componentInstance;
    component.room = room;
    const openRoom = vi.fn();
    const connectRoom = vi.fn();
    component.openRoom.subscribe(openRoom);
    component.connectRoom.subscribe(connectRoom);
    fixture.detectChanges();

    const connect = fixture.nativeElement.querySelector(
      '[aria-label="Connect to playroom demo"]',
    ) as HTMLElement;
    connect.click();

    expect(connectRoom).toHaveBeenCalledWith('demo');
    expect(openRoom).not.toHaveBeenCalled();
  });

  it('gives Open in editor and Stop icon buttons with names and tooltips, and emits them', () => {
    const fixture = TestBed.createComponent(PlayroomCardComponent);
    const root = fixture.nativeElement as HTMLElement;
    const component = fixture.componentInstance;
    fixture.componentRef.setInput('room', room);
    const openEditor = vi.fn();
    const stop = vi.fn();
    const openDetails = vi.fn();
    component.openInEditor.subscribe(openEditor);
    component.stopRoom.subscribe(stop);
    component.openRoom.subscribe(openDetails);
    fixture.detectChanges();

    const editorButton = () =>
      root.querySelector<HTMLButtonElement>('[aria-label="Open playroom demo in editor"]')!;
    const stopButton = () =>
      root.querySelector<HTMLButtonElement>('[aria-label="Stop playroom demo"]')!;
    expect(editorButton().textContent?.trim()).toBe('');
    expect(stopButton().textContent?.trim()).toBe('');
    expect(editorButton().querySelector('.pi-code')).not.toBeNull();
    // The same Stop icon as the list and the details screen, never the empty square that reads as a checkbox.
    expect(stopButton().querySelector('.pi-stop-circle')).not.toBeNull();
    expect(stopButton().querySelector('.pi-stop')).toBeNull();
    expect(tooltipOf(fixture, editorButton())).toBe('Open in editor');
    expect(tooltipOf(fixture, stopButton())).toBe('Stop');
    expect(root.textContent).not.toContain('demo.example');
    editorButton().click();
    stopButton().click();
    expect(openEditor).toHaveBeenCalledExactlyOnceWith('demo');
    expect(stop).toHaveBeenCalledExactlyOnceWith('demo');
    expect(openDetails).not.toHaveBeenCalled();
  });

  it('copies the exact SSH host without opening the card', async () => {
    vi.useFakeTimers();
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { userAgent: navigator.userAgent, clipboard: { writeText } });
    const fixture = TestBed.createComponent(PlayroomCardComponent);
    try {
      fixture.componentRef.setInput('room', { ...room, host: '1.2.3.4:30022' });
      const open = vi.fn();
      fixture.componentInstance.openRoom.subscribe(open);
      fixture.detectChanges();
      const button = fixture.nativeElement.querySelector(
        '[aria-label="Copy SSH host for demo"]',
      ) as HTMLButtonElement;
      expect(button).not.toBeNull();
      button.click();
      await vi.advanceTimersByTimeAsync(600);
      fixture.detectChanges();
      expect(writeText).toHaveBeenCalledExactlyOnceWith('1.2.3.4:30022');
      expect(button.textContent?.trim()).toBe('');
      expect(tooltipOf(fixture, button)).toBe('Copied');
      expect(open).not.toHaveBeenCalled();
      fixture.componentRef.setInput('room', { ...room, host: 'other.example' });
      fixture.detectChanges();
      expect(tooltipOf(fixture, button)).toBe('Copy SSH host');
    } finally {
      fixture.destroy();
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it.each(['tunnel', '', '  '])(
    'hides the copy button and does not copy a non-address host %s',
    async (host) => {
      const writeText = vi.fn();
      vi.stubGlobal('navigator', { userAgent: navigator.userAgent, clipboard: { writeText } });
      try {
        const fixture = TestBed.createComponent(PlayroomCardComponent);
        fixture.componentRef.setInput('room', { ...room, host });
        fixture.detectChanges();
        expect(
          fixture.nativeElement.querySelector('[aria-label="Copy SSH host for demo"]'),
        ).toBeNull();
        expect(fixture.nativeElement.textContent).not.toContain(host.trim() || 'tunnel');
        await fixture.componentInstance.copyHost();
        expect(writeText).not.toHaveBeenCalled();
      } finally {
        vi.unstubAllGlobals();
      }
    },
  );

  it('opens Update from the outdated badge without opening the card', () => {
    const fixture = TestBed.createComponent(PlayroomCardComponent);
    const component = fixture.componentInstance;
    component.room = { ...room, outdated: true };
    const openRoom = vi.fn();
    const editRoom = vi.fn();
    component.openRoom.subscribe(openRoom);
    component.editRoom.subscribe(editRoom);
    fixture.detectChanges();

    (fixture.nativeElement.querySelector('button.card-outdated') as HTMLElement).click();

    expect(editRoom).toHaveBeenCalledWith('demo');
    expect(openRoom).not.toHaveBeenCalled();
  });

  // playroom update refuses a disposable room, so its badge is not a button.
  it('shows an outdated disposable room without offering Update', () => {
    const fixture = TestBed.createComponent(PlayroomCardComponent);
    fixture.componentInstance.room = { ...room, outdated: true, ephemeral: true };
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('button.card-outdated')).toBeNull();
    expect(fixture.nativeElement.querySelector('.card-outdated')?.textContent).toContain(
      'Recreate to update',
    );
  });
  afterEach(() => vi.useRealTimers());

  it('opens details at once on a single click, with no wait and no double-click action', () => {
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(PlayroomCardComponent);
    fixture.componentInstance.room = room;
    const open = vi.fn();
    fixture.componentInstance.openRoom.subscribe(open);
    fixture.detectChanges();
    const card = fixture.nativeElement.querySelector('article') as HTMLElement;
    card.click();
    expect(open).toHaveBeenCalledExactlyOnceWith('demo');
    open.mockClear();
    card.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(open).not.toHaveBeenCalled();
    expect('doubleClickRoom' in fixture.componentInstance).toBe(false);
  });

  it('copies the SSH alias from the menu and shows Copied', async () => {
    const copy = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { userAgent: navigator.userAgent, clipboard: { writeText: copy } });
    try {
      const fixture = TestBed.createComponent(PlayroomCardComponent);
      fixture.componentInstance.room = room;
      await fixture.componentInstance.copySshCommand();
      expect(copy).toHaveBeenCalledWith('ssh playroom-demo');
      expect(fixture.componentInstance.menuItems().some((item) => item.label === 'Copied')).toBe(
        true,
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it('emits pin changes without opening the card and exposes its pressed state', async () => {
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(PlayroomCardComponent);
    fixture.componentInstance.room = { ...room, status: 'stopped' };
    const pin = vi.fn();
    const open = vi.fn();
    fixture.componentInstance.pinRoom.subscribe(pin);
    fixture.componentInstance.openRoom.subscribe(open);
    fixture.detectChanges();
    (
      fixture.nativeElement.querySelector('[aria-label="Pin playroom demo"]') as HTMLButtonElement
    ).click();
    await vi.advanceTimersByTimeAsync(500);
    expect(pin).toHaveBeenCalledExactlyOnceWith('demo');
    expect(open).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('article.stopped')).not.toBeNull();
    fixture.componentRef.setInput('pinned', true);
    fixture.detectChanges();
    expect(
      fixture.nativeElement
        .querySelector('[aria-label="Unpin playroom demo"]')
        .getAttribute('aria-pressed'),
    ).toBe('true');
  });
});

describe('Card image name', () => {
  const fullImage = 'registry.example.test/playrooms/opencode:latest';

  const selector = '.card-image';

  function imageTooltip(fixture: ComponentFixture<PlayroomCardComponent>) {
    return fixture.debugElement.query(By.css(selector)).injector.get(Tooltip);
  }

  it('shows the short name with the full image in a keyboard tooltip', () => {
    const fixture = TestBed.createComponent(PlayroomCardComponent);
    fixture.componentRef.setInput('room', { ...room, image: fullImage });
    fixture.detectChanges();

    const image = fixture.nativeElement.querySelector(selector) as HTMLElement;
    expect(image.textContent?.trim()).toBe('opencode:latest');
    expect(image.getAttribute('tabindex')).toBe('0');
    const tooltip = imageTooltip(fixture);
    expect(tooltip.content).toBe(fullImage);
    expect(tooltip.disabled).toBe(false);
  });

  it('leaves a short image without a tooltip and shows Not reported for no image', () => {
    const fixture = TestBed.createComponent(PlayroomCardComponent);
    fixture.componentRef.setInput('room', room);
    fixture.detectChanges();
    const image = fixture.nativeElement.querySelector(selector) as HTMLElement;

    expect(image.textContent?.trim()).toBe('default');
    expect(image.hasAttribute('tabindex')).toBe(false);
    expect(imageTooltip(fixture).disabled).toBe(true);

    fixture.componentRef.setInput('room', { ...room, image: '' });
    fixture.detectChanges();
    expect(image.textContent?.trim()).toBe('Not reported');
  });
});

describe('Failed room card', () => {
  function failedCard(extra: Partial<Playroom>) {
    const fixture = TestBed.createComponent(PlayroomCardComponent);
    fixture.componentRef.setInput('room', { ...room, status: 'failed', ...extra });
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const buttons = () =>
      [...root.querySelectorAll('.card-actions button')].map((b) => b.textContent?.trim());
    return { fixture, root, buttons };
  }

  it.each(['ImagePullBackOff', 'ErrImagePull', 'InvalidImageName'])(
    'names the image and offers Choose another image for %s, keeping the raw status',
    (rawStatus) => {
      const { fixture, root, buttons } = failedCard({ rawStatus, image: 'custom-image:missing' });
      const note = root.querySelector('.card-note-bad') as HTMLElement;
      expect(
        note.querySelector('.card-failure-sentence')?.textContent?.replace(/\s+/g, ' ').trim(),
      ).toBe('The image custom-image:missing can’t be pulled.');
      expect(note.querySelector('strong')?.textContent).toBe('custom-image:missing');
      expect(note.querySelector('code')?.textContent).toBe(rawStatus);
      expect(
        buttons().filter((label) => label?.includes('Edit') || label?.includes('image')),
      ).toEqual(['Choose another image']);
      const edit = vi.fn();
      fixture.componentInstance.editRoom.subscribe(edit);
      (
        root.querySelector('[aria-label="Choose another image for playroom demo"]') as HTMLElement
      ).click();
      expect(edit).toHaveBeenCalledWith('demo');
    },
  );

  it('does not name an image for a status that is not an image pull problem', () => {
    const { root, buttons } = failedCard({ rawStatus: 'CrashLoopBackOff' });
    expect(root.querySelector('.card-note-bad')?.textContent).toContain(
      'Reported status: CrashLoopBackOff',
    );
    expect(root.textContent).not.toContain('can’t be pulled');
    expect(buttons()).toContain('Edit');
    expect(buttons()).not.toContain('Choose another image');
  });

  it('leaves the image out of the sentence when none is reported', () => {
    const { root } = failedCard({ rawStatus: 'ErrImagePull', image: '' });
    const sentence = root.querySelector('.card-failure-sentence');
    expect(sentence?.textContent?.replace(/\s+/g, ' ').trim()).toBe('The image can’t be pulled.');
  });

  it('shows Create similar as a button and not in the overflow menu', () => {
    const { fixture, root, buttons } = failedCard({ rawStatus: 'ErrImagePull' });
    expect(buttons()).toContain('Create similar');
    expect(fixture.componentInstance.menuItems().map((item) => item.label)).not.toContain(
      'Create similar',
    );
    const emitted = vi.fn();
    fixture.componentInstance.createSimilarRoom.subscribe(emitted);
    (root.querySelector('[aria-label="Create a playroom similar to demo"]') as HTMLElement).click();
    expect(emitted).toHaveBeenCalledWith('demo');
  });

  it('keeps Create similar in the menu of a room that has not failed', () => {
    const fixture = TestBed.createComponent(PlayroomCardComponent);
    fixture.componentRef.setInput('room', room);
    fixture.detectChanges();
    expect(fixture.componentInstance.menuItems().map((item) => item.label)).toContain(
      'Create similar',
    );
    expect(fixture.nativeElement.textContent).not.toContain('Create similar');
  });
});

describe('Resize card action', () => {
  function readyCard(extra: Partial<Playroom>, currentUser = 'me') {
    const fixture = TestBed.createComponent(PlayroomCardComponent);
    fixture.componentRef.setInput('room', { ...room, ...extra });
    fixture.componentRef.setInput('currentUser', currentUser);
    fixture.detectChanges();
    return fixture;
  }
  const resize = (fixture: ComponentFixture<PlayroomCardComponent>) =>
    fixture.nativeElement.querySelector(
      '[aria-label="Resize playroom demo"]',
    ) as HTMLElement | null;

  it('opens Edit from an almost full room you own', () => {
    const fixture = readyCard({ memUsed: '1.6Gi' });
    const edit = vi.fn();
    fixture.componentInstance.editRoom.subscribe(edit);
    resize(fixture)!.click();
    expect(edit).toHaveBeenCalledWith('demo');
  });

  it('shows from 80% used, not below', () => {
    expect(resize(readyCard({ memUsed: '1.5Gi' }))).toBeNull(); // 75%
    expect(resize(readyCard({ memUsed: '1.6Gi' }))).not.toBeNull(); // 80%
  });

  it('is not offered on a room someone else owns, or when the user is unknown', () => {
    expect(resize(readyCard({ memUsed: '1.9Gi', owner: 'sam' }))).toBeNull();
    expect(resize(readyCard({ memUsed: '1.9Gi' }, ''))).toBeNull();
  });
});

describe('One-click connect on the card', () => {
  function card(extra: Partial<Playroom>, currentUser = 'me') {
    const fixture = TestBed.createComponent(PlayroomCardComponent);
    fixture.componentRef.setInput('room', { ...room, ...extra });
    fixture.componentRef.setInput('currentUser', currentUser);
    fixture.detectChanges();
    return fixture;
  }
  const names = (fixture: ComponentFixture<PlayroomCardComponent>, selector: string) =>
    [...fixture.nativeElement.querySelectorAll(selector)].map((element) =>
      (element as HTMLElement).getAttribute('aria-label'),
    );

  it('connects from the main button and names the arrow for screen readers', () => {
    const fixture = card({});
    const connect = vi.fn();
    fixture.componentInstance.connectRoom.subscribe(connect);
    const root = fixture.nativeElement as HTMLElement;
    (root.querySelector('[aria-label="Connect to playroom demo"]') as HTMLElement).click();
    expect(connect).toHaveBeenCalledWith('demo');
    const arrow = root.querySelector(
      '[aria-label="More ways to connect to playroom demo"]',
    ) as HTMLElement;
    expect(arrow.getAttribute('aria-haspopup')).not.toBeNull();
    expect(names(fixture, '.card-connect button')).toContain(
      'More ways to connect to playroom demo',
    );
  });

  it('holds Copy SSH command, Copy host and Connect with other options behind the arrow', () => {
    const fixture = card({});
    expect(fixture.componentInstance.connectMenuItems().map((item) => item.label)).toEqual([
      'Copy SSH command',
      'Copy host',
      'Connect with other options…',
    ]);
    const withOptions = vi.fn();
    fixture.componentInstance.connectWithOptions.subscribe(withOptions);
    fixture.componentInstance
      .connectMenuItems()
      .find((item) => item.label === 'Connect with other options…')
      ?.command?.({});
    expect(withOptions).toHaveBeenCalledWith('demo');
  });

  it('says under each menu item what it does', () => {
    const items = card({ host: 'demo.example.ts.net' }).componentInstance.connectMenuItems();
    expect(items.map((item) => item['description'])).toEqual([
      'ssh playroom-demo',
      'demo.example.ts.net',
      'User, terminal, route, ports',
    ]);
  });

  it('says Start and connect on your own stopped room and keeps Start in the menu', () => {
    const fixture = card({ status: 'stopped' });
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.card-connect')?.textContent).toContain('Start and connect');
    expect(root.querySelector('[aria-label="Start playroom demo"]')).toBeNull();
    expect(fixture.componentInstance.menuItems().map((item) => item.label)).toContain('Start');
    expect(fixture.componentInstance.connectMenuItems().map((item) => item.label)).toEqual([
      'Connect with other options…',
    ]);
    const connect = vi.fn();
    const start = vi.fn();
    fixture.componentInstance.connectRoom.subscribe(connect);
    fixture.componentInstance.startRoom.subscribe(start);
    (
      root.querySelector('[aria-label="Start and connect to playroom demo"]') as HTMLElement
    ).click();
    expect(connect).toHaveBeenCalledWith('demo');
    expect(start).not.toHaveBeenCalled();
  });

  it('keeps Start where acloud would refuse a stopped room that someone else owns', () => {
    const fixture = card({ status: 'stopped', owner: 'sam' });
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('[aria-label="Start playroom demo"]')).not.toBeNull();
    expect(root.textContent).not.toContain('Start and connect');
  });
});

describe('Create similar card action', () => {
  it('emits the source room name from the overflow menu', () => {
    const fixture = TestBed.createComponent(PlayroomCardComponent);
    fixture.componentRef.setInput('room', room);
    const component = fixture.componentInstance;
    const emitted = vi.fn();
    component.createSimilarRoom.subscribe(emitted);
    component
      .menuItems()
      .find((item) => item.label === 'Create similar')
      ?.command?.({});
    expect(emitted).toHaveBeenCalledWith(room.name);
  });
});

describe('Keep running card actions', () => {
  const available = { Available: true, Hint: '' };
  const idleStop = (extra: Partial<IdleStop> = {}): IdleStop => ({
    state: 'on',
    timeout: '1h',
    lastActivity: null,
    lastReason: '',
    holdUntil: null,
    stopsAt: null,
    stoppedAt: null,
    ...extra,
  });
  const labels = (component: PlayroomCardComponent) =>
    component.menuItems().map((item) => item.label);

  function render(extra: Partial<Playroom>, support: typeof available | null = available) {
    const fixture = TestBed.createComponent(PlayroomCardComponent);
    fixture.componentRef.setInput('room', { ...room, idleStop: idleStop(), ...extra });
    fixture.componentRef.setInput('holdSupport', support);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  it('offers Keep running… and emits the room name', () => {
    const component = render({});
    const emitted = vi.fn();
    component.keepRoomRunning.subscribe(emitted);
    expect(labels(component)).toContain('Keep running…');
    expect(labels(component)).not.toContain('Stop keeping running');
    component
      .menuItems()
      .find((item) => item.label === 'Keep running…')
      ?.command?.({});
    expect(emitted).toHaveBeenCalledWith('demo');
  });

  it('offers Stop keeping running while a hold is active', () => {
    const holdUntil = new Date(Date.now() + 60 * 60_000).toISOString();
    const component = render({ idleStop: idleStop({ holdUntil, stopsAt: holdUntil }) });
    const emitted = vi.fn();
    component.stopKeepingRoomRunning.subscribe(emitted);
    component
      .menuItems()
      .find((item) => item.label === 'Stop keeping running')
      ?.command?.({});
    expect(emitted).toHaveBeenCalledWith('demo');
  });

  it('shows it disabled with the acloud it needs when acloud is too old', () => {
    const component = render(
      { idleStop: null },
      { Available: false, Hint: 'Needs acloud 0.42.0-beta.3 or later' },
    );
    const item = component.menuItems().find((entry) => entry.label === 'Keep running…');
    expect(item?.disabled).toBe(true);
    expect(item?.['title']).toBe('Needs acloud 0.42.0-beta.3 or later');
  });

  it('has no hold entries on a stopped room or before the acloud features are known', () => {
    expect(labels(render({ status: 'stopped' }))).not.toContain('Keep running…');
    expect(labels(render({}, null))).not.toContain('Keep running…');
  });
});

describe('Card selection', () => {
  it('selects on Command-click, Shift-click and keyboard without opening details', async () => {
    vi.useFakeTimers();
    try {
      const fixture = TestBed.createComponent(PlayroomCardComponent);
      fixture.componentRef.setInput('room', room);
      fixture.componentRef.setInput('currentUser', 'me');
      const component = fixture.componentInstance;
      const select = vi.fn();
      const open = vi.fn();
      component.selectRoom.subscribe(select);
      component.openRoom.subscribe(open);
      fixture.detectChanges();
      const card = fixture.nativeElement.querySelector('article');
      card.dispatchEvent(new MouseEvent('click', { bubbles: true, metaKey: true }));
      expect(select).toHaveBeenLastCalledWith({ name: 'demo', shiftKey: false });
      card.dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
      expect(select).toHaveBeenLastCalledWith({ name: 'demo', shiftKey: true });
      fixture.componentRef.setInput('selectMode', true);
      fixture.detectChanges();
      card.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
      expect(select).toHaveBeenCalledTimes(3);
      const checkbox = fixture.nativeElement.querySelector(
        'input[type=checkbox]',
      ) as HTMLInputElement;
      checkbox.click();
      expect(select).toHaveBeenCalledTimes(4);
      await vi.advanceTimersByTimeAsync(500);
      expect(open).not.toHaveBeenCalled();
      fixture.componentRef.setInput('currentUser', 'someone-else');
      fixture.detectChanges();
      expect(checkbox.disabled).toBe(true);
      card.click();
      expect(select).toHaveBeenCalledTimes(4);
      fixture.destroy();
    } finally {
      vi.useRealTimers();
    }
  });
});
