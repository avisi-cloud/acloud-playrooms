import { EnvironmentService } from '../../../../core/services/environment';
import { templateFromCreateForm } from '../../../../shared/utils/playroom-template';
import { vi } from 'vitest';

import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';
import { PlayroomDefaultsService } from '../../../../core/services/playroom-defaults';
import { PlayroomLifecycleService } from '../../../../core/services/playroom-lifecycle';
import { PlayroomStateService } from '../../../../core/services/playroom-state';
import { UiSessionService } from '../../../../core/services/ui-session';
import { ToastService } from '../../../../core/services/toast';
import { wailsApi } from '../../../../core/services/wails-api';
import {
  blankCreateForm,
  createFormFromRoom,
  listingToRoom,
  readCache,
  updateCache,
} from '../../../../shared/utils';
import { CreatePlayroomDrawerComponent } from './create-playroom-drawer';

function drawer() {
  return TestBed.createComponent(CreatePlayroomDrawerComponent).componentInstance;
}

/** What `playroom config` reports when the user has set these on the Defaults screen. */
async function configureDefaults(values: Record<string, string>): Promise<PlayroomDefaultsService> {
  vi.spyOn(wailsApi, 'getPlayroomDefaults').mockResolvedValue(
    Object.entries(values).map(([Key, Value]) => ({ Key, Value, Builtin: '', Source: 'config' })),
  );
  const defaults = TestBed.inject(PlayroomDefaultsService);
  await defaults.loadConfiguredDefaultsOnce();
  return defaults;
}

const DIND_IMAGE = {
  Name: 'claude-code-dind',
  Reference: 'registry/claude-code-dind:latest',
  Description: 'Docker',
  IsDefault: false,
  RequiresPrivileged: true,
};

describe('Create playroom drawer', () => {
  it('applies templates through the current form and requires privileged acknowledgement again', () => {
    const component = drawer();
    component.form = { ...blankCreateForm('current'), name: 'new-room' };
    component.templateSaved = true;
    const template = templateFromCreateForm('Docker', {
      ...blankCreateForm('other'),
      image: 'base',
      privileged: true,
      acknowledgePrivileged: false,
      ports: ['8080:80'],
    });
    component.applyTemplate(template);
    expect(component.toInput()).toMatchObject({
      Name: 'new-room',
      Playhouse: 'current',
      Image: 'base',
      Privileged: false,
      Ports: ['8080:80'],
    });
    expect(component.form.privileged).toBe(true);
    expect(component.templateSaved).toBe(false);
    expect(component.canCreate()).toBe(false);
    expect(component.blockingError()).toContain('Confirm');
    component.form.acknowledgePrivileged = true;
    expect(component.canCreate()).toBe(true);
    expect(component.toInput().Privileged).toBe(true);
  });

  beforeEach(async () => {
    // An in-memory localStorage, so the remembered mode cannot leak between tests.
    let stored: string | null = null;
    vi.stubGlobal('localStorage', {
      getItem: vi.fn(() => stored),
      setItem: vi.fn((_key: string, value: string) => {
        stored = value;
      }),
    });
    await TestBed.configureTestingModule({
      imports: [CreatePlayroomDrawerComponent],
      providers: [MessageService, provideRouter([])],
    }).compileComponents();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  // A blank profile leaves --capabilities off. Without an option for it, the
  // select rendered empty and a picked profile could not be undone.
  it('offers your default first, and has a hint for every profile', () => {
    const options = drawer().capabilitiesOptions;
    expect(options[0]).toMatchObject({ id: '', label: 'Your default' });
    expect(options.every((option) => option.hint.length > 0)).toBe(true);
  });

  it('goes from the image error to the Options step with the advanced section open', () => {
    const component = drawer();
    component.form.name = 'demo';
    component.goToPrivilegedModeOnOptionsStep();
    expect(component.stepKey()).toBe('options');
    expect(component.advancedSecurityOpenedFromImageError).toBe(true);
  });

  it('stays on Basics while the name is invalid, so the name error shows first', () => {
    const component = drawer();
    component.form.name = '';
    component.goToPrivilegedModeOnOptionsStep();
    expect(component.stepKey()).toBe('basics');
    expect(component.touched).toBe(true);
  });

  it('blocks Create on a git repository acloud would not clone, but not on a missing token', () => {
    const component = drawer();
    component.form.name = 'demo';
    component.form.git = ['git@github.com:org/tool.git'];
    expect(component.canCreate()).toBe(false);
    expect(component.blockingError()).toBe('Fix the git repositories under Forwarding.');
    component.form.git = ['https://github.com/org/tool.git', ''];
    expect(component.canCreate()).toBe(true);
    expect(component.blockingError()).toBe('');
  });

  describe('name checks while typing', () => {
    it('shows taken names before blur and blocks both Next and Create', () => {
      const component = drawer();
      component.form.playhouse = 'playhouse-demo';
      component.form.name = 'demo';
      const state = TestBed.inject(PlayroomStateService);
      state.setRooms([listingToRoom({ Name: 'demo' }, 'playhouse-demo')]);
      expect(component.touched).toBe(false);
      expect(component.nameError()).toBe('Already used in this playhouse');
      expect(component.canCreate()).toBe(false);
      component.switchToAdvancedMode();
      component.next();
      expect(component.step).toBe(0);
      component.form.name = 'another';
      expect(component.nameError()).toBe('');
      expect(component.canCreate()).toBe(true);
    });

    it('only matches the same playhouse and reacts to room-list changes', () => {
      const component = drawer();
      component.form.playhouse = 'playhouse-demo';
      component.form.name = 'demo';
      const state = TestBed.inject(PlayroomStateService);
      state.setRooms([listingToRoom({ Name: 'demo' }, 'other')]);
      expect(component.nameError()).toBe('');
      state.setRooms([listingToRoom({ Name: 'demo' }, 'playhouse-demo')]);
      expect(component.nameError()).toBe('Already used in this playhouse');
      state.setRooms([]);
      expect(component.nameError()).toBe('');
    });

    it('offers and applies a cleaned name, then checks whether it is taken', () => {
      const component = drawer();
      component.form.name = 'My_API Room!';
      component.form.playhouse = 'ph';
      TestBed.inject(PlayroomStateService).setRooms([listingToRoom({ Name: 'my-api-room' }, 'ph')]);
      expect(component.nameError()).toContain('lowercase');
      expect(component.nameSuggestion()).toBe('my-api-room');
      component.useNameSuggestion();
      expect(component.form.name).toBe('my-api-room');
      expect(component.nameError()).toBe('Already used in this playhouse');
      expect(component.nameSuggestion()).toBe('');
    });

    it('offers no invalid suggestion and waits until blur for an empty name', () => {
      const component = drawer();
      expect(component.nameError()).toBe('');
      component.touched = true;
      expect(component.nameError()).toBe('name is required');
      for (const name of ['!!!', 'a'.repeat(51)]) {
        component.form.name = name;
        expect(component.nameSuggestion()).toBe('');
        expect(component.canCreate()).toBe(false);
      }
    });
  });

  it('opens a supplied form in Advanced instead of a draft, preserving copied values after defaults load', async () => {
    const defaults = await configureDefaults({
      image: 'default-image',
      storage: '50Gi',
      'ssh-key': '~/.ssh/demo',
      'read-only': 'false',
    });
    vi.spyOn(wailsApi, 'listPlayroomImages').mockResolvedValue([]);
    const state = TestBed.inject(PlayroomStateService);
    state.selectPlayhouse('ph');
    TestBed.tick();
    const session = TestBed.inject(UiSessionService);
    session.remember('create', { form: { ...blankCreateForm('ph'), name: 'old-draft' }, step: 3 });
    const initialForm = createFormFromRoom(
      listingToRoom({ Name: 'source', Image: 'copied-image', CPURequest: '2' }, 'ph'),
    );
    const fixture = TestBed.createComponent(CreatePlayroomDrawerComponent);
    fixture.componentRef.setInput('playhouse', 'ph');
    fixture.componentRef.setInput('initialForm', initialForm);
    fixture.componentRef.setInput('notCopiedHint', 'Not copied: SSH key');
    fixture.componentRef.setInput('visible', true);
    fixture.detectChanges();
    await fixture.whenStable();
    const component = fixture.componentInstance;
    expect(component.mode).toBe('advanced');
    expect(component.step).toBe(0);
    expect(component.form).toMatchObject({ ...blankCreateForm('ph', defaults), ...initialForm });
    expect(document.body.textContent).toContain('Not copied: SSH key');
    expect(component.form.acknowledgePrivileged).toBe(false);
    component.form.name = 'new-draft';
    component.close();
    expect(session.recall('create')).toMatchObject({
      form: { name: 'new-draft' },
      notCopiedHint: 'Not copied: SSH key',
    });
    expect(initialForm.name).toBe('');
    fixture.destroy();
  });

  describe('Easy and Advanced', () => {
    it('opens in Easy mode when nothing is remembered', () => {
      expect(drawer().mode).toBe('easy');
    });

    it('renders Easy without steps, and Advanced with them and a way back', async () => {
      vi.spyOn(wailsApi, 'listPlayroomImages').mockResolvedValue([]);
      vi.spyOn(wailsApi, 'getPlayroomDefaults').mockResolvedValue([]);
      const fixture = TestBed.createComponent(CreatePlayroomDrawerComponent);
      fixture.componentRef.setInput('playhouse', 'playhouse-demo');
      fixture.componentRef.setInput('visible', true);
      fixture.detectChanges();
      await fixture.whenStable();
      const drawerText = () => document.body.textContent ?? '';

      expect(drawerText()).toContain('Show advanced options');
      expect(drawerText()).toContain('Everything else uses your defaults.');
      expect(document.body.querySelector('app-wizard-stepper')).toBeNull();

      fixture.componentInstance.switchToAdvancedMode();
      fixture.detectChanges();

      expect(document.body.querySelector('app-wizard-stepper')).not.toBeNull();
      expect(drawerText()).toContain('Back to easy mode');
      fixture.destroy();
    });

    it('starts with the form and offers Save as template only where the form ends', async () => {
      vi.spyOn(wailsApi, 'listPlayroomImages').mockResolvedValue([]);
      vi.spyOn(wailsApi, 'getPlayroomDefaults').mockResolvedValue([]);
      vi.spyOn(wailsApi, 'getPlayroomTemplates').mockResolvedValue([]);
      const fixture = TestBed.createComponent(CreatePlayroomDrawerComponent);
      fixture.componentRef.setInput('playhouse', 'playhouse-demo');
      fixture.componentRef.setInput('visible', true);
      fixture.detectChanges();
      await fixture.whenStable();
      const saveField = () => document.body.querySelector('#save-template-name');

      expect(document.body.querySelector('.template-controls')).toBeNull();
      expect(saveField()).not.toBeNull();

      const component = fixture.componentInstance;
      component.switchToAdvancedMode();
      fixture.detectChanges();
      expect(component.stepKey()).toBe('basics');
      expect(saveField()).toBeNull();

      component.step = component.steps.length - 1;
      fixture.debugElement.injector.get(ChangeDetectorRef).markForCheck();
      fixture.detectChanges();
      expect(component.stepKey()).toBe('review');
      expect(saveField()).not.toBeNull();
      fixture.destroy();
    });

    it('remembers the chosen mode for the next time the drawer is made', () => {
      drawer().switchToAdvancedMode();
      expect(readCache().createPlayroomMode).toBe('advanced');
      expect(drawer().mode).toBe('advanced');

      drawer().switchToEasyMode();
      expect(drawer().mode).toBe('easy');
    });

    it('opens in Easy mode when asked to, even with Advanced remembered', () => {
      vi.spyOn(wailsApi, 'listPlayroomImages').mockResolvedValue([]);
      vi.spyOn(wailsApi, 'getPlayroomDefaults').mockResolvedValue([]);
      updateCache({ createPlayroomMode: 'advanced' });
      const fixture = TestBed.createComponent(CreatePlayroomDrawerComponent);
      expect(fixture.componentInstance.mode).toBe('advanced');

      fixture.componentRef.setInput('openInEasyMode', true);
      fixture.componentRef.setInput('visible', true);
      fixture.detectChanges();

      expect(fixture.componentInstance.mode).toBe('easy');
      fixture.destroy();
    });

    it('lands on Basics with everything filled in when switching to Advanced', () => {
      const component = drawer();
      component.form.name = 'demo';
      component.form.storage = '50Gi';
      component.step = 3;

      component.switchToAdvancedMode();

      expect(component.stepKey()).toBe('basics');
      expect(component.form.name).toBe('demo');
      expect(component.form.storage).toBe('50Gi');
    });

    it('keeps the form when going back to Easy', () => {
      const component = drawer();
      component.switchToAdvancedMode();
      component.form.env = ['ANTHROPIC_API_KEY'];

      component.switchToEasyMode();

      expect(component.form.env).toEqual(['ANTHROPIC_API_KEY']);
    });

    it('sends exactly the same input in both modes for the same form', () => {
      const component = drawer();
      component.form = {
        ...blankCreateForm('playhouse-demo'),
        name: 'demo',
        storage: '50Gi',
        env: ['ANTHROPIC_API_KEY'],
        ports: ['3000'],
        noWait: true,
        privileged: true,
        acknowledgePrivileged: true,
      };
      const inputInEasyMode = component.toInput();

      component.switchToAdvancedMode();

      expect(component.toInput()).toEqual(inputInEasyMode);
    });
  });

  it('keeps an applied template when defaults arrive, even if it matched the initial form', async () => {
    let finishDefaults = (_entries: Awaited<ReturnType<typeof wailsApi.getPlayroomDefaults>>) => {};
    vi.spyOn(wailsApi, 'getPlayroomDefaults').mockReturnValue(
      new Promise((resolve) => {
        finishDefaults = resolve;
      }),
    );
    vi.spyOn(wailsApi, 'listPlayroomImages').mockResolvedValue([]);
    vi.spyOn(wailsApi, 'getPlayroomTemplates').mockResolvedValue([]);
    const fixture = TestBed.createComponent(CreatePlayroomDrawerComponent);
    fixture.componentRef.setInput('playhouse', 'ph');
    fixture.componentRef.setInput('visible', true);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    const image = component.form.image;
    component.applyTemplate(templateFromCreateForm('Built-in options', component.form));
    finishDefaults([{ Key: 'image', Value: 'different-image', Builtin: '', Source: 'config' }]);
    await TestBed.inject(PlayroomDefaultsService).loadConfiguredDefaultsOnce();
    await fixture.whenStable();
    expect(component.form.image).toBe(image);
    fixture.destroy();
  });

  it('seeds unreported values from late defaults without replacing copied values', async () => {
    let finishDefaults = (_entries: Awaited<ReturnType<typeof wailsApi.getPlayroomDefaults>>) => {};
    vi.spyOn(wailsApi, 'getPlayroomDefaults').mockReturnValue(
      new Promise((resolve) => {
        finishDefaults = resolve;
      }),
    );
    vi.spyOn(wailsApi, 'listPlayroomImages').mockResolvedValue([]);
    const fixture = TestBed.createComponent(CreatePlayroomDrawerComponent);
    fixture.componentRef.setInput('playhouse', 'ph');
    fixture.componentRef.setInput('initialForm', { name: '', image: 'copied-image', cpuReq: '2' });
    fixture.componentRef.setInput('visible', true);
    fixture.detectChanges();
    finishDefaults([
      { Key: 'image', Value: 'default-image', Builtin: '', Source: 'config' },
      { Key: 'storage', Value: '50Gi', Builtin: '', Source: 'config' },
    ]);
    await TestBed.inject(PlayroomDefaultsService).loadConfiguredDefaultsOnce();
    await fixture.whenStable();
    expect(fixture.componentInstance.form).toMatchObject({
      name: '',
      image: 'copied-image',
      cpuReq: '2',
      storage: '50Gi',
    });
    fixture.destroy();
  });

  describe('Size', () => {
    it('sets the four resource fields when a size is chosen', () => {
      const component = drawer();
      component.chooseSize('medium');
      expect(component.form).toMatchObject({
        cpuReq: '500m',
        cpuLim: '4',
        memReq: '4Gi',
        memLim: '4Gi',
      });
      expect(component.selectedSize()).toBe('medium');
    });

    it('reads a hand-edited value as Custom, and leaves it alone when Custom is chosen', () => {
      const component = drawer();
      component.chooseSize('small');
      component.form.cpuLim = '3';

      expect(component.selectedSize()).toBe('custom');
      component.chooseSize('custom');
      expect(component.form.cpuLim).toBe('3');
    });

    it('restores the values the form was seeded with when Your defaults is chosen', async () => {
      const defaults = await configureDefaults({ 'cpu-request': '1', 'memory-limit': '6Gi' });
      const component = drawer();
      component.form = blankCreateForm('playhouse-demo', defaults);
      expect(component.selectedSize()).toBe('defaults');

      component.chooseSize('large');
      component.chooseSize('defaults');

      expect(component.form).toMatchObject({ cpuReq: '1', memLim: '6Gi' });
      expect(component.selectedSize()).toBe('defaults');
    });
  });

  describe('advanced options changed from your defaults', () => {
    it('counts nothing on a form that is still on your defaults', () => {
      const component = drawer();
      component.form.name = 'demo';
      component.form.image = 'claude-code';
      component.chooseSize('large');
      expect(component.countAdvancedOptionsDifferentFromDefaults()).toBe(0);
    });

    it('counts every advanced option that will be sent differently', () => {
      const component = drawer();
      component.form.storage = '50Gi';
      component.form.env = ['ANTHROPIC_API_KEY'];
      component.form.noWait = true;
      expect(component.countAdvancedOptionsDifferentFromDefaults()).toBe(3);
    });

    it('does not count a change that sends nothing different', () => {
      const component = drawer();
      component.form.env = ['', ''];
      // Not sent until acknowledged; the acknowledgement is what blocks Create instead.
      component.form.privileged = true;
      expect(component.countAdvancedOptionsDifferentFromDefaults()).toBe(0);
    });
  });

  describe('NodePort SSH', () => {
    it('is sent for a playroom that is not a NodePort one', () => {
      const component = drawer();
      component.form.exposure = 'portforward';
      component.form.nodePortSSH = true;
      expect(component.toInput().NodePortSSH).toBe(true);
    });

    // acloud refuses --nodeport-ssh on a nodeport room, whose SSH already is one.
    it('is not sent for a NodePort playroom', () => {
      const component = drawer();
      component.form.exposure = 'nodeport';
      component.form.nodePortSSH = true;
      expect(component.toInput().NodePortSSH).toBe(false);
    });

    // Sending --nodeport-ssh=false would stop acloud adding it for a NodePort default path.
    it('says acloud adds it anyway when your default connection path is NodePort', async () => {
      await configureDefaults({ via: 'nodeport' });
      const component = drawer();
      component.form.exposure = 'tailscale';
      component.form.nodePortSSH = false;
      expect(component.nodePortSSHHint()).toContain('Your default connection path is NodePort');
      expect(component.toInput().NodePortSSH).toBe(false);
    });

    it('mentions the playhouse default while it is off and yours is not NodePort', () => {
      const component = drawer();
      component.form.exposure = 'tailscale';
      component.form.nodePortSSH = false;
      expect(component.nodePortSSHHint()).toContain('playhouse connects via NodePort');
    });
  });

  describe('an image that needs privileged mode', () => {
    it('shows the error in Easy before anything is touched, with Create disabled', () => {
      const component = drawer();
      component.images = [DIND_IMAGE];
      component.form.name = 'demo';
      component.form.image = 'claude-code-dind';

      expect(component.touched).toBe(false);
      expect(component.imageErrorShown()).toContain('needs privileged mode');
      expect(component.canCreate()).toBe(false);
    });

    it('waits for Next on the Basics step, as before', () => {
      const component = drawer();
      component.switchToAdvancedMode();
      component.images = [DIND_IMAGE];
      component.form.name = 'demo';
      component.form.image = 'claude-code-dind';

      expect(component.imageErrorShown()).toBe('');
    });

    it('switches from Easy to the privileged toggle on the Options step', () => {
      const component = drawer();
      component.images = [DIND_IMAGE];
      component.form.name = 'demo';
      component.form.image = 'claude-code-dind';

      component.goToPrivilegedModeOnOptionsStep();

      expect(component.mode).toBe('advanced');
      expect(component.stepKey()).toBe('options');
      expect(component.advancedSecurityOpenedFromImageError).toBe(true);
    });
  });

  it('creates from Easy with the name, image and size, and your defaults for the rest', async () => {
    const defaults = await configureDefaults({
      storage: '50Gi',
      'ssh-key': '~/.ssh/work',
      'proxy-group': 'team',
      'read-only': 'false',
      capabilities: 'standard',
      'workspace-namespace': 'true',
      'wait-timeout': '30m',
    });
    TestBed.inject(PlayroomStateService).selectPlayhouse('playhouse-demo');
    vi.spyOn(TestBed.inject(PlayroomLifecycleService), 'reload').mockResolvedValue([]);
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const createPlayroom = vi.spyOn(wailsApi, 'createPlayroom').mockResolvedValue(undefined);

    const component = drawer();
    component.form = blankCreateForm('playhouse-demo', defaults);
    component.form.name = 'demo';
    component.form.image = 'claude-code';
    component.chooseSize('small');
    expect(component.mode).toBe('easy');
    await component.create();

    expect(createPlayroom).toHaveBeenCalledWith(expect.any(String), {
      Name: 'demo',
      Playhouse: 'playhouse-demo',
      Image: 'claude-code',
      Storage: '50Gi',
      CPURequest: '250m',
      CPULimit: '2',
      MemoryRequest: '2Gi',
      MemoryLimit: '2Gi',
      SSHKey: '~/.ssh/work',
      EnvVars: [],
      GitRepos: [],
      Copies: [],
      Ports: [],
      ProxyGroup: 'team',
      Exposure: '',
      NodePortSSH: false,
      Capabilities: 'standard',
      CapAdd: [],
      Ephemeral: false,
      ReadOnly: false,
      Privileged: false,
      WorkspaceNamespace: true,
      NoWait: false,
      WaitTimeout: '30m',
      ForceInstall: false,
    });
  });

  it('closes before creation finishes, survives destruction and keeps navigation where it is', async () => {
    TestBed.inject(PlayroomStateService).selectPlayhouse('playhouse-demo');
    const actions = TestBed.inject(PlayroomLifecycleService);
    TestBed.tick();
    vi.spyOn(actions, 'reload').mockResolvedValue([]);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate');
    const toast = vi.spyOn(TestBed.inject(ToastService), 'toast');
    let finishCommand = () => {};
    vi.spyOn(wailsApi, 'createPlayroom').mockReturnValue(
      new Promise<void>((resolve) => {
        finishCommand = resolve;
      }),
    );
    const fixture = TestBed.createComponent(CreatePlayroomDrawerComponent);
    const component = fixture.componentInstance;
    component.form = { ...blankCreateForm('playhouse-demo'), name: 'demo' };
    component.visible = true;
    const visibleChange = vi.fn();
    component.visibleChange.subscribe(visibleChange);

    component.create();

    expect(component.visible).toBe(false);
    expect(visibleChange).toHaveBeenCalledWith(false);
    expect(actions.pendingOperation('demo')).toBe('Creating');
    expect(TestBed.inject(UiSessionService).recall('create')).toMatchObject({
      form: { name: 'demo' },
    });
    fixture.destroy();
    finishCommand();
    await vi.waitFor(() => expect(actions.pendingOperation('demo')).toBe(''));
    expect(toast).toHaveBeenCalledWith('Created "demo"', 'ok', expect.any(String));
    expect(TestBed.inject(UiSessionService).recall('create')).toBeUndefined();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('allows dismissal while the same room is still being created', async () => {
    TestBed.inject(PlayroomStateService).selectPlayhouse('playhouse-demo');
    const actions = TestBed.inject(PlayroomLifecycleService);
    TestBed.tick();
    vi.spyOn(actions, 'reload').mockResolvedValue([]);
    let finishCommand = () => {};
    vi.spyOn(wailsApi, 'createPlayroom').mockReturnValue(
      new Promise<void>((resolve) => {
        finishCommand = resolve;
      }),
    );
    const component = drawer();
    component.form = { ...blankCreateForm('playhouse-demo'), name: 'demo' };
    actions.startCreate(component.form);
    component.visible = true;
    expect(component.submitting).toBe(true);
    component.close();
    expect(component.visible).toBe(false);
    finishCommand();
    await vi.waitFor(() => expect(actions.pendingOperation('demo')).toBe(''));
  });
});

describe('Create environment confirmation', () => {
  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [CreatePlayroomDrawerComponent],
      providers: [MessageService, provideRouter([])],
    }).compileComponents();
  });
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  function readyDrawer() {
    const component = drawer();
    component.visible = true;
    component.form = { ...blankCreateForm('playhouse-demo'), name: 'demo', env: ['MISSING_KEY'] };
    return component;
  }

  it('passes Git token consent only when enabled and blocks unavailable tokens with a remedy', async () => {
    const component = readyDrawer();
    component.form.env = [];
    component.form.git = ['https://github.com/team/repo'];
    const check = vi.spyOn(wailsApi, 'checkGitTokens').mockResolvedValue({
      Presence: [
        { Repository: component.form.git[0], Provider: 'GitHub', Status: 'not available' },
      ],
      Problem: 'GitHub token not available; run gh auth login --hostname github.com',
    });
    const start = vi
      .spyOn(TestBed.inject(PlayroomLifecycleService), 'startCreate')
      .mockReturnValue(true);
    expect(component.toInput().PassGitTokens).toBeUndefined();
    expect(check).not.toHaveBeenCalled();
    TestBed.inject(EnvironmentService).setPassGitTokens(true);
    component.create();
    await vi.waitFor(() => expect(component.submitFailure).toContain('gh auth login'));
    expect(start).not.toHaveBeenCalled();
    expect(component.gitTokenPresence[0].Status).toBe('not available');
    check.mockResolvedValue({
      Presence: [
        { Repository: component.form.git[0], Provider: 'GitHub', Status: 'passed from gh' },
      ],
      Problem: '',
    });
    vi.spyOn(wailsApi, 'getEnvironmentPresence').mockResolvedValue([]);
    component.create();
    await vi.waitFor(() => expect(start).toHaveBeenCalled());
    expect(check).toHaveBeenCalledWith(component.form.git, []);
    expect(start).toHaveBeenCalledWith(
      component.form,
      expect.objectContaining({ PassGitTokens: true }),
      expect.any(Function),
    );
  });

  it('ignores a stale Git token check after repository changes', async () => {
    const component = readyDrawer();
    component.form.env = [];
    component.form.git = ['https://github.com/team/repo'];
    TestBed.inject(EnvironmentService).setPassGitTokens(true);
    let finish!: (value: { Presence: []; Problem: string }) => void;
    vi.spyOn(wailsApi, 'checkGitTokens').mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const start = vi
      .spyOn(TestBed.inject(PlayroomLifecycleService), 'startCreate')
      .mockReturnValue(true);
    component.create();
    component.form.git = ['https://gitlab.example/other/repo'];
    finish({ Presence: [], Problem: '' });
    await vi.waitFor(() => expect(component.checkingEnvironment).toBe(false));
    expect(start).not.toHaveBeenCalled();
  });

  it('asks before creating, cancels safely, then sends only the confirmed key', async () => {
    vi.spyOn(wailsApi, 'getEnvironmentPresence').mockResolvedValue([
      { Key: 'MISSING_KEY', Set: false },
    ]);
    const start = vi
      .spyOn(TestBed.inject(PlayroomLifecycleService), 'startCreate')
      .mockReturnValue(true);
    const component = readyDrawer();
    component.create();
    await vi.waitFor(() => expect(component.missingEnvironment).toEqual(['MISSING_KEY']));
    expect(start).not.toHaveBeenCalled();
    component.cancelMissingEnvironment();
    expect(start).not.toHaveBeenCalled();
    component.create();
    await vi.waitFor(() => expect(component.missingEnvironment).toEqual(['MISSING_KEY']));
    component.confirmMissingEnvironment();
    expect(start).toHaveBeenCalledWith(
      component.form,
      expect.objectContaining({
        EnvVars: ['MISSING_KEY'],
        MissingEnvironmentConfirmed: ['MISSING_KEY'],
      }),
      expect.any(Function),
    );
    expect(component.visible).toBe(false);
  });

  it('creates without confirmation when a bare key is set', async () => {
    vi.spyOn(wailsApi, 'getEnvironmentPresence').mockResolvedValue([
      { Key: 'MISSING_KEY', Set: true },
    ]);
    const start = vi
      .spyOn(TestBed.inject(PlayroomLifecycleService), 'startCreate')
      .mockReturnValue(true);
    const component = readyDrawer();
    component.create();
    await vi.waitFor(() => expect(start).toHaveBeenCalled());
    expect(component.missingEnvironment).toEqual([]);
  });

  it('blocks failed checks and ignores stale confirmations after form changes', async () => {
    const check = vi
      .spyOn(wailsApi, 'getEnvironmentPresence')
      .mockRejectedValue(new Error('shell failed'));
    const start = vi
      .spyOn(TestBed.inject(PlayroomLifecycleService), 'startCreate')
      .mockReturnValue(true);
    const component = readyDrawer();
    component.create();
    await vi.waitFor(() => expect(component.submitFailure).toContain('Could not check'));
    expect(start).not.toHaveBeenCalled();
    check.mockResolvedValue([{ Key: 'MISSING_KEY', Set: false }]);
    component.create();
    await vi.waitFor(() => expect(component.missingEnvironment).toEqual(['MISSING_KEY']));
    component.form.env = ['OTHER_KEY'];
    component.confirmMissingEnvironment();
    expect(start).not.toHaveBeenCalled();
  });
  it('ignores a delayed check after dismissal and reopening', async () => {
    let finishCheck!: (presence: { Key: string; Set: boolean }[]) => void;
    vi.spyOn(wailsApi, 'getEnvironmentPresence').mockReturnValue(
      new Promise((resolve) => {
        finishCheck = resolve;
      }),
    );
    const start = vi
      .spyOn(TestBed.inject(PlayroomLifecycleService), 'startCreate')
      .mockReturnValue(true);
    const component = readyDrawer();
    component.create();
    component.close();
    component.visible = true;
    finishCheck([{ Key: 'MISSING_KEY', Set: true }]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(start).not.toHaveBeenCalled();
  });
});

describe('Create playroom capacity hint', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CreatePlayroomDrawerComponent],
      providers: [MessageService, provideRouter([])],
    }).compileComponents();
  });
  afterEach(() => vi.restoreAllMocks());

  const playhouse = {
    Identity: 'cluster-1',
    Slug: 'playhouse-demo',
    Status: 'active',
    Region: '',
    Version: '',
    LayoutVersion: 12,
    LayoutStatus: 'current',
  };
  const emptyPool = {
    identity: 'pool-1',
    name: 'playrooms',
    labels: { playroom: 'true' },
    clusterIdentity: 'cluster-1',
    nodeSize: 'medium',
    autoScaling: true,
    minSize: 0,
    maxSize: 4,
    availabilityZone: '',
    upgradeStrategy: '',
    securityUpdatesOnJoin: '',
    volumeSize: null,
  };

  async function openedDrawer() {
    const component = drawer();
    component.playhouse = 'playhouse-demo';
    component.visible = true;
    component.form = blankCreateForm('playhouse-demo');
    await component.loadNodePools();
    return component;
  }

  function roomsLoaded(statuses: string[]) {
    const state = TestBed.inject(PlayroomStateService);
    state.selectPlayhouse('playhouse-demo');
    state.setRooms(
      statuses.map((Status) => listingToRoom({ Name: 'r', Status }, 'playhouse-demo')),
    );
    state.markRoomsLoaded('playhouse-demo');
  }

  it('says a new node is needed for an empty pool that scales from zero', async () => {
    vi.spyOn(wailsApi, 'listPlayhouses').mockResolvedValue([playhouse]);
    const read = vi.spyOn(wailsApi, 'listPlayhouseNodePools').mockResolvedValue([emptyPool]);
    roomsLoaded([]);
    const component = await openedDrawer();
    expect(read).toHaveBeenCalledWith('cluster-1');
    expect(component.capacityHint()?.severity).toBe('info');
  });

  it('says nothing until the rooms of this playhouse are known', async () => {
    vi.spyOn(wailsApi, 'listPlayhouses').mockResolvedValue([playhouse]);
    vi.spyOn(wailsApi, 'listPlayhouseNodePools').mockResolvedValue([emptyPool]);
    const component = await openedDrawer();
    expect(component.capacityHint()).toBeNull();
  });

  it('says nothing when the pools cannot be read, and never blocks Create', async () => {
    vi.spyOn(wailsApi, 'listPlayhouses').mockResolvedValue([playhouse]);
    vi.spyOn(wailsApi, 'listPlayhouseNodePools').mockRejectedValue(new Error('offline'));
    roomsLoaded([]);
    const component = await openedDrawer();
    component.form.name = 'demo';
    expect(component.capacityHint()).toBeNull();
    expect(component.canCreate()).toBe(true);
  });

  it('warns for a pool with no nodes without disabling Create', async () => {
    vi.spyOn(wailsApi, 'listPlayhouses').mockResolvedValue([playhouse]);
    vi.spyOn(wailsApi, 'listPlayhouseNodePools').mockResolvedValue([
      { ...emptyPool, autoScaling: false, maxSize: 0 },
    ]);
    roomsLoaded(['Ready']);
    const component = await openedDrawer();
    component.form.name = 'demo';
    expect(component.capacityHint()?.severity).toBe('warn');
    expect(component.canCreate()).toBe(true);
  });
});
