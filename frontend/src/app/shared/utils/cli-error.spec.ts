import { describe, expect, it } from 'vitest';
import {
  commandFix,
  credentialStoreProblemOf,
  describeError,
  explainFailure,
  failureSaysResumeWithPlayhouseUpdate,
} from './cli-error';

describe('explainFailure', () => {
  it('splits the CLI template into what went wrong and what to do about it', () => {
    const message =
      'playroom "ai-buddy" is owned by jasper@avisi.nl, not you (sem@avisi.nl); pass --force to act on it anyway';

    expect(explainFailure(message)).toEqual({
      problem: 'Playroom "ai-buddy" is owned by jasper@avisi.nl, not you (sem@avisi.nl)',
      remedy: 'Pass --force to act on it anyway',
    });
  });

  it('explains an HTTP proxy that was not ready in time as a proxy problem, with its way out', () => {
    const message =
      'timed out after 6m0s waiting for the HTTP proxy of playroom "agent-1", so the playroom may have no internet access: check that its image can be pulled, runs without Linux capabilities and listens on port 3128, and that the playroom node pool has space (raise its max nodes)';

    expect(explainFailure(message)).toEqual({
      problem:
        'The HTTP proxy of playroom "agent-1" was not ready after 6m0s, so the playroom may have no internet access',
      remedy:
        'Check that its image can be pulled, runs without Linux capabilities and listens on port 3128, and that the playroom node pool has space (raise its max nodes)',
    });
  });

  it('does not mistake another wait timeout for the proxy one', () => {
    expect(explainFailure('timed out after 10m0s waiting for playroom "x"').problem).toBe(
      'Timed out after 10m0s waiting for playroom "x"',
    );
  });

  it('reads the message out of a rejected binding call', () => {
    const thrown = new Error(
      JSON.stringify({
        message: 'no playroom "ghost" in playhouse "playhouse-ame"',
        cause: { Arguments: ['playroom', 'start', 'ghost'], ExitCode: 1 },
      }),
    );

    expect(explainFailure(thrown).problem).toBe('No playroom "ghost" in playhouse "playhouse-ame"');
  });

  it('reads it out of the same call stringified, prefix and all', () => {
    const stringified = `Error: ${JSON.stringify({ message: 'playhouse must not be empty' })}`;

    expect(explainFailure(stringified).problem).toBe('Playhouse must not be empty');
  });

  it('takes the lines a failure printed after itself as the remedy', () => {
    const message =
      'cluster did not start within timeout\n\nThis is always safe to re-run to resume where it left off:\n  acloud playhouse update demo';

    expect(explainFailure(message)).toEqual({
      problem: 'Cluster did not start within timeout',
      remedy:
        'This is always safe to re-run to resume where it left off: acloud playhouse update demo',
    });
  });

  it('leaves a message that follows no template as one problem with no remedy', () => {
    expect(explainFailure('--port none cannot be combined with other --port values')).toEqual({
      problem: '--port none cannot be combined with other --port values',
      remedy: '',
    });
  });

  it('says something a user can act on when the command said nothing', () => {
    expect(explainFailure('   ').problem).toBe('The command failed. Open Activity for the output.');
  });

  it('reduces an HTML error page to what it actually said', () => {
    const page =
      '<!DOCTYPE html><html lang="en"><body><pre>Cannot POST /wails/runtime</pre></body></html>';

    expect(explainFailure(page).problem).toBe('Cannot POST /wails/runtime');
  });
});

describe('describeError', () => {
  it('is the problem on its own, for places with room for one line', () => {
    expect(describeError('playroom "x" is owned by someone else; pass --force to act on it')).toBe(
      'Playroom "x" is owned by someone else',
    );
  });

  it('truncates a message too long for the space it has', () => {
    expect(describeError('a'.repeat(400)).length).toBe(160);
  });
});

describe('failureSaysResumeWithPlayhouseUpdate', () => {
  // What acloud 0.39 prints when create fails after the cluster was made.
  const createdButNotSetUp =
    'Error: the cluster did not start within 20m0s\n\nThe playhouse was created but not fully set up. This is safe to resume with:\n  /opt/homebrew/bin/acloud playhouse update demo --exposure nodeport';

  it('recognises a create that got as far as the cluster, whatever path acloud ran from', () => {
    expect(failureSaysResumeWithPlayhouseUpdate(new Error(createdButNotSetUp))).toBe(true);
  });

  it('does not offer a resume for a create that made nothing', () => {
    expect(
      failureSaysResumeWithPlayhouseUpdate(
        'playhouse "playhouse-demo" already exists\n\nTo bring it up to date with this acloud, run:\n  acloud playhouse update demo',
      ),
    ).toBe(false);
    expect(failureSaysResumeWithPlayhouseUpdate('no cloud account found')).toBe(false);
  });
});

describe('command fixes from CLI messages', () => {
  it.each([
    ['ensure local kubeconfig: session not active', 'signIn'],
    [
      'list playrooms: the server has asked for the client to provide credentials (get pods)',
      'signIn',
    ],
    [
      'playroom "demo" is missing the latest security hardening; run /opt/bin/acloud playroom update demo --playhouse ph to apply it (the playroom restarts)',
      'updatePlayroom',
    ],
    [
      "image \"claude-code-dind\" runs a Docker daemon and requires a privileged playroom (--privileged at create); use 'claude-code' (or 'claude-code-rootless') for an unprivileged playroom",
      'safety',
    ],
  ] as const)('recognises the real message: %s', (message, fix) => {
    expect(commandFix(new Error(JSON.stringify({ message })))).toBe(fix);
  });

  it.each([
    'no valid login\nPlease use: acloud auth login',
    'connection expired',
    'playroom demo is outdated',
    'image needs privileged mode',
    'playroom "demo" is missing the latest security hardening; it is ephemeral and can\'t be updated in place, so delete it and create a new one to apply it',
    'this playhouse has no dedicated privileged node pool',
    'network unavailable',
  ])('leaves unrelated failures alone: %s', (message) => {
    expect(commandFix(message)).toBeNull();
  });

  it('matches the full output beyond the toast truncation', () => {
    const message =
      'while listing playrooms: '.repeat(20) +
      'the server has asked for the client to provide credentials';
    expect(commandFix(message)).toBe('signIn');
  });
});

it('gives drawer instructions when the HTTP proxy configuration is missing', () => {
  const failure = new Error(
    "the configuration of this playroom's HTTP proxy is missing: pass both --http-proxy-env and --http-proxy-file again (none if it has none), and --http-proxy-generate-ca if it had a generated CA",
  );
  expect(explainFailure(failure)).toEqual({
    problem: 'The configuration of this playroom’s HTTP proxy is missing.',
    remedy:
      'Reopen Edit and go to Safety. Replace the proxy variables and files, or choose Remove all for an empty set. Generate a new CA if the proxy used one.',
  });
});

describe('credential store problems', () => {
  // What the Wails bridge hands back for an acloud failure the backend recognised.
  const failureWith = (CredentialStore: unknown) =>
    Object.assign(new Error('store the access token of context "dev": no secret service'), {
      cause: { Arguments: ['playroom', 'list'], ExitCode: 1, Stderr: '', CredentialStore },
    });

  it("reads the kind the backend worked out, and acloud's suggested command", () => {
    expect(
      credentialStoreProblemOf(
        failureWith({
          Kind: 'cannot-store',
          SuggestedCommand: 'acloud auth login --insecure-storage',
        }),
      ),
    ).toEqual({ Kind: 'cannot-store', SuggestedCommand: 'acloud auth login --insecure-storage' });
    expect(credentialStoreProblemOf(failureWith({ Kind: 'not-supported' }))).toEqual({
      Kind: 'not-supported',
      SuggestedCommand: '',
    });
  });

  it.each([
    ['a failure without the field', failureWith(undefined)],
    ['a kind this app does not know', failureWith({ Kind: 'something-new' })],
    ['a plain error', new Error('store the access token of context "x": boom')],
    ['text', 'store the access token of context "x": boom'],
    ['nothing', null],
  ])('does not take %s for a credential store problem', (_name, value) => {
    expect(credentialStoreProblemOf(value)).toBeNull();
  });

  it('explains it instead of repeating the raw command error', () => {
    expect(explainFailure(failureWith({ Kind: 'cannot-store', SuggestedCommand: '' }))).toEqual({
      problem: 'Your system has no credential store, or it is locked.',
      remedy: 'acloud can keep your credentials in plain text in ~/.acloud.yaml instead.',
    });
  });
});
