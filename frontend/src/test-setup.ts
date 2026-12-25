import { afterAll, beforeEach, vi } from 'vitest';
import { wailsApi } from './app/core/services/wails-api';

// Unit tests never call native notification or Dock services.
beforeEach(() => {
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
    // PrimeNG respects reduced motion; skip CSS animation reads that can race jsdom
    // teardown and reject with Specificity.max errors after a dialog test finishes.
    matches: query === '(prefers-reduced-motion: reduce)',
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
  });
};

/**
 * jsdom throws "Cannot destructure property 'value' of 'Specificity.max(...)'" from
 * getComputedStyle when it meets a style rule it cannot score, for example while a
 * PrimeNG overlay looks for scrollable parents during teardown (#362). Answer that one
 * case with empty styles, as a browser would, instead of failing the whole run.
 */
const computeStyle = window.getComputedStyle.bind(window);
window.getComputedStyle = ((...styleArguments: Parameters<typeof computeStyle>) => {
  try {
    return computeStyle(...styleArguments);
  } catch (error) {
    if (error instanceof TypeError && error.message.includes('Specificity.max')) {
      return document.createElement('div').style;
    }
    throw error;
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
