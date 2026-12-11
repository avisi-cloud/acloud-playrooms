import { repeatWhileTheWindowIsVisible } from './repeat-while-visible';

describe('repeatWhileTheWindowIsVisible', () => {
  let visibility: DocumentVisibilityState;
  const setWindowVisibility = (state: DocumentVisibilityState) => {
    visibility = state;
    document.dispatchEvent(new Event('visibilitychange'));
  };

  beforeEach(() => {
    vi.useFakeTimers();
    visibility = 'visible';
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('ticks on the interval while visible and skips the ticks while hidden', () => {
    const tick = vi.fn();
    const stop = repeatWhileTheWindowIsVisible(tick, 10_000, false);
    vi.advanceTimersByTime(20_000);
    expect(tick).toHaveBeenCalledTimes(2);
    setWindowVisibility('hidden');
    vi.advanceTimersByTime(60_000);
    expect(tick).toHaveBeenCalledTimes(2);
    setWindowVisibility('visible');
    expect(tick).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(10_000);
    expect(tick).toHaveBeenCalledTimes(3);
    stop();
  });

  it('ticks once when the window is shown again, if asked', () => {
    const tick = vi.fn();
    const stop = repeatWhileTheWindowIsVisible(tick, 10_000, true);
    setWindowVisibility('visible');
    expect(tick).not.toHaveBeenCalled();
    setWindowVisibility('hidden');
    setWindowVisibility('visible');
    expect(tick).toHaveBeenCalledOnce();
    stop();
  });

  it('stops ticking and listening once stopped', () => {
    const tick = vi.fn();
    repeatWhileTheWindowIsVisible(tick, 10_000, true)();
    setWindowVisibility('hidden');
    setWindowVisibility('visible');
    vi.advanceTimersByTime(60_000);
    expect(tick).not.toHaveBeenCalled();
  });
});
