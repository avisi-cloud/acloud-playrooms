import { CACHE_KEY, readCache, updateCache } from './cache';

describe('background grain preference', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it('defaults to on for a fresh installation', () => {
    expect(readCache().backgroundGrain).toBe(true);
  });

  it('defaults to on for preferences saved before background grain existed', () => {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ lastTheme: 'light' }));

    expect(readCache().backgroundGrain).toBe(true);
    expect(readCache().lastTheme).toBe('light');
  });

  it('keeps background grain off when other preferences change', () => {
    updateCache({ backgroundGrain: false });
    updateCache({ lastTheme: 'light' });

    expect(readCache().backgroundGrain).toBe(false);
  });
});

describe('AME Robot preference', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it('defaults to on for fresh and existing installations', () => {
    expect(readCache().ameRobot).toBe(true);
    localStorage.setItem(CACHE_KEY, JSON.stringify({ lastTheme: 'light' }));
    expect(readCache().ameRobot).toBe(true);
  });

  it('keeps AME Robot off when other preferences change', () => {
    updateCache({ ameRobot: false });
    updateCache({ backgroundGrain: false, lastTheme: 'system' });
    expect(readCache().ameRobot).toBe(false);
  });
});

describe('preferred action', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());
  it('defaults to Nothing for new and old caches', () => {
    expect(readCache().preferredAction).toBe('nothing');
    localStorage.setItem(CACHE_KEY, JSON.stringify({ lastTheme: 'light' }));
    expect(readCache().preferredAction).toBe('nothing');
  });
  it('retains the preferred action when another setting changes', () => {
    updateCache({ preferredAction: 'open' });
    updateCache({ lastTheme: 'system' });
    expect(readCache().preferredAction).toBe('open');
  });
});

describe('pinned rooms cache', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());
  it('defaults to no pins for new and old caches', () => {
    expect(readCache().pinnedRooms).toEqual({});
    localStorage.setItem(CACHE_KEY, JSON.stringify({ lastTheme: 'light' }));
    expect(readCache().pinnedRooms).toEqual({});
  });
  it('keeps pins when other preferences change', () => {
    updateCache({ pinnedRooms: { 'playhouse-platform-dev': ['demo'] } });
    updateCache({ lastTheme: 'system' });
    expect(readCache().pinnedRooms).toEqual({ 'playhouse-platform-dev': ['demo'] });
  });
});

describe('playroom overview preferences', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it('defaults to a grid with the colleagues list open for new and old caches', () => {
    expect(readCache()).toMatchObject({ playroomView: 'grid', colleaguesCollapsed: false });
    localStorage.setItem(CACHE_KEY, JSON.stringify({ lastTheme: 'light', groupByOwner: true }));
    expect(readCache()).toMatchObject({ playroomView: 'grid', colleaguesCollapsed: false });
  });

  it('retains view and the colleagues list independently when other preferences change', () => {
    updateCache({ playroomView: 'list' });
    updateCache({ colleaguesCollapsed: true });
    updateCache({ lastTheme: 'light' });
    expect(readCache()).toMatchObject({ playroomView: 'list', colleaguesCollapsed: true });
  });
});

describe('keep running in the menu bar choice', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it.each([
    {},
    { keepRunningInMenuBar: false },
    { keepRunningInMenuBar: false, keepRunningInMenuBarChoiceMade: 'unknown' },
  ])('asks for an absent or legacy false choice: %j', (stored) => {
    localStorage.setItem(CACHE_KEY, JSON.stringify(stored));
    expect(readCache().keepRunningInMenuBarChoiceMade).toBe(false);
  });

  it('treats a saved true as an existing choice', () => {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ keepRunningInMenuBar: true }));
    expect(readCache().keepRunningInMenuBarChoiceMade).toBe(true);
  });

  it('does not turn a legacy false into a choice when other settings change', () => {
    updateCache({ lastTheme: 'light' });
    expect(readCache().keepRunningInMenuBarChoiceMade).toBe(false);
  });

  it.each([true, false])(
    'remembers an explicit %j answer through other cache updates',
    (keepRunningInMenuBar) => {
      updateCache({ keepRunningInMenuBar, keepRunningInMenuBarChoiceMade: true });
      updateCache({ lastTheme: 'light' });
      expect(readCache()).toMatchObject({
        keepRunningInMenuBar,
        keepRunningInMenuBarChoiceMade: true,
      });
    },
  );
});
