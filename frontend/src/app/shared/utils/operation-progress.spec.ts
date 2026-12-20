import { describe, expect, it } from 'vitest';
import { describeProgressStep, HTTP_PROXY_WAIT_STEP } from './operation-progress';

describe('describeProgressStep', () => {
  it('recognises the wait for the HTTP proxy as acloud prints it, dots and all', () => {
    expect(
      describeProgressStep(
        '⏳ Waiting for the HTTP proxy of playroom "agent-1" to become ready (timeout 10m0s)....',
      ),
    ).toBe(HTTP_PROXY_WAIT_STEP);
  });

  it('recognises it without the icon', () => {
    expect(
      describeProgressStep(
        'Waiting for the HTTP proxy of playroom "a" to become ready (timeout 6m0s)',
      ),
    ).toBe(HTTP_PROXY_WAIT_STEP);
  });

  it('names the possible new node, which is why the wait is long', () => {
    expect(HTTP_PROXY_WAIT_STEP).toContain('new node');
  });

  it('says nothing for other waits and output', () => {
    for (const line of [
      '⏳ Waiting for playroom "agent-1" to become ready (timeout 10m0s)...',
      'Created the HTTP proxy for playroom "agent-1"',
      '',
    ]) {
      expect(describeProgressStep(line)).toBeNull();
    }
  });
});
