import { afterAll, beforeEach, vi } from 'vitest';
import { wailsApi } from './app/core/services/wails-api';

// Unit tests never call native notification or Dock services.
beforeEach(() => {
  vi.spyOn(wailsApi, 'setSchedulePlayhouse').mockResolvedValue();
  vi.spyOn(wailsApi, 'getScheduleSettings').mockResolvedValue({
    Enabled: false,
    Time: '22:00',
    Days: 'weekdays',
    IdleHours: 4,
  });
  vi.spyOn(wailsApi, 'setScheduleSettings').mockResolvedValue();
  vi.spyOn(wailsApi, 'getScheduleNotices').mockResolvedValue([]);
  vi.spyOn(wailsApi, 'onScheduleNotice').mockReturnValue(() => undefined);
  vi.spyOn(wailsApi, 'getRoomKeepRunning').mockResolvedValue(false);
  vi.spyOn(wailsApi, 'setRoomKeepRunning').mockResolvedValue();
  vi.spyOn(wailsApi, 'onDeepLink').mockReturnValue(() => undefined);
  vi.spyOn(wailsApi, 'setDockBadge').mockResolvedValue();
  vi.spyOn(wailsApi, 'sendDesktopNotification').mockResolvedValue();
  vi.spyOn(wailsApi, 'onDesktopNotificationClick').mockReturnValue(() => undefined);
  // The app shell starts these at launch without awaiting them; left unmocked, their
  // failures are logged after a test file finishes and Vitest fails the run with an
  // unhandled EnvironmentTeardownError even though every test passed.
  vi.spyOn(wailsApi, 'getAppVersion').mockResolvedValue('1.0.0');
  vi.spyOn(wailsApi, 'checkUpdates').mockResolvedValue({
    AppVersion: '',
    AcloudVersion: '',
    AcloudChannel: '',
  });
  vi.spyOn(wailsApi, 'setMenuBarRooms').mockResolvedValue();
  vi.spyOn(wailsApi, 'setKeepRunningInMenuBar').mockResolvedValue();
  vi.spyOn(wailsApi, 'onWindowCloseChoice').mockReturnValue(() => undefined);
  vi.spyOn(wailsApi, 'setWindowTitle').mockResolvedValue();
});

// jsdom does not implement the browser's system-theme and responsive media queries.
window.matchMedia = (query: string): MediaQueryList => {
  const mediaQuery = new EventTarget();
  return Object.assign(mediaQuery, {
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
  });
};

// jsdom 28 throws "Cannot destructure property 'value' of 'Specificity.max(...)'" when
// a PrimeNG motion reads the style of an element a closed dialog already detached; the
// throw surfaces as a random unhandled rejection. An empty style ends that motion at once.
const computeStyle = window.getComputedStyle.bind(window);
window.getComputedStyle = ((...styleArguments: Parameters<typeof computeStyle>) => {
  try {
    return computeStyle(...styleArguments);
  } catch (error) {
    if (!(error instanceof TypeError) || !error.message.includes('Specificity.max')) throw error;
    return document.createElement('div').style;
  }
}) as typeof window.getComputedStyle;

/**
 * Stops a timer started at import time from outliving the file that started it,
 * which is how the Wails runtime's poll fails whichever file runs next.
 */
const startInterval = window.setInterval.bind(window);
const started = new Set<number>();

window.setInterval = ((...intervalArguments: Parameters<typeof startInterval>) => {
  const id = startInterval(...intervalArguments);
  started.add(id);
  return id;
}) as typeof window.setInterval;

afterAll(() => {
  for (const id of started) window.clearInterval(id);
  started.clear();
});
