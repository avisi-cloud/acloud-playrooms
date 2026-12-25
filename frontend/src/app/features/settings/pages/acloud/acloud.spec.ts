import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AcloudSessionService } from '../../../../core/services/acloud-session';
import { CliConsoleService } from '../../../../core/services/cli-console';
import { ScopeService } from '../../../../core/services/scope';
import { ToastService } from '../../../../core/services/toast';
import { wailsApi } from '../../../../core/services/wails-api';
import type { AcloudFeatureSupport } from '../../../../core/services/wails-api';
import { AcloudSettingsComponent } from './acloud';

describe('Ephemeral shell settings', () => {
  const operationId = 'ephemeral-shell-operation';
  const version = signal('');
  const currentContext = signal('');
  const switching = signal(false);
  const notify = { show: vi.fn(), failure: vi.fn() };
  let component: AcloudSettingsComponent;

  beforeEach(() => {
    version.set('0.41.0');
    currentContext.set('development');
    switching.set(false);
    notify.show.mockClear();
    notify.failure.mockClear();
    TestBed.configureTestingModule({
      providers: [
        { provide: AcloudSessionService, useValue: { version, featureSupport: () => null } },
        { provide: ScopeService, useValue: { currentContext, switching } },
        {
          provide: CliConsoleService,
          useValue: {
            run: (_title: string, action: (id: string) => Promise<string>) => action(operationId),
          },
        },
        { provide: ToastService, useValue: notify },
      ],
    });
    component = TestBed.createComponent(AcloudSettingsComponent).componentInstance;
  });

  afterEach(() => vi.restoreAllMocks());

  it.each([
    ['', false],
    ['unknown', false],
    ['0.40.99', false],
    ['0.41', true],
    ['0.41.0', true],
    ['v0.41.1+dev', true],
    ['1.0.0', true],
  ])('checks support for version %j', (runningVersion, supported) => {
    version.set(runningVersion);
    expect(component.supportsEphemeralShell()).toBe(supported);
  });

  it('does not send a context change when the context is unavailable or switching', async () => {
    const update = vi.spyOn(wailsApi, 'updateEphemeralShell');
    component.selectedScope.set('this-context');
    currentContext.set('');
    await component.changeEphemeralShell('unset');
    currentContext.set('development');
    switching.set(true);
    await component.changeEphemeralShell('unset');
    expect(update).not.toHaveBeenCalled();
  });

  it('reports the command and operation id after success', async () => {
    const command = 'acloud config ephemeral-shell false --context development';
    const update = vi.spyOn(wailsApi, 'updateEphemeralShell').mockResolvedValue(command);
    component.selectedScope.set('this-context');
    component.selectedValue.set('false');
    await component.changeEphemeralShell('false');
    expect(update).toHaveBeenCalledWith(operationId, 'false', 'development');
    expect(component.selectedValue()).toBeNull();
    expect(notify.show).toHaveBeenCalledWith({
      severity: 'success',
      summary: 'Ephemeral shell updated',
      detail: command,
      data: { operationId },
    });
  });

  it('keeps the selection available to retry after failure', async () => {
    const error = new Error('Could not write config');
    vi.spyOn(wailsApi, 'updateEphemeralShell').mockRejectedValue(error);
    component.selectedValue.set('false');
    await component.changeEphemeralShell('false');
    expect(component.selectedValue()).toBe('false');
    expect(component.canChange()).toBe(true);
    expect(notify.failure).toHaveBeenCalledWith(
      'Could not update ephemeral shell',
      error,
      operationId,
    );
    expect(notify.show).not.toHaveBeenCalled();
  });
});

describe('Acloud config settings', () => {
  const support = signal<AcloudFeatureSupport | null>(null);
  const notify = { failure: vi.fn(), toast: vi.fn() };
  const output = 'current-context: development\nusers: []';

  beforeEach(() => {
    support.set(null);
    notify.failure.mockClear();
    notify.toast.mockClear();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: AcloudSessionService,
          useValue: {
            version: signal('0.42.0'),
            featureSupport: support,
            signingInOrOut: () => false,
            acloudIsMissing: () => false,
          },
        },
        {
          provide: ScopeService,
          useValue: {
            currentContext: signal('development'),
            switching: signal(false),
            contexts: signal([]),
          },
        },
        { provide: CliConsoleService, useValue: {} },
        { provide: ToastService, useValue: notify },
      ],
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('shows the view action only when the installed acloud supports it', async () => {
    vi.spyOn(wailsApi, 'getCredentialStorage').mockResolvedValue({ StoreName: '', Contexts: [] });
    const read = vi.spyOn(wailsApi, 'viewAcloudConfig').mockResolvedValue(output);
    const fixture = TestBed.createComponent(AcloudSettingsComponent);
    fixture.detectChanges();
    await fixture.componentInstance.viewConfig();
    expect(fixture.nativeElement.textContent).not.toContain('View acloud config');

    support.set({
      Available: false,
      FirstVersion: '0.42.0',
      Hint: 'Needs acloud 0.42 or later',
    });
    fixture.detectChanges();
    await fixture.componentInstance.viewConfig();
    expect(fixture.nativeElement.textContent).toContain('Needs acloud 0.42 or later');
    expect(fixture.nativeElement.textContent).not.toContain('View acloud config');
    expect(read).not.toHaveBeenCalled();

    support.set({ Available: true, FirstVersion: '0.42.0', Hint: '' });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('View acloud config');
  });

  it('shows the returned text and supports copying and opening in the editor', async () => {
    vi.spyOn(wailsApi, 'getCredentialStorage').mockResolvedValue({ StoreName: '', Contexts: [] });
    support.set({ Available: true, FirstVersion: '0.42.0', Hint: '' });
    vi.spyOn(wailsApi, 'viewAcloudConfig').mockResolvedValue(output);
    const open = vi.spyOn(wailsApi, 'openAcloudConfigInEditor').mockResolvedValue();
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { userAgent: navigator.userAgent, clipboard: { writeText } });
    const fixture = TestBed.createComponent(AcloudSettingsComponent);
    await fixture.componentInstance.viewConfig();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('pre').textContent).toBe(output);
    await fixture.componentInstance.copyConfig();
    expect(writeText).toHaveBeenCalledWith(output);
    await fixture.componentInstance.openConfigInEditor();
    expect(open).toHaveBeenCalledOnce();
  });

  it('reports read failures and leaves the view available to retry', async () => {
    support.set({ Available: true, FirstVersion: '0.42.0', Hint: '' });
    const error = new Error('acloud config view failed');
    vi.spyOn(wailsApi, 'viewAcloudConfig').mockRejectedValue(error);
    const { componentInstance } = TestBed.createComponent(AcloudSettingsComponent);
    await componentInstance.viewConfig();
    expect(componentInstance.configOutput()).toBeNull();
    expect(componentInstance.loadingConfig()).toBe(false);
    expect(notify.failure).toHaveBeenCalledWith('Could not view the acloud config', error);
  });
});
