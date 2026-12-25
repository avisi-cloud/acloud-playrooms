import { TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import { listingToRoom } from '../../shared/utils';
import { Playroom } from '../../shared/models';
import { ConnectWhenReadyService } from './connect-when-ready';
import { ConnectWhenReadyWatcher } from './connect-when-ready-watcher';
import { PlayroomConnectService } from './playroom-connect';
import { PlayroomStateService } from './playroom-state';

function roomWith(status: string, name = 'demo', playhouse = 'ph'): Playroom {
  return listingToRoom({ Name: name, Status: status }, playhouse);
}

describe('connect when ready', () => {
  let state: PlayroomStateService;
  let waiting: ConnectWhenReadyService;
  let connectDirectly: ReturnType<typeof vi.fn>;

  function roomsAre(...rooms: Playroom[]): void {
    state.setRooms(rooms);
    TestBed.tick();
  }

  beforeEach(() => {
    localStorage.clear();
    connectDirectly = vi.fn().mockResolvedValue(undefined);
    TestBed.configureTestingModule({
      providers: [
        MessageService,
        { provide: PlayroomConnectService, useValue: { connectDirectly } },
      ],
    });
    state = TestBed.inject(PlayroomStateService);
    state.selectPlayhouse('ph');
    waiting = TestBed.inject(ConnectWhenReadyService);
    TestBed.inject(ConnectWhenReadyWatcher);
  });

  afterEach(() => localStorage.clear());

  it('opens the terminal once when a waiting room becomes ready', () => {
    waiting.wait('demo');
    roomsAre(roomWith('Pending'));
    expect(connectDirectly).not.toHaveBeenCalled();

    roomsAre(roomWith('Ready'));
    expect(connectDirectly).toHaveBeenCalledExactlyOnceWith(roomWith('Ready'));

    roomsAre(roomWith('Ready'));
    roomsAre(roomWith('Stopped'));
    roomsAre(roomWith('Ready'));
    expect(connectDirectly).toHaveBeenCalledTimes(1);
    expect(waiting.isWaiting('demo')).toBe(false);
  });

  it('asking to wait twice still opens once', () => {
    waiting.wait('demo');
    waiting.wait('demo');
    roomsAre(roomWith('Ready'));
    expect(connectDirectly).toHaveBeenCalledTimes(1);
  });

  it('opens nothing when the room fails, and forgets it', () => {
    waiting.wait('demo');
    roomsAre(roomWith('Pending'));
    roomsAre(roomWith('Failed'));
    roomsAre(roomWith('Ready'));
    expect(connectDirectly).not.toHaveBeenCalled();
    expect(waiting.isWaiting('demo')).toBe(false);
  });

  it('opens nothing after the switch is turned off', () => {
    waiting.wait('demo');
    waiting.cancel('demo');
    roomsAre(roomWith('Ready'));
    expect(connectDirectly).not.toHaveBeenCalled();
  });

  it('opens nothing for a room that was never waiting', () => {
    roomsAre(roomWith('Pending'));
    roomsAre(roomWith('Ready'));
    expect(connectDirectly).not.toHaveBeenCalled();
  });

  it('forgets the room when another playhouse is selected, even coming back', () => {
    waiting.wait('demo');
    state.selectPlayhouse('other');
    roomsAre(roomWith('Ready', 'demo', 'other'));
    state.selectPlayhouse('ph');
    roomsAre(roomWith('Ready'));
    expect(connectDirectly).not.toHaveBeenCalled();
    expect(waiting.isWaiting('demo')).toBe(false);
  });

  it('forgets the room when the context or organisation changes', () => {
    waiting.wait('demo');
    state.noteScopeChange();
    roomsAre(roomWith('Ready'));
    expect(connectDirectly).not.toHaveBeenCalled();
  });

  it('keeps waiting rooms apart by name', () => {
    waiting.wait('one');
    roomsAre(roomWith('Ready', 'two'), roomWith('Pending', 'one'));
    expect(connectDirectly).not.toHaveBeenCalled();
    roomsAre(roomWith('Ready', 'two'), roomWith('Ready', 'one'));
    expect(connectDirectly).toHaveBeenCalledExactlyOnceWith(roomWith('Ready', 'one'));
  });

  it('does not treat a room missing from the list as deleted', () => {
    waiting.wait('demo');
    roomsAre();
    expect(waiting.isWaiting('demo')).toBe(true);
    roomsAre(roomWith('Ready'));
    expect(connectDirectly).toHaveBeenCalledTimes(1);
  });
});
