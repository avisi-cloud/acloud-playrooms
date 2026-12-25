import { AcloudSessionService } from '../../../../core/services/acloud-session';
import { allFeaturesAvailable, featuresNeedingAcloud042 } from '../../../../core/dummy/fixtures';
import { ConnectWhenReadyService } from '../../../../core/services/connect-when-ready';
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

  it('prefills the configured idle timeout and sends only a different timeout', async () => {
    vi.spyOn(TestBed.inject(AcloudSessionService), 'featureSupport').mockReturnValue(
      allFeaturesAvailable.IdleStop,
    );
    await configureDefaults({ 'idle-timeout': '90m' });
    const component = drawer();
    component.form = { ...blankCreateForm('current'), name: 'new-room' };
    expect(component.idleTimeout()).toBe('90m');
    expect(component.toInput()).not.toHaveProperty('IdleTimeout');

    component.form.idleTimeout = '1h30m';
    expect(component.toInput()).not.toHaveProperty('IdleTimeout');
    component.form.idleTimeout = ' 2h15m ';
    expect(component.toInput().IdleTimeout).toBe('2h15m');
    expect(component.reviewChangedSteps().find(({ key }) => key === 'safety')?.summary).toContain(
      'Idle stop: 2h15m',
    );

    component.form.idleTimeout = 'off';
    expect(component.toInput().IdleTimeout).toBe('off');
    expect(component.canCreate()).toBe(true);
    component.form.idleTimeout = '10m';
    expect(component.canCreate()).toBe(false);
    expect(component.blockingError()).toContain('at least 15 minutes');

    component.form.ephemeral = true;
    expect(component.canCreate()).toBe(true);
    expect(component.toInput()).not.toHaveProperty('IdleTimeout');
    component.form.ephemeral = false;
    expect(component.idleTimeout()).toBe('10m');
  });

  it('leaves idle stop out of the command on an older acloud', () => {
    const support = featuresNeedingAcloud042.IdleStop;
    vi.spyOn(TestBed.inject(AcloudSessionService), 'featureSupport').mockReturnValue(support);
    const component = drawer();
    component.form = { ...blankCreateForm('current'), name: 'new-room', idleTimeout: 'off' };
    expect(component.idleTimeoutDisabledHint()).toBe(support.Hint);
    expect(component.canCreate()).toBe(true);
    expect(component.toInput()).not.toHaveProperty('IdleTimeout');
  });

  it('switches the workspace namespace off and sends only the selected CA mode', () => {
    const component = drawer();
    component.form.workspaceNamespace = true;
    expect(component.toInput()).not.toHaveProperty('HTTPProxyImage');
    component.setHttpProxyEnabled(true);
    expect(component.form.workspaceNamespace).toBe(false);
    expect(component.httpProxyFieldsProblem()).toBe('Enter a proxy image.');
    component.form.httpProxyImage = ' registry.example.test/proxy:latest ';
    component.form.httpProxyEnv = ['TOKEN=sample', ''];
    component.form.httpProxyFiles = ['/demo/proxy.conf:/etc/proxy/proxy.conf'];
    component.setHttpProxyCAMode('generate');
    component.form.httpProxyGenerateCADir = '/etc/proxy/ca';
    expect(component.toInput()).toMatchObject({
      WorkspaceNamespace: false,
      HTTPProxyImage: 'registry.example.test/proxy:latest',
      HTTPProxyEnv: ['TOKEN=sample'],
      HTTPProxyFiles: ['/demo/proxy.conf:/etc/proxy/proxy.conf'],
      HTTPProxyGenerateCADir: '/etc/proxy/ca',
    });
    expect(component.toInput()).not.toHaveProperty('HTTPProxyCAFile');
    component.setHttpProxyCAMode('certificate');
    component.form.httpProxyCAFile = '/demo/ca.pem';
    expect(component.toInput().HTTPProxyCAFile).toBe('/demo/ca.pem');
    expect(component.toInput()).not.toHaveProperty('HTTPProxyGenerateCADir');
    component.setHttpProxyCAMode('none');
    expect(component.toInput()).not.toHaveProperty('HTTPProxyCAFile');
    component.setHttpProxyEnabled(false);
    expect(component.toInput()).not.toHaveProperty('HTTPProxyImage');
  });

  it('validates the proxy path and missing certificate before creating', () => {
    const component = drawer();
    component.setHttpProxyEnabled(true);
    component.form.httpProxyImage = 'test/proxy:1';
    component.form.httpProxyFiles = ['/demo/proxy.conf:etc/proxy.conf'];
    expect(component.httpProxyFieldsProblem()).toContain('absolute path');
    component.form.httpProxyFiles = [];
    component.setHttpProxyCAMode('certificate');
    expect(component.httpProxyFieldsProblem()).toContain('Choose a PEM file');
  });

  // A blank profile leaves --capabilities off. Without an option for it, the
  // select rendered empty and a picked profile could not be undone.
  it('offers your default first, and has a hint for every profile', () => {
    const options = drawer().capabilitiesOptions;
    expect(options[0]).toMatchObject({ id: '', label: 'Your default' });
    expect(options.every((option) => option.hint.length > 0)).toBe(true);
  });

  it('goes from the image error to the Safety step with the advanced section open', () => {
    const component = drawer();
    component.form.name = 'demo';
    component.goToPrivilegedModeOnSafetyStep();
    expect(component.stepKey()).toBe('safety');
    expect(component.advancedSecurityOpenedFromImageError).toBe(true);
  });

  it('stays on Inside while the name is invalid, so the name error shows first', () => {
    const component = drawer();
    component.form.name = '';
    component.goToPrivilegedModeOnSafetyStep();
    expect(component.stepKey()).toBe('inside');
    expect(component.touched).toBe(true);
  });

  it('blocks Create on a git repository acloud would not clone, but not on a missing token', () => {
    const component = drawer();
    component.form.name = 'demo';
    component.form.git = ['git@github.com:org/tool.git'];
    expect(component.canCreate()).toBe(false);
    expect(component.blockingError()).toBe('Fix the git repositories under Inside.');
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
    // A copy starts without a name, so the drawer suggests one.
    expect(component.nameSource).toBe('random');
    expect(component.form).toMatchObject({
      ...blankCreateForm('ph', defaults),
      ...initialForm,
      name: component.form.name,
    });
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

    it('renders Easy without steps, and Advanced with them, with the switch in the header', async () => {
      vi.spyOn(wailsApi, 'listPlayroomImages').mockResolvedValue([]);
      vi.spyOn(wailsApi, 'getPlayroomDefaults').mockResolvedValue([]);
      const fixture = TestBed.createComponent(CreatePlayroomDrawerComponent);
      fixture.componentRef.setInput('playhouse', 'playhouse-demo');
      fixture.componentRef.setInput('visible', true);
      fixture.detectChanges();
      await fixture.whenStable();
      const drawerText = () => document.body.textContent ?? '';
      const modeButton = (name: string) =>
        [...document.body.querySelectorAll<HTMLButtonElement>('.mode-switch button')].find(
          (button) => button.textContent?.trim() === name,
        )!;

      expect(drawerText()).toContain('in playhouse-demo');
      expect(drawerText()).not.toContain('Guided wrapper');
      expect(drawerText()).not.toContain('Show advanced options');
      expect(drawerText()).toContain('Network, safety and the rest use your defaults.');
      expect(modeButton('Easy').getAttribute('aria-pressed')).toBe('true');
      expect(document.body.querySelector('button[aria-label="About Name"]')).not.toBeNull();
      expect(document.body.querySelector('app-step-tabs')).toBeNull();

      modeButton('Advanced').click();
      fixture.detectChanges();

      expect(modeButton('Advanced').getAttribute('aria-pressed')).toBe('true');
      expect(document.body.querySelector('app-step-tabs')).not.toBeNull();
      expect(drawerText()).not.toContain('Back to easy mode');
      modeButton('Easy').click();
      fixture.detectChanges();
      expect(fixture.componentInstance.mode).toBe('easy');
      fixture.destroy();
    });

    it('opens Advanced on Review from Show them in the defaults line', () => {
      const component = drawer();
      component.form.name = 'my-room';
      component.showSettingsOutsideEasy();
      expect(component.mode).toBe('advanced');
      expect(component.stepKey()).toBe('review');
    });

    it('stays on the Inside step when Show them is pressed with a name that is not valid yet', () => {
      const component = drawer();
      component.form.name = '';
      component.showSettingsOutsideEasy();
      expect(component.mode).toBe('advanced');
      expect(component.stepKey()).toBe('inside');
    });

    it('shows the coding tool, repositories, size and name in that order, as tiles', async () => {
      vi.spyOn(wailsApi, 'listPlayroomImages').mockResolvedValue([DIND_IMAGE]);
      vi.spyOn(wailsApi, 'getPlayroomDefaults').mockResolvedValue([]);
      vi.spyOn(wailsApi, 'getPlayroomTemplates').mockResolvedValue([]);
      const fixture = TestBed.createComponent(CreatePlayroomDrawerComponent);
      fixture.componentRef.setInput('playhouse', 'playhouse-demo');
      fixture.componentRef.setInput('visible', true);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      const headings = [...document.body.querySelectorAll('.easy-form .easy-section-heading')].map(
        (heading) => heading.textContent?.trim(),
      );
      expect(headings).toEqual(['Coding tool', 'Repositories', 'Size', 'Name']);
      expect(document.body.querySelector('app-coding-tool-tiles')).not.toBeNull();
      expect(
        document.body.querySelectorAll(
          '[role="radiogroup"][aria-labelledby="create-size-label"] [role="radio"]',
        ),
      ).toHaveLength(5);
      // The line about the machine moved into the ⓘ next to Size.
      expect(document.body.querySelector('.size-meta')).toBeNull();
      expect(document.body.querySelector('button[aria-label="About size"]')).not.toBeNull();
      fixture.destroy();
    });

    it('keeps the step when Advanced is chosen again in the header', () => {
      const component = drawer();
      component.switchToAdvancedMode();
      component.step = 2;
      component.switchToAdvancedMode();
      expect(component.step).toBe(2);
    });

    it('keeps the save-template section out of the form and behind the ⋯ menu', async () => {
      vi.spyOn(wailsApi, 'listPlayroomImages').mockResolvedValue([]);
      vi.spyOn(wailsApi, 'getPlayroomDefaults').mockResolvedValue([]);
      vi.spyOn(wailsApi, 'getPlayroomTemplates').mockResolvedValue([]);
      const fixture = TestBed.createComponent(CreatePlayroomDrawerComponent);
      fixture.componentRef.setInput('playhouse', 'playhouse-demo');
      fixture.componentRef.setInput('visible', true);
      fixture.detectChanges();
      await fixture.whenStable();

      expect(document.body.querySelector('.template-controls')).toBeNull();
      expect(document.body.querySelector('#save-template-name')).toBeNull();
      expect(document.body.textContent).not.toContain('Closing keeps this draft');
      const component = fixture.componentInstance;
      component.openSaveTemplateDialog();
      fixture.detectChanges();
      expect(document.body.querySelector('#save-template-name')).not.toBeNull();
      fixture.destroy();
    });

    it('saves a template from the dialog, closes it and says so', async () => {
      vi.spyOn(wailsApi, 'getPlayroomTemplates').mockResolvedValue([]);
      const component = drawer();
      await component.templates.loadTemplates();
      const toast = TestBed.inject(ToastService);
      const toasted = vi.spyOn(toast, 'toast');
      vi.spyOn(wailsApi, 'savePlayroomTemplates').mockResolvedValue(undefined);
      component.form.name = 'demo';
      component.openSaveTemplateDialog();
      component.templateName = 'Reusable room';

      await component.saveTemplate();

      expect(component.saveTemplateDialogOpen).toBe(false);
      expect(toasted).toHaveBeenCalledWith('Template saved.');
      expect(component.templates.templates().map((template) => template.name)).toContain(
        'Reusable room',
      );
    });

    it('has a tooltip for every option and no always-on hint lines or flag names', async () => {
      vi.spyOn(wailsApi, 'listPlayroomImages').mockResolvedValue([]);
      vi.spyOn(wailsApi, 'getPlayroomDefaults').mockResolvedValue([]);
      const fixture = TestBed.createComponent(CreatePlayroomDrawerComponent);
      fixture.componentRef.setInput('playhouse', 'playhouse-demo');
      fixture.componentRef.setInput('visible', true);
      fixture.detectChanges();
      await fixture.whenStable();
      const component = fixture.componentInstance;
      const changeDetector = fixture.debugElement.injector.get(ChangeDetectorRef);
      component.switchToAdvancedMode();
      for (const step of component.stepKeys.keys()) {
        component.step = step;
        changeDetector.markForCheck();
        fixture.detectChanges();
        expect(document.body.querySelector('.flag-ref')).toBeNull();
      }
      const tipsOf = (step: 'inside' | 'access' | 'safety') => {
        component.step = component.stepKeys.indexOf(step);
        changeDetector.markForCheck();
        fixture.detectChanges();
        return [...document.body.querySelectorAll('app-info-tip button')].map((button) =>
          button.getAttribute('aria-label'),
        );
      };
      expect(tipsOf('inside')).toEqual(
        expect.arrayContaining(['About Environment variables', 'About Copy from your Mac']),
      );
      expect(tipsOf('access')).toEqual(
        expect.arrayContaining([
          'About how your Mac reaches it',
          'About Forwarded ports',
          'About SSH public key',
        ]),
      );
      expect(tipsOf('safety')).toEqual(
        expect.arrayContaining(['About what sudo may do inside', 'About Read-only system files']),
      );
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

    it('lands on Inside with everything filled in when switching to Advanced', () => {
      const component = drawer();
      component.form.name = 'demo';
      component.form.storage = '50Gi';
      component.step = 3;

      component.switchToAdvancedMode();

      expect(component.stepKey()).toBe('inside');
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
      name: fixture.componentInstance.form.name,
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

    it('reads a legacy value as Custom, and leaves it alone when Custom is chosen', () => {
      const component = drawer();
      component.chooseSize('small');
      component.form.cpuLim = '3';

      expect(component.selectedSize()).toBe('custom');
      component.chooseSize('custom');
      expect(component.form.cpuLim).toBe('3');
    });

    it('opens Custom without storing a different size when the form matches a preset', () => {
      const component = drawer();
      component.chooseSize('defaults');
      component.chooseSize('custom');

      expect(component.customSizeOpen).toBe(true);
      expect(component.selectedSize()).toBe('defaults');
      component.form.storage = '50Gi';
      expect(component.selectedSize()).toBe('defaults');

      component.chooseSize('medium');
      expect(component.customSizeOpen).toBe(false);
      expect(component.selectedSize()).toBe('medium');
      expect(component.form.storage).toBe('50Gi');
    });

    it('lowers the Easy guarantees to fit and restores them as the maximum rises', async () => {
      const defaults = await configureDefaults({
        'cpu-request': '2',
        'memory-request': '4Gi',
        'memory-limit': '8Gi',
      });
      const component = drawer();
      component.form = blankCreateForm('playhouse-demo', defaults);
      component.chooseSize('custom');

      component.setEasyMaximum('CPU', '1');
      expect(component.toInput()).toMatchObject({ CPURequest: '1', CPULimit: '1' });
      expect(component.guaranteedLowered()).toBe('Guaranteed lowered to 1 CPU to fit');

      component.setEasyMaximum('Memory', '2Gi');
      expect(component.toInput()).toMatchObject({ MemoryRequest: '2Gi', MemoryLimit: '2Gi' });
      expect(component.guaranteedLowered()).toBe(
        'Guaranteed lowered to 1 CPU and 2 GiB memory to fit',
      );

      component.setEasyMaximum('CPU', '4');
      component.setEasyMaximum('Memory', '8Gi');
      expect(component.toInput()).toMatchObject({ CPURequest: '2', MemoryRequest: '4Gi' });
      expect(component.guaranteedLowered()).toBe('');
    });

    it('starts Easy Custom with the default guarantees and the preset maximums', () => {
      const component = drawer();
      component.chooseSize('medium');
      component.chooseSize('custom');

      expect(component.form).toMatchObject({
        cpuReq: '250m',
        cpuLim: '4',
        memReq: '2Gi',
        memLim: '4Gi',
      });
    });

    it('offers Max as the whole machine: no CPU or memory cap', () => {
      const component = drawer();
      component.chooseSize('max');

      expect(component.form).toMatchObject({ cpuLim: 'none', memLim: 'none' });
      expect(component.selectedSize()).toBe('max');
    });

    it('restores the values the form was seeded with when Your defaults is chosen', async () => {
      const defaults = await configureDefaults({ 'cpu-request': '1', 'memory-limit': '6Gi' });
      const component = drawer();
      component.form = blankCreateForm('playhouse-demo', defaults);
      expect(component.selectedSize()).toBe('defaults');

      component.chooseSize('max');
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
      component.chooseSize('max');
      expect(component.countAdvancedOptionsDifferentFromDefaults()).toBe(0);
    });

    it('counts changed advanced options and omits the disk setting shown in Easy', () => {
      const component = drawer();
      component.form.storage = '50Gi';
      component.form.env = ['ANTHROPIC_API_KEY'];
      component.form.noWait = true;
      expect(component.countAdvancedOptionsDifferentFromDefaults()).toBe(2);
    });

    it('does not count repositories, which Easy shows', () => {
      const component = drawer();
      component.form.git = ['https://gitlab.example.com/team/api-service.git'];
      expect(component.countAdvancedOptionsDifferentFromDefaults()).toBe(0);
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

    it('waits for Next on the Inside step, as before', () => {
      const component = drawer();
      component.switchToAdvancedMode();
      component.images = [DIND_IMAGE];
      component.form.name = 'demo';
      component.form.image = 'claude-code-dind';

      expect(component.imageErrorShown()).toBe('');
    });

    it('switches from Easy to the privileged toggle on the Safety step', () => {
      const component = drawer();
      component.images = [DIND_IMAGE];
      component.form.name = 'demo';
      component.form.image = 'claude-code-dind';

      component.goToPrivilegedModeOnSafetyStep();

      expect(component.mode).toBe('advanced');
      expect(component.stepKey()).toBe('safety');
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

  describe('Connect when ready', () => {
    function createWith(connectWhenReady: boolean, started = true) {
      const component = readyDrawer();
      component.form.env = [];
      component.form.git = [];
      component.connectWhenReady = connectWhenReady;
      vi.spyOn(TestBed.inject(PlayroomLifecycleService), 'startCreate').mockReturnValue(started);
      const waiting = TestBed.inject(ConnectWhenReadyService);
      vi.spyOn(wailsApi, 'getEnvironmentPresence').mockResolvedValue([]);
      return { component, waiting };
    }

    it('starts off', () => {
      expect(drawer().connectWhenReady).toBe(false);
    });

    it('waits for the new room when the switch is on, and remembers the switch', async () => {
      const { component, waiting } = createWith(true);
      component.create();
      await vi.waitFor(() => expect(waiting.isWaiting(component.form.name)).toBe(true));
      expect(readCache().connectWhenReady).toBe(true);
      expect(drawer().connectWhenReady).toBe(true);
    });

    it('waits for nothing when the switch is off, and remembers that too', async () => {
      updateCache({ connectWhenReady: true });
      const { component, waiting } = createWith(false);
      component.create();
      await vi.waitFor(() => expect(component.visible).toBe(false));
      expect(waiting.isWaiting(component.form.name)).toBe(false);
      expect(readCache().connectWhenReady).toBe(false);
    });

    it('waits for nothing when the create was refused', async () => {
      const { component, waiting } = createWith(true, false);
      component.create();
      await vi.waitFor(() => expect(component.submitFailure).not.toBe(''));
      expect(waiting.isWaiting(component.form.name)).toBe(false);
    });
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
    Organisation: '',
    Environment: '',
    Context: '',
    CloudAccount: '',
    HTTPProxySupport: 'supported',
    IdleStopSupport: 'supported',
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

describe('Create playroom drawer: suggested name and API key line', () => {
  const gitlabApi = 'https://gitlab.example.com/team/api-service.git';
  const githubDocs = 'https://github.com/avisi-cloud/acloud-docs.git';

  beforeEach(async () => {
    let stored: string | null = null;
    vi.stubGlobal('localStorage', {
      getItem: vi.fn(() => stored),
      setItem: vi.fn((_key: string, value: string) => {
        stored = value;
      }),
    });
    vi.spyOn(wailsApi, 'listPlayroomImages').mockResolvedValue([]);
    vi.spyOn(wailsApi, 'getPlayroomDefaults').mockResolvedValue([]);
    await TestBed.configureTestingModule({
      imports: [CreatePlayroomDrawerComponent],
      providers: [MessageService, provideRouter([])],
    }).compileComponents();
    // The session service clears its drafts on its first tick, so it is made before the tests remember one.
    TestBed.inject(UiSessionService);
    TestBed.inject(PlayroomStateService).selectPlayhouse('ph');
    TestBed.tick();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  async function openDrawer() {
    const fixture = TestBed.createComponent(CreatePlayroomDrawerComponent);
    fixture.componentRef.setInput('playhouse', 'ph');
    fixture.componentRef.setInput('visible', true);
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture;
  }

  function roomsOfThisPlayhouse(...names: string[]) {
    TestBed.inject(PlayroomStateService).setRooms(
      names.map((Name) => listingToRoom({ Name }, 'ph')),
    );
  }

  describe('suggested name', () => {
    it('opens on a random name when there is no repository yet', async () => {
      vi.spyOn(Math, 'random').mockReturnValue(0);
      const { componentInstance: component } = await openDrawer();
      expect(component.form.name).toBe('amber-badger');
      expect(component.nameSource).toBe('random');
      expect(component.nameTag()).toBe('random');
      expect(component.canCreate()).toBe(true);
    });

    it('follows the first repository, and a random name returns when it goes', async () => {
      const { componentInstance: component } = await openDrawer();
      component.changeRepositories([gitlabApi]);
      expect(component.form.name).toBe('api-service');
      expect(component.nameSource).toBe('first-repository');
      expect(component.nameTag()).toBe('from first repo');
      component.changeRepositories([gitlabApi, githubDocs]);
      expect(component.form.name).toBe('api-service');
      component.changeRepositories([githubDocs, gitlabApi]);
      expect(component.form.name).toBe('acloud-docs');
      component.changeRepositories(['']);
      expect(component.nameSource).toBe('random');
      expect(component.form.name).toMatch(/^[a-z]+-[a-z]+$/);
    });

    it('skips a first row that would not clone and keeps its random name while no repository is valid', async () => {
      vi.spyOn(Math, 'random').mockReturnValue(0.5);
      const { componentInstance: component } = await openDrawer();
      const random = component.form.name;
      vi.spyOn(Math, 'random').mockReturnValue(0);
      component.changeRepositories(['git@gitlab.example.com:team/api.git']);
      expect(component.form.name).toBe(random);
      component.changeRepositories(['git@gitlab.example.com:team/api.git', gitlabApi]);
      expect(component.form.name).toBe('api-service');
    });

    it('stops suggesting once the name is typed', async () => {
      const { componentInstance: component } = await openDrawer();
      component.changeRepositories([gitlabApi]);
      component.typeName('my-own');
      expect(component.nameSource).toBe('typed');
      expect(component.nameTag()).toBe('');
      component.changeRepositories([githubDocs]);
      expect(component.form.name).toBe('my-own');
    });

    it('keeps a typed name when the form opens with one', async () => {
      TestBed.inject(UiSessionService).remember('create', {
        form: { ...blankCreateForm('ph'), name: 'from-the-form' },
        step: 0,
      });
      const { componentInstance: component } = await openDrawer();
      expect(component.form.name).toBe('from-the-form');
      expect(component.nameSource).toBe('typed');
      component.changeRepositories([gitlabApi]);
      expect(component.form.name).toBe('from-the-form');
    });

    it('shuffles to a new random name and marks it random', async () => {
      const { componentInstance: component } = await openDrawer();
      component.changeRepositories([gitlabApi]);
      vi.spyOn(Math, 'random').mockReturnValue(0.999);
      component.pickRandomName();
      expect(component.form.name).toBe('witty-zebra');
      expect(component.nameSource).toBe('random');
      expect(component.nameTag()).toBe('random');
      component.changeRepositories([githubDocs]);
      expect(component.nameSource).toBe('first-repository');
      expect(component.form.name).toBe('acloud-docs');
    });

    it('avoids names already taken in this playhouse only', async () => {
      roomsOfThisPlayhouse('api-service', 'api-service-2');
      TestBed.inject(PlayroomStateService).setRooms([
        listingToRoom({ Name: 'api-service' }, 'ph'),
        listingToRoom({ Name: 'api-service-2' }, 'ph'),
        listingToRoom({ Name: 'acloud-docs' }, 'elsewhere'),
      ]);
      const { componentInstance: component } = await openDrawer();
      component.changeRepositories([gitlabApi]);
      expect(component.form.name).toBe('api-service-3');
      component.changeRepositories([githubDocs]);
      expect(component.form.name).toBe('acloud-docs');
      expect(component.canCreate()).toBe(true);
    });

    it('avoids a taken random name', async () => {
      vi.spyOn(Math, 'random').mockReturnValue(0);
      roomsOfThisPlayhouse('amber-badger');
      const { componentInstance: component } = await openDrawer();
      expect(component.form.name).toBe('amber-badger-2');
      expect(component.canCreate()).toBe(true);
    });

    it('survives a draft: the suggestion keeps following, and a typed name stays typed', async () => {
      const first = await openDrawer();
      first.componentInstance.changeRepositories([gitlabApi]);
      first.componentInstance.close();
      first.destroy();
      const reopened = await openDrawer();
      expect(reopened.componentInstance.form.name).toBe('api-service');
      expect(reopened.componentInstance.nameSource).toBe('first-repository');
      reopened.componentInstance.changeRepositories([githubDocs]);
      expect(reopened.componentInstance.form.name).toBe('acloud-docs');
      reopened.componentInstance.typeName('typed-name');
      reopened.componentInstance.close();
      reopened.destroy();
      const typedAgain = await openDrawer();
      expect(typedAgain.componentInstance.form.name).toBe('typed-name');
      expect(typedAgain.componentInstance.nameSource).toBe('typed');
      typedAgain.destroy();
    });

    it('counts a draft from before name sources as typed', async () => {
      TestBed.inject(UiSessionService).remember('create', {
        form: { ...blankCreateForm('ph'), name: 'old-draft', git: [gitlabApi] },
        step: 0,
      });
      const { componentInstance: component } = await openDrawer();
      expect(component.nameSource).toBe('typed');
      component.changeRepositories([githubDocs]);
      expect(component.form.name).toBe('old-draft');
    });

    it('suggests again after the draft is discarded', async () => {
      const { componentInstance: component } = await openDrawer();
      component.typeName('mine');
      component.discardDraft();
      expect(component.nameSource).toBe('random');
      expect(component.form.name).toMatch(/^[a-z]+-[a-z]+$/);
      component.changeRepositories([gitlabApi]);
      expect(component.form.name).toBe('api-service');
    });

    it('keeps the suggested name when your defaults arrive after opening', async () => {
      const defaults = TestBed.inject(PlayroomDefaultsService);
      vi.spyOn(defaults, 'loadConfiguredDefaultsOnce').mockResolvedValue(undefined);
      vi.spyOn(Math, 'random').mockReturnValue(0);
      const { componentInstance: component } = await openDrawer();
      expect(component.form.name).toBe('amber-badger');
      expect(component.nameSource).toBe('random');
    });

    it('keeps the suggestion when a template is applied, and follows its repositories', async () => {
      const { componentInstance: component } = await openDrawer();
      component.changeRepositories([gitlabApi]);
      component.applyTemplate(
        templateFromCreateForm('Docs', { ...blankCreateForm('ph'), git: [githubDocs] }),
      );
      expect(component.form.git).toEqual([githubDocs]);
      expect(component.form.name).toBe('acloud-docs');
      expect(component.nameSource).toBe('first-repository');
    });
  });

  describe('API key line', () => {
    const environmentOf = () => TestBed.inject(EnvironmentService);

    async function openWithImage(image: string, env: string[] = ['']) {
      const fixture = await openDrawer();
      fixture.componentInstance.form.image = image;
      fixture.componentInstance.form.env = env;
      refresh(fixture);
      return fixture;
    }

    /** A real edit arrives through an event, which marks the component for checking; a test has to do it. */
    function refresh(fixture: Awaited<ReturnType<typeof openDrawer>>) {
      fixture.changeDetectorRef.markForCheck();
      fixture.detectChanges();
    }

    async function settle(fixture: Awaited<ReturnType<typeof openDrawer>>) {
      await fixture.whenStable();
      refresh(fixture);
    }

    it('has no line for an image with no known key', async () => {
      const presence = vi.spyOn(wailsApi, 'getEnvironmentPresence');
      const fixture = await openWithImage('opencode', ['ANTHROPIC_API_KEY']);
      expect(fixture.componentInstance.apiKeyLine()).toBeUndefined();
      fixture.componentInstance.form.image = 'registry.example.com/claude-code:latest';
      expect(fixture.componentInstance.apiKeyLine()).toBeUndefined();
      expect(presence).not.toHaveBeenCalled();
      expect(document.body.textContent).not.toContain('ANTHROPIC_API_KEY');
    });

    it('says the key is not passed, and passes it into the first blank row', async () => {
      const presence = vi.spyOn(wailsApi, 'getEnvironmentPresence').mockResolvedValue([]);
      const fixture = await openWithImage('claude-code', ['GITLAB_TOKEN', '', 'OTHER']);
      const component = fixture.componentInstance;
      expect(component.apiKeyLine()).toEqual({ key: 'ANTHROPIC_API_KEY', state: 'not-passed' });
      expect(document.body.textContent).toContain('ANTHROPIC_API_KEY');
      expect(document.body.textContent).toContain('is not passed');
      expect(presence).not.toHaveBeenCalled();
      component.passApiKeyFromYourMac();
      expect(component.form.env).toEqual(['GITLAB_TOKEN', 'ANTHROPIC_API_KEY', 'OTHER']);
      expect(component.toInput().EnvVars).toContain('ANTHROPIC_API_KEY');
    });

    it('adds the key as a new row when no row is blank', async () => {
      const fixture = await openWithImage('claude-code-dind', ['GITLAB_TOKEN']);
      vi.spyOn(wailsApi, 'getEnvironmentPresence').mockResolvedValue([]);
      fixture.componentInstance.passApiKeyFromYourMac();
      expect(fixture.componentInstance.form.env).toEqual(['GITLAB_TOKEN', 'ANTHROPIC_API_KEY']);
    });

    it('shows an ok check only after the Mac says the key is set', async () => {
      let answer: (value: { Key: string; Set: boolean }[]) => void = () => undefined;
      const presence = vi.spyOn(wailsApi, 'getEnvironmentPresence').mockReturnValue(
        new Promise((resolve) => {
          answer = resolve;
        }),
      );
      const fixture = await openWithImage('claude-code-rootless', ['ANTHROPIC_API_KEY']);
      const component = fixture.componentInstance;
      expect(presence).toHaveBeenCalledWith(['ANTHROPIC_API_KEY'], false);
      expect(component.apiKeyLine()?.state).toBe('passed-from-your-mac');
      expect(document.body.querySelector('.key-line-ok')).toBeNull();
      answer([{ Key: 'ANTHROPIC_API_KEY', Set: true }]);
      await settle(fixture);
      expect(component.apiKeyLine()?.state).toBe('passed-and-set-on-your-mac');
      expect(document.body.querySelector('.key-line-ok')).not.toBeNull();
    });

    it('warns when the key is not set on the Mac', async () => {
      vi.spyOn(wailsApi, 'getEnvironmentPresence').mockResolvedValue([
        { Key: 'ANTHROPIC_API_KEY', Set: false },
      ]);
      const fixture = await openWithImage('claude-code', ['ANTHROPIC_API_KEY']);
      await settle(fixture);
      expect(fixture.componentInstance.apiKeyLine()?.state).toBe('passed-but-not-set-on-your-mac');
      expect(document.body.textContent).toContain("isn't set on your Mac");
      expect(document.body.querySelector('.key-line--warn')).not.toBeNull();
    });

    it('goes to the environment list under Inside to add a value for a key not set on the Mac', async () => {
      vi.spyOn(wailsApi, 'getEnvironmentPresence').mockResolvedValue([
        { Key: 'ANTHROPIC_API_KEY', Set: false },
      ]);
      const fixture = await openWithImage('claude-code', ['ANTHROPIC_API_KEY']);
      await settle(fixture);
      const addValue = [...document.body.querySelectorAll<HTMLButtonElement>('.key-line-action')];
      expect(addValue.map((button) => button.textContent?.trim())).toEqual(['Add a value']);
      addValue[0].click();
      refresh(fixture);
      expect(fixture.componentInstance.mode).toBe('advanced');
      expect(fixture.componentInstance.stepKey()).toBe('inside');
    });

    it('never shows the ok check when the check fails or does not report the key', async () => {
      const presence = vi
        .spyOn(wailsApi, 'getEnvironmentPresence')
        .mockRejectedValue(new Error('login shell timed out'));
      const fixture = await openWithImage('claude-code', ['ANTHROPIC_API_KEY']);
      await settle(fixture);
      expect(fixture.componentInstance.apiKeyLine()?.state).toBe('passed-from-your-mac');
      expect(document.body.querySelector('.key-line-ok')).toBeNull();
      expect(document.body.textContent).toContain('passed from your Mac');
      presence.mockResolvedValue([{ Key: 'OTHER_KEY', Set: true }]);
      environmentOf().setReadVariablesFromLoginShell(true);
      refresh(fixture);
      await settle(fixture);
      expect(fixture.componentInstance.apiKeyLine()?.state).toBe('passed-from-your-mac');
    });

    it('says the value is set in this form without asking the Mac', async () => {
      const presence = vi.spyOn(wailsApi, 'getEnvironmentPresence').mockResolvedValue([]);
      const fixture = await openWithImage('claude-code', ['ANTHROPIC_API_KEY=sk-demo']);
      await settle(fixture);
      expect(fixture.componentInstance.apiKeyLine()?.state).toBe('set-in-this-form');
      expect(document.body.textContent).toContain('set in this form');
      expect(document.body.textContent).not.toContain('sk-demo');
      expect(presence).not.toHaveBeenCalled();
    });

    it('ignores a reply that arrives after the form changed', async () => {
      const replies: ((value: { Key: string; Set: boolean }[]) => void)[] = [];
      const presence = vi.spyOn(wailsApi, 'getEnvironmentPresence').mockImplementation(
        () =>
          new Promise((resolve) => {
            replies.push(resolve);
          }),
      );
      const fixture = await openWithImage('claude-code', ['ANTHROPIC_API_KEY']);
      environmentOf().setReadVariablesFromLoginShell(true);
      refresh(fixture);
      expect(presence).toHaveBeenCalledTimes(2);
      expect(presence).toHaveBeenLastCalledWith(['ANTHROPIC_API_KEY'], true);
      replies[1]([{ Key: 'ANTHROPIC_API_KEY', Set: true }]);
      await settle(fixture);
      replies[0]([{ Key: 'ANTHROPIC_API_KEY', Set: false }]);
      await settle(fixture);
      expect(fixture.componentInstance.apiKeyLine()?.state).toBe('passed-and-set-on-your-mac');
    });

    it('forgets an answer when the key leaves the form and asks again when it returns', async () => {
      const presence = vi
        .spyOn(wailsApi, 'getEnvironmentPresence')
        .mockResolvedValue([{ Key: 'ANTHROPIC_API_KEY', Set: true }]);
      const fixture = await openWithImage('claude-code', ['ANTHROPIC_API_KEY']);
      await settle(fixture);
      fixture.componentInstance.form.env = [''];
      refresh(fixture);
      expect(fixture.componentInstance.apiKeyLine()?.state).toBe('not-passed');
      presence.mockReturnValue(new Promise(() => undefined));
      fixture.componentInstance.form.env = ['ANTHROPIC_API_KEY'];
      refresh(fixture);
      expect(fixture.componentInstance.apiKeyLine()?.state).toBe('passed-from-your-mac');
      expect(presence).toHaveBeenCalledTimes(2);
    });
  });

  describe('Footer and draft bar', () => {
    async function openDrawer(draft?: Partial<ReturnType<typeof blankCreateForm>>) {
      vi.spyOn(wailsApi, 'listPlayroomImages').mockResolvedValue([]);
      vi.spyOn(wailsApi, 'getPlayroomDefaults').mockResolvedValue([]);
      if (draft) {
        TestBed.inject(UiSessionService).remember('create', {
          form: { ...blankCreateForm('playhouse-demo'), ...draft },
          step: 0,
        });
      }
      const fixture = TestBed.createComponent(CreatePlayroomDrawerComponent);
      fixture.componentRef.setInput('playhouse', 'playhouse-demo');
      fixture.componentRef.setInput('visible', true);
      fixture.detectChanges();
      await fixture.whenStable();
      return fixture;
    }

    it('shows the draft bar only for a restored draft with changes, and hides it on Start fresh', async () => {
      const fresh = await openDrawer();
      expect(document.body.querySelector('.draft-bar')).toBeNull();
      fresh.destroy();

      const restored = await openDrawer({ storage: '77Gi' });
      expect(document.body.querySelector('.draft-bar')?.textContent).toContain(
        'Picked up where you left off.',
      );
      document.body.querySelector<HTMLButtonElement>('.draft-bar-action')!.click();
      restored.detectChanges();
      expect(document.body.querySelector('.draft-bar')).toBeNull();
      expect(restored.componentInstance.form.storage).not.toBe('77Gi');
      restored.destroy();
    });

    it('does not announce a draft that only holds a suggested name', async () => {
      const restored = await openDrawer({ name: 'random-name' });
      expect(document.body.querySelector('.draft-bar')).toBeNull();
      restored.destroy();
    });

    it('shows the command behind the arrow and copies it with a toast', async () => {
      const fixture = await openDrawer();
      const toasted = vi.spyOn(TestBed.inject(ToastService), 'toast');
      const arrow = () =>
        document.body.querySelector<HTMLButtonElement>('.footer-btn--split-arrow')!;
      expect(arrow().getAttribute('aria-expanded')).toBe('false');
      expect(document.body.querySelector('.command-panel-host')?.hasAttribute('hidden')).toBe(true);

      arrow().click();
      fixture.detectChanges();
      expect(arrow().getAttribute('aria-expanded')).toBe('true');
      expect(document.body.querySelector('.command-panel-host')?.hasAttribute('hidden')).toBe(
        false,
      );

      fixture.componentInstance.commandCopied();
      expect(toasted).toHaveBeenCalledWith('Command copied');
      fixture.destroy();
    });

    it('offers Save as template and Discard draft in the more actions menu', async () => {
      const fixture = await openDrawer();
      const component = fixture.componentInstance;
      const toggle = vi.fn();
      component.openMoreActions(new Event('click'), { toggle } as never);
      expect(component.moreActions.map((item) => item.label)).toEqual([
        'Save as template…',
        'Discard draft',
      ]);
      expect(toggle).toHaveBeenCalled();
      fixture.destroy();
    });
  });

  describe('Advanced steps', () => {
    async function openAdvanced() {
      vi.spyOn(wailsApi, 'listPlayroomImages').mockResolvedValue([]);
      vi.spyOn(wailsApi, 'getPlayroomDefaults').mockResolvedValue([]);
      const fixture = TestBed.createComponent(CreatePlayroomDrawerComponent);
      fixture.componentRef.setInput('playhouse', 'playhouse-demo');
      fixture.componentRef.setInput('visible', true);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.componentInstance.switchToAdvancedMode();
      fixture.detectChanges();
      return fixture;
    }

    it('has five steps named after what you think about, and Next names where it goes', () => {
      const component = drawer();
      expect(component.stepTabs().map((tab) => tab.label)).toEqual([
        'Inside',
        'Size and files',
        'Access',
        'Safety',
        'Review',
      ]);
      expect(component.nextStepLabel()).toBe('Size and files');
      component.step = 3;
      expect(component.nextStepLabel()).toBe('Review');
      component.step = 4;
      expect(component.nextStepLabel()).toBe('');
    });

    it('puts a dot on every step whose values differ from your defaults', () => {
      const component = drawer();
      component.form.name = 'demo';
      expect(component.stepTabs().some((tab) => tab.changed)).toBe(false);

      component.form.ports = ['3000'];
      component.form.readOnly = !component.form.readOnly;
      component.form.storage = '999Gi';
      expect(
        component
          .stepTabs()
          .filter((tab) => tab.changed)
          .map((tab) => tab.key),
      ).toEqual(['resources', 'access', 'safety']);
    });

    it('lets Create run on every step unless something really blocks it', () => {
      const component = drawer();
      component.form.name = 'demo';
      for (const step of component.stepKeys.keys()) {
        component.step = step;
        expect(component.canCreate()).toBe(true);
      }
      component.form.privileged = true;
      expect(component.canCreate()).toBe(false);
    });

    it('lists on Review only the steps that differ, each with a way back to edit it', () => {
      const component = drawer();
      component.form.name = 'demo';
      expect(component.reviewChangedSteps()).toEqual([]);

      component.form.exposure = 'tailscale';
      component.form.ports = ['3000'];
      const [access] = component.reviewChangedSteps();
      expect(access).toMatchObject({ key: 'access', label: 'Access' });
      expect(access.summary).toBe('Tailscale · port 3000');

      component.step = 4;
      component.editStep('access');
      expect(component.stepKey()).toBe('access');
    });

    it("reads Review's inside list from the repositories, variables and copy paths", () => {
      const component = drawer();
      component.form.git = ['https://gitlab.example.com/team/api.git@feat/x', ''];
      component.form.env = ['ANTHROPIC_API_KEY', 'MODE=local'];
      component.form.copy = ['~/.config/gh', ''];
      expect(component.reviewRepositories()).toEqual([
        {
          path: 'team/api',
          group: 'team/',
          name: 'api',
          source: 'GitLab',
          ref: 'feat/x',
          tokenPassed: false,
        },
      ]);
      expect(component.reviewEnvironment()).toEqual([
        { key: 'ANTHROPIC_API_KEY', value: 'from your Mac' },
        { key: 'MODE', value: 'local' },
      ]);
      expect(component.reviewCopyPaths()).toEqual(['~/.config/gh']);
      expect(component.reviewHasNothingInside()).toBe(false);
    });

    it('merges waiting into one choice and keeps the timeout when waiting is turned off', () => {
      const component = drawer();
      component.form.waitTimeout = '10m';
      expect(component.waitChoice()).toBe('10m');
      component.chooseWait('none');
      expect(component.form.noWait).toBe(true);
      expect(component.form.waitTimeout).toBe('10m');
      expect(component.waitChoice()).toBe('none');
      component.chooseWait('20m');
      expect(component.form.noWait).toBe(false);
      expect(component.form.waitTimeout).toBe('20m');
    });

    it('keeps a wait timeout from your defaults that is not in the list as a choice', () => {
      const component = drawer();
      component.form.waitTimeout = '15m';
      expect(component.waitChoices().map((choice) => choice.label)).toEqual([
        "Don't wait",
        'Up to 5 min',
        'Up to 10 min',
        'Up to 15 min',
        'Up to 20 min',
        'Up to 30 min',
      ]);
      expect(component.waitChoice()).toBe('15m');
    });

    it('sends the same wait inputs as before for the same choices', () => {
      const component = drawer();
      component.form.name = 'demo';
      component.chooseWait('30m');
      expect(component.toInput()).toMatchObject({ NoWait: false, WaitTimeout: '30m' });
      component.chooseWait('none');
      expect(component.toInput()).toMatchObject({ NoWait: true });
    });

    it('puts the dot on Size and files, not Safety, for a disposable home folder', async () => {
      const fixture = await openAdvanced();
      const component = fixture.componentInstance;
      component.form.ephemeral = true;
      fixture.detectChanges();
      const tabs = [...document.body.querySelectorAll('.step-tab')];
      const withDot = tabs.filter((tab) => tab.querySelector('.step-tab-dot'));
      expect(withDot.map((tab) => tab.querySelector('.step-tab-label')?.textContent)).toEqual([
        'Size and files',
      ]);
      expect(document.body.querySelector('.step-tab-number')).toBeNull();
      fixture.destroy();
    });

    it('opens the extra capabilities row on the Safety step when the image needs privileged mode', async () => {
      const fixture = await openAdvanced();
      const component = fixture.componentInstance;
      component.form.name = 'demo';
      component.goToPrivilegedModeOnSafetyStep();
      fixture.detectChanges();

      expect(component.stepKey()).toBe('safety');
      const fold = document.body.querySelector<HTMLDetailsElement>('details.fold-row:last-of-type');
      expect(fold?.open || document.body.querySelector('#create-privileged')).toBeTruthy();
      fixture.destroy();
    });

    it('shows a dot on the tab of a changed step and Review lists it', async () => {
      const fixture = await openAdvanced();
      const component = fixture.componentInstance;
      component.form.ports = ['3000'];
      fixture.detectChanges();
      expect(document.body.querySelectorAll('.step-tab-dot')).toHaveLength(1);

      component.step = 4;
      fixture.debugElement.injector.get(ChangeDetectorRef).markForCheck();
      fixture.detectChanges();
      expect(document.body.textContent).toContain('Changed from your defaults');
      expect(document.body.textContent).toContain(
        'Size and files, Safety and everything else use your defaults.',
      );
      fixture.destroy();
    });
  });

  describe('Start from', () => {
    const webTemplate = () =>
      templateFromCreateForm('Web', {
        ...blankCreateForm('other'),
        image: 'base',
        git: ['https://gitlab.example.com/team/web.git'],
        ports: ['3000'],
      });

    it('replaces the form, shows the Undo bar, and Undo puts the form back exactly', () => {
      const component = drawer();
      component.form = { ...blankCreateForm('current'), name: 'typed-room', storage: '77Gi' };
      component.nameSource = 'typed';
      component.step = 2;
      const before = structuredClone(component.form);

      component.applyTemplate(webTemplate());
      expect(component.form.image).toBe('base');
      expect(component.form.name).toBe('typed-room');
      expect(component.undoMessage).toBe(
        'Applied “Web”. Your previous repositories and size were replaced.',
      );

      component.undoLastStartFrom();
      expect(component.form).toEqual(before);
      expect(component.nameSource).toBe('typed');
      expect(component.step).toBe(2);
      expect(component.undoMessage).toBe('');
    });

    it('puts a suggested name source back too', () => {
      const component = drawer();
      component.form = { ...blankCreateForm('current'), name: 'random-room' };
      component.nameSource = 'random';
      const before = structuredClone(component.form);
      component.applyTemplate(webTemplate());
      expect(component.nameSource).toBe('first-repository');

      component.undoLastStartFrom();
      expect(component.form).toEqual(before);
      expect(component.nameSource).toBe('random');
    });

    it('undoes only the latest choice, and drops the copy and the bar when the drawer closes', () => {
      const component = drawer();
      component.form = { ...blankCreateForm('current'), name: 'room' };
      component.applyTemplate(webTemplate());
      const afterFirst = structuredClone(component.form);
      component.applyTemplate({ ...webTemplate(), name: 'Second' });
      component.undoLastStartFrom();
      expect(component.form).toEqual(afterFirst);

      component.applyTemplate({ ...webTemplate(), name: 'Third' });
      const afterThird = structuredClone(component.form);
      component.onVisibleChange(false);
      expect(component.undoMessage).toBe('');
      component.undoLastStartFrom();
      expect(component.form).toEqual(afterThird);
    });

    it('hides the Undo bar after a while, and Undo still works until the drawer closes', () => {
      vi.useFakeTimers();
      try {
        const component = drawer();
        component.form = { ...blankCreateForm('current'), name: 'room' };
        const before = structuredClone(component.form);
        component.applyTemplate(webTemplate());
        vi.advanceTimersByTime(8000);
        expect(component.undoMessage).toBe('');
        component.undoLastStartFrom();
        expect(component.form).toEqual(before);
      } finally {
        vi.useRealTimers();
      }
    });

    it('keeps the submitted form as Last used, with no name, playhouse, SSH key or env values', () => {
      const component = drawer();
      vi.spyOn(TestBed.inject(PlayroomLifecycleService), 'startCreate').mockReturnValue(true);
      component.form = {
        ...blankCreateForm('current'),
        name: 'kept-private',
        sshKey: '~/.ssh/id.pub',
        env: ['TOKEN=abc'],
        ports: ['3000'],
      };

      component.create();

      const stored = readCache().lastUsedCreate;
      expect(stored?.ports).toEqual(['3000']);
      expect(stored?.env).toEqual(['TOKEN']);
      expect(JSON.stringify(stored)).not.toContain('kept-private');
      expect(JSON.stringify(stored)).not.toContain('.ssh');
    });

    it('highlights the applied choice until the form changes', () => {
      const component = drawer();
      component.form = { ...blankCreateForm('current'), name: 'room' };
      component.applyTemplate(webTemplate());
      expect(component.isStartFromApplied('template:Web')).toBe(true);
      component.form.storage = '1Ti';
      expect(component.isStartFromApplied('template:Web')).toBe(false);
    });

    it('offers Last used first once a create has been submitted, without name, playhouse or keys', () => {
      const component = drawer();
      expect(component.startFromChoices()).toEqual([]);

      updateCache({
        lastUsedCreate: templateFromCreateForm('Last used', {
          ...blankCreateForm('x'),
          name: 'secret-name',
          sshKey: '~/.ssh/id.pub',
          env: ['API_KEY=abc'],
        }).options,
      });
      vi.spyOn(wailsApi, 'listPlayroomImages').mockResolvedValue([]);
      vi.spyOn(wailsApi, 'getPlayroomDefaults').mockResolvedValue([]);
      vi.spyOn(wailsApi, 'getPlayroomTemplates').mockResolvedValue([]);
      component.visible = true;
      component.ngOnChanges({ visible: { currentValue: true } as never });
      const [lastUsed] = component.startFromChoices();
      expect(lastUsed).toMatchObject({ key: 'last-used', isLastUsed: true });
      expect(JSON.stringify(lastUsed.template)).not.toContain('secret-name');
      expect(JSON.stringify(lastUsed.template)).not.toContain('.ssh');
      expect(lastUsed.template.options.env).toEqual(['API_KEY']);
    });
  });
});
