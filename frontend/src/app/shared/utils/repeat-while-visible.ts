/** Ticks every `intervalMs` only while the window is visible, and optionally once when it is shown again; returns the stop function. */
export function repeatWhileTheWindowIsVisible(
  tick: () => void,
  intervalMs: number,
  tickWhenShownAgain: boolean,
): () => void {
  const timer = setInterval(() => {
    if (document.visibilityState === 'visible') tick();
  }, intervalMs);
  let wasVisible = document.visibilityState === 'visible';
  const tickIfShownAgain = () => {
    const visible = document.visibilityState === 'visible';
    if (visible && !wasVisible && tickWhenShownAgain) tick();
    wasVisible = visible;
  };
  document.addEventListener('visibilitychange', tickIfShownAgain);
  return () => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', tickIfShownAgain);
  };
}
