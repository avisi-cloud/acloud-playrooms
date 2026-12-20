import { dummyActivityOutput } from './fixtures';
import type { CliEvent } from '../services/cli-console';

type ActivityEventName = 'cli:started' | 'cli:output' | 'cli:done';
type ActivityListener = (name: ActivityEventName, event: CliEvent) => void;
const listeners = new Set<ActivityListener>();

export function onDummyActivityEvent(listener: ActivityListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

// Dummy events illustrate the activity UI without contacting Wails or acloud.
export async function simulateActivity<T>(
  operationId: string,
  command: string[],
  action: () => Promise<T>,
  warnings: string[] = [],
): Promise<T> {
  const started = Date.now();
  const startedAt = new Date(started).toISOString();
  const emit = (name: ActivityEventName, event: CliEvent) =>
    listeners.forEach((listener) => listener(name, { operationId, ...event }));
  emit('cli:started', { command: ['dummy-preview', ...command], startedAt });
  try {
    if (command.join(' ') === 'playroom create proxy-wait-demo') {
      const line =
        '⏳ Waiting for the HTTP proxy of playroom "proxy-wait-demo" to become ready (timeout 6m0s)';
      await delay(500);
      emit('cli:output', { stream: 'stdout', line, partial: true });
      await delay(1000);
      emit('cli:output', { stream: 'stdout', line: line + '.', partial: true });
      await delay(1000);
      emit('cli:output', { stream: 'stdout', line: line + '..' });
    } else {
      for (const line of dummyActivityOutput) emit('cli:output', { stream: 'stdout', line });
      await delay(800);
    }
    const result = await action();
    for (const line of warnings) emit('cli:output', { stream: 'stderr', line });
    emit('cli:done', {
      startedAt,
      endedAt: new Date().toISOString(),
      durationMilliseconds: Date.now() - started,
      exitCode: 0,
    });
    return result;
  } catch (error) {
    emit('cli:done', {
      startedAt,
      endedAt: new Date().toISOString(),
      durationMilliseconds: Date.now() - started,
      exitCode: 1,
      error: String(error),
    });
    throw error;
  }
}
