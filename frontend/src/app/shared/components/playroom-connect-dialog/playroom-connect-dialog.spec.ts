import { PlayroomStateService } from '../../../core/services/playroom-state';
import { CliConsoleService } from '../../../core/services/cli-console';
import { ToastService } from '../../../core/services/toast';
import { wailsApi } from '../../../core/services/wails-api';
import { By } from '@angular/platform-browser';
import { Dialog } from 'primeng/dialog';
import { SimpleChange } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import { vi } from 'vitest';
import { PlayroomConnectService } from '../../../core/services/playroom-connect';
import { PlayroomDefaultsService } from '../../../core/services/playroom-defaults';
import { CONNECTION_PATHS } from '../../data';
import { readCache, rememberConnectChoices, rememberForwards } from '../../utils';
import { Playroom } from '../../models';
import { PlayroomConnectDialogComponent } from './playroom-connect-dialog';

const room = { name: 'demo', playhouse: 'playhouse-demo' } as Playroom;

function dialog() {
  const component = TestBed.createComponent(PlayroomConnectDialogComponent).componentInstance;
  component.room = room;
  return component;
}

describe('Playroom connect dialog', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PlayroomConnectDialogComponent],
      providers: [MessageService],
    }).compileComponents();
    vi.spyOn(
      TestBed.inject(PlayroomDefaultsService),
      'loadConfiguredDefaultsOnce',
    ).mockResolvedValue();
  });

  afterEach(() => vi.restoreAllMocks());

  it('keeps the footer accessible name equal to its visible action as the label changes', async () => {
    TestBed.inject(PlayroomStateService).selectPlayhouse(room.playhouse);
    vi.spyOn(wailsApi, 'updatePlayhouse').mockResolvedValue();
    vi.spyOn(wailsApi, 'previewConnectPlayroom').mockResolvedValue(['preview']);
    vi.spyOn(wailsApi, 'previewOpenPlayroomInEditor').mockResolvedValue(['preview']);
    const fixture = TestBed.createComponent(PlayroomConnectDialogComponent);
    fixture.componentRef.setInput('room', room);
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();
    const component = fixture.componentInstance;
    const primeDialog = fixture.debugElement.query(By.directive(Dialog))
      .componentInstance as Dialog;
    const expectActionLabel = (label: string) => {
      const button = primeDialog
        .container()
        ?.querySelector<HTMLButtonElement>('.p-dialog-footer p-button:last-child button');
      expect(button?.getAttribute('aria-label')).toBe(label);
      expect(button?.querySelector('.p-button-label')?.textContent).toBe(label);
    };
    expectActionLabel('Connect');
    component.via = 'nodeport';
    component.requestAllowCurrentIP();
    await component.allowCurrentIP();
    await fixture.whenStable();
    expectActionLabel('Connect again');
    fixture.componentRef.setInput('visible', false);
    await fixture.whenStable();
    fixture.componentRef.setInput('tab', 'open');
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();
    expectActionLabel('Open');
  });

  function escapeDialog() {
    const fixture = TestBed.createComponent(PlayroomConnectDialogComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    const primeDialog = fixture.debugElement.query(By.directive(Dialog))
      .componentInstance as Dialog;
    const panel = document.createElement('div');
    const control = document.createElement('button');
    panel.append(control);
    document.body.append(panel);
    vi.spyOn(primeDialog, 'container').mockReturnValue(panel);
    component.visible = true;
    const changed = vi.fn();
    component.visibleChange.subscribe(changed);
    return { component, control, panel, changed };
  }

  it('closes the custom-header dialog on Escape from a focused control', () => {
    const { component, control, panel, changed } = escapeDialog();
    control.focus();
    control.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
    expect(component.visible).toBe(false);
    expect(changed).toHaveBeenCalledExactlyOnceWith(false);
    panel.remove();
  });

  it('leaves Escape consumed by a child control to that control', () => {
    const { component, control, panel, changed } = escapeDialog();
    control.addEventListener('keydown', (event) => event.preventDefault());
    control.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
    expect(component.visible).toBe(true);
    expect(changed).not.toHaveBeenCalled();
    panel.remove();
  });

  it('ignores Escape from outside its panel or while closed', () => {
    const { component, control, panel, changed } = escapeDialog();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(component.visible).toBe(true);
    component.visible = false;
    control.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(changed).not.toHaveBeenCalled();
    panel.remove();
  });

  // Blank leaves --via off, so acloud reaches the room the way it is exposed.
  describe('Use these choices next time', () => {
    function open(extra: Partial<Playroom> = {}) {
      const component = dialog();
      component.room = { ...room, ...extra } as Playroom;
      component.visible = true;
      component.ngOnChanges({ visible: new SimpleChange(false, true, false) });
      return component;
    }

    beforeEach(() => {
      localStorage.clear();
      vi.spyOn(wailsApi, 'busyLocalPorts').mockResolvedValue([]);
      vi.spyOn(TestBed.inject(PlayroomConnectService), 'connect').mockResolvedValue('operation');
    });

    it('starts off, and on with the saved values once choices are remembered', () => {
      expect(open().rememberChoices).toBe(false);
      rememberConnectChoices({ user: 'dev', via: 'nodeport', forwardAgent: true });
      const component = open();
      expect(component.rememberChoices).toBe(true);
      expect(component.user).toBe('dev');
      expect(component.via).toBe('nodeport');
      expect(component.forwardAgent).toBe(true);
    });

    it('keeps the user, route and agent forwarding on this Mac only when it is on', async () => {
      const component = open();
      component.user = 'dev';
      component.via = 'portforward';
      component.forwardAgent = false;
      await component.execute();
      expect(readCache().connectChoices).toBeNull();

      component.rememberChoices = true;
      await component.execute();
      expect(readCache().connectChoices).toEqual({
        user: 'dev',
        via: 'portforward',
        forwardAgent: false,
      });
    });

    it('forgets them when it is switched off, and keeps them when only Open is used', async () => {
      rememberConnectChoices({ user: 'dev', via: '', forwardAgent: true });
      const component = open();
      component.tab = 'open';
      await component.execute();
      expect(readCache().connectChoices).not.toBeNull();
      component.tab = 'connect';
      component.rememberChoices = false;
      await component.execute();
      expect(readCache().connectChoices).toBeNull();
    });

    it('says Start and connect, and why, for a stopped room', () => {
      const component = open({ status: 'stopped' });
      expect(component.executeLabel).toBe('Start and connect');
      component.tab = 'open';
      expect(component.executeLabel).toBe('Start and open');
      const ready = open({ status: 'ready' });
      expect(ready.executeLabel).toBe('Connect');
      ready.tab = 'open';
      expect(ready.executeLabel).toBe('Open');
    });

    it("does not offer to start a colleague's stopped room, and says only the owner can", () => {
      TestBed.inject(PlayroomStateService).setUser('me@example.test');
      const colleagues = open({ status: 'stopped', owner: 'sam@example.test' });
      expect(colleagues.onlyOwnerCanStart).toBe(true);
      expect(colleagues.ownerName).toBe('sam');
      expect(open({ status: 'stopped', owner: 'me@example.test' }).onlyOwnerCanStart).toBe(false);
      expect(open({ status: 'ready', owner: 'sam@example.test' }).onlyOwnerCanStart).toBe(false);
    });
  });

  it('leaves the connection path to the room by default', () => {
    const component = dialog();
    expect(component.connectInput().Via).toBe('');
    expect(component.openInput().Via).toBe('');
  });

  it('sends the chosen connection path for both connect and open', () => {
    const component = dialog();
    component.via = 'portforward';
    expect(component.connectInput().Via).toBe('portforward');
    expect(component.openInput().Via).toBe('portforward');
  });

  it('starts every opening on the default again', () => {
    const component = dialog();
    component.via = 'nodeport';
    component.visible = true;
    component.ngOnChanges({ visible: new SimpleChange(false, true, false) });
    expect(component.via).toBe('');
  });

  // acloud falls back from a `via` default a room cannot use; an explicit --via fails instead.
  it('names your connection default without sending it', async () => {
    vi.spyOn(TestBed.inject(PlayroomDefaultsService), 'configuredText').mockImplementation(
      (key: string, fallback = '') => (key === 'via' ? 'nodeport' : fallback),
    );
    const component = dialog();
    component.visible = true;
    component.ngOnChanges({ visible: new SimpleChange(false, true, false) });
    await vi.waitFor(() => expect(component.selectedConnectionPathHint()).toContain('NodePort'));
    expect(component.selectedConnectionPathHint()).toContain('Your default');
    expect(component.connectInput().Via).toBe('');
    expect(component.openInput().Via).toBe('');
  });

  describe('bringing ports to this Mac', () => {
    const roomWithPorts = {
      ...room,
      portForwards: [
        { Port: 3000, TargetPort: 3000 },
        { Port: 8080, TargetPort: 80 },
      ],
    } as Playroom;

    function openDialog(opened: Playroom = roomWithPorts) {
      const component = dialog();
      component.room = opened;
      component.visible = true;
      component.ngOnChanges({ visible: new SimpleChange(false, true, false) });
      return component;
    }

    beforeEach(() => {
      // What a test remembers lives in the module, so start each one clean.
      for (const name of ['demo', 'other']) rememberForwards({ ...room, name }, []);
      vi.spyOn(wailsApi, 'busyLocalPorts').mockResolvedValue([]);
    });

    it('lists the reported ports, all off, and sends no forward until one is switched on', () => {
      const component = openDialog();
      expect(component.portChoices).toEqual([
        { localPort: 3000, remotePort: 3000, on: false },
        { localPort: 8080, remotePort: 80, on: false },
      ]);
      expect(component.connectInput().Forwards).toEqual([]);
      component.portChoices[1].on = true;
      expect(component.connectInput().Forwards).toEqual([{ LocalPort: 8080, RemotePort: 80 }]);
    });

    it('has no section for a room that reports no ports', () => {
      expect(openDialog(room).portChoices).toEqual([]);
    });

    it('warns about a busy port, still lets the user connect, and checks again on a switch', async () => {
      const busy = vi.mocked(wailsApi.busyLocalPorts).mockResolvedValue([8080]);
      const component = openDialog();
      await vi.waitFor(() => expect(component.busyPorts.has(8080)).toBe(true));
      expect(busy).toHaveBeenCalledWith([3000, 8080]);
      component.portChoices[1].on = true;
      await component.refreshBusyPorts();
      expect(busy).toHaveBeenCalledTimes(2);
      const connect = vi
        .spyOn(TestBed.inject(PlayroomConnectService), 'connect')
        .mockResolvedValue('op');
      vi.spyOn(TestBed.inject(ToastService), 'toast').mockImplementation(() => undefined);
      TestBed.inject(PlayroomStateService).selectPlayhouse(room.playhouse);
      await component.execute();
      expect(connect).toHaveBeenCalled();
    });

    it('keeps going when the port check fails', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      vi.mocked(wailsApi.busyLocalPorts).mockRejectedValue(new Error('no'));
      const component = openDialog();
      await component.refreshBusyPorts();
      expect(component.busyPorts.size).toBe(0);
    });

    it('connects with the switched-on ports and remembers them for this room only', async () => {
      TestBed.inject(PlayroomStateService).selectPlayhouse(room.playhouse);
      const connect = vi
        .spyOn(TestBed.inject(PlayroomConnectService), 'connect')
        .mockResolvedValue('op');
      vi.spyOn(TestBed.inject(ToastService), 'toast').mockImplementation(() => undefined);
      const component = openDialog();
      component.portChoices[0].on = true;
      await component.execute();
      expect(connect.mock.calls[0][6]).toEqual([{ LocalPort: 3000, RemotePort: 3000 }]);
      expect(openDialog().portChoices.map((choice) => choice.on)).toEqual([true, false]);
      expect(openDialog({ ...roomWithPorts, name: 'other' }).portChoices.map((c) => c.on)).toEqual([
        false,
        false,
      ]);
    });

    it('sends no forward from the open tab', async () => {
      TestBed.inject(PlayroomStateService).selectPlayhouse(room.playhouse);
      const connect = vi.spyOn(TestBed.inject(PlayroomConnectService), 'connect');
      const open = vi.spyOn(TestBed.inject(PlayroomConnectService), 'open').mockResolvedValue();
      const component = openDialog();
      component.portChoices[0].on = true;
      component.tab = 'open';
      await component.execute();
      expect(connect).not.toHaveBeenCalled();
      expect(open).toHaveBeenCalled();
    });
  });

  it('describes every connection path', () => {
    const component = dialog();
    for (const path of CONNECTION_PATHS) {
      component.via = path.id;
      expect(component.selectedConnectionPathHint(), path.id || 'default').toBe(path.hint);
    }
  });
});

describe('NodePort allowlist help', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [PlayroomConnectDialogComponent],
      providers: [MessageService],
    });
    TestBed.inject(PlayroomStateService).selectPlayhouse(room.playhouse);
    vi.spyOn(TestBed.inject(CliConsoleService), 'run').mockImplementation(async (_label, run) => {
      await run('allow-ip');
    });
  });
  afterEach(() => vi.restoreAllMocks());

  it('offers help only for a known NodePort path in the active playhouse', () => {
    const component = dialog();
    expect(component.canAllowCurrentIP()).toBe(false);
    component.via = 'nodeport';
    expect(component.canAllowCurrentIP()).toBe(true);
    component.via = '';
    component.configuredVia = 'nodeport';
    expect(component.canAllowCurrentIP()).toBe(true);
    component.via = 'tailscale';
    expect(component.canAllowCurrentIP()).toBe(false);
    component.via = 'nodeport';
    TestBed.inject(PlayroomStateService).selectPlayhouse('other');
    expect(component.canAllowCurrentIP()).toBe(false);
  });

  it('previews and confirms the same input, then offers connect again', async () => {
    const update = vi.spyOn(wailsApi, 'updatePlayhouse').mockResolvedValue();
    const component = dialog();
    component.via = 'nodeport';
    const previewInput = component.allowCurrentIPInput();
    component.requestAllowCurrentIP();
    expect(update).not.toHaveBeenCalled();
    expect(component.confirmingAllowCurrentIP).toBe(true);
    await component.allowCurrentIP();
    expect(update).toHaveBeenCalledWith('allow-ip', previewInput);
    expect(previewInput).toEqual({ Name: room.playhouse, AllowCurrentIP: true });
    expect(component.allowCurrentIPComplete).toBe(true);
    expect(component.confirmingAllowCurrentIP).toBe(false);
  });

  it('refuses confirmation after the selection changes', async () => {
    const update = vi.spyOn(wailsApi, 'updatePlayhouse').mockResolvedValue();
    const component = dialog();
    component.via = 'nodeport';
    component.requestAllowCurrentIP();
    TestBed.inject(PlayroomStateService).noteScopeChange();
    await component.allowCurrentIP();
    expect(update).not.toHaveBeenCalled();
  });

  it('reports failure without offering connect again', async () => {
    vi.spyOn(wailsApi, 'updatePlayhouse').mockRejectedValue(new Error('network unavailable'));
    const component = dialog();
    component.via = 'nodeport';
    component.requestAllowCurrentIP();
    await component.allowCurrentIP();
    expect(component.allowCurrentIPComplete).toBe(false);
    expect(component.allowingCurrentIP).toBe(false);
    expect(TestBed.inject(ToastService).history()[0].summary).toBe(
      'Could not add your current IP to the allowlist',
    );
  });

  it('offers the health check when a connect fails for a reason no fix knows', async () => {
    vi.spyOn(wailsApi, 'connectPlayroom').mockRejectedValue(new Error('ssh: connection refused'));
    const component = dialog();
    TestBed.inject(PlayroomStateService).selectPlayhouse('playhouse-demo');
    await component.execute();
    const failure = TestBed.inject(ToastService).history()[0];
    expect(failure.summary).toBe('Could not open "demo"');
    expect(failure.action?.label).toBe('Run health check');
  });

  it('keeps a recognised fix instead of the health check', async () => {
    vi.spyOn(wailsApi, 'connectPlayroom').mockRejectedValue(
      new Error('ensure local kubeconfig: session not active'),
    );
    const component = dialog();
    await component.execute();
    expect(TestBed.inject(ToastService).history()[0].action?.label).toBe(
      'Sign in to the playhouse again',
    );
  });
});
