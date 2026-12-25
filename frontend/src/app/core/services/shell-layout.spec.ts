import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { COMPACT_SHELL_MAX_WIDTH, ShellLayoutService } from './shell-layout';

describe('ShellLayoutService', () => {
  let listener: ((event: MediaQueryListEvent) => void) | null;
  let matches: boolean;
  let queries: string[];

  beforeEach(() => {
    listener = null;
    matches = false;
    queries = [];
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) =>
        ({
          get matches() {
            return matches;
          },
          media: query,
          addEventListener: (_: string, handler: (event: MediaQueryListEvent) => void) => {
            listener = handler;
            queries.push(query);
          },
          removeEventListener: () => {
            listener = null;
          },
        }) as unknown as MediaQueryList,
    );
  });

  it('asks for the width below 1100 px', () => {
    TestBed.inject(ShellLayoutService);
    expect(queries).toEqual([`(max-width: ${COMPACT_SHELL_MAX_WIDTH}px)`]);
    expect(COMPACT_SHELL_MAX_WIDTH).toBeLessThan(1100);
    expect(COMPACT_SHELL_MAX_WIDTH).toBeGreaterThan(1099);
  });

  it('starts from the current width and follows the window', () => {
    matches = true;
    const layout = TestBed.inject(ShellLayoutService);
    expect(layout.compact()).toBe(true);

    listener?.({ matches: false } as MediaQueryListEvent);
    expect(layout.compact()).toBe(false);
    listener?.({ matches: true } as MediaQueryListEvent);
    expect(layout.compact()).toBe(true);
  });

  it('stops listening when the injector is destroyed', () => {
    TestBed.inject(ShellLayoutService);
    expect(listener).not.toBeNull();
    TestBed.resetTestingModule();
    expect(listener).toBeNull();
  });
});
