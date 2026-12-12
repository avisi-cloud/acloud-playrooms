import { createMotion } from '@primeuix/motion';

// Exercise PrimeNG's real motion engine rather than replacing it with a mock.
describe('Unit-test motion', () => {
  afterEach(() => vi.restoreAllMocks());

  it('finishes enter and leave hooks without reading CSS animation styles', async () => {
    const computeStyle = vi.spyOn(window, 'getComputedStyle').mockImplementation(() => {
      throw new Error('Unit-test motion must not read CSS animation styles');
    });
    const onAfterEnter = vi.fn();
    const onAfterLeave = vi.fn();
    const motion = createMotion(document.createElement('div'), { onAfterEnter, onAfterLeave });

    await motion.enter();
    await motion.leave();

    expect(onAfterEnter).toHaveBeenCalledOnce();
    expect(onAfterLeave).toHaveBeenCalledOnce();
    expect(computeStyle).not.toHaveBeenCalled();
    motion.cancel();
  });

  it('keeps unrelated responsive and system-theme media queries unmatched', () => {
    expect(window.matchMedia('(min-width: 800px)').matches).toBe(false);
    expect(window.matchMedia('(prefers-color-scheme: dark)').matches).toBe(false);
  });
});
