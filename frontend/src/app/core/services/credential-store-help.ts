import { Injectable, signal } from '@angular/core';
import {
  credentialStoreProblemOf,
  type CredentialStoreProblemKind,
} from '../../shared/utils/cli-error';
import type { FailureAction } from './command-fix';

/** The explanation of a credential store problem, opened from wherever a failure or a sign-in mentions it. */
@Injectable({ providedIn: 'root' })
export class CredentialStoreHelpService {
  readonly visible = signal(false);
  readonly kind = signal<CredentialStoreProblemKind>('cannot-store');
  readonly suggestedCommand = signal('');

  /** Without a problem, the user only suspects one, so the explanation stays general. */
  show(problem?: { Kind: CredentialStoreProblemKind; SuggestedCommand: string }): void {
    this.kind.set(problem?.Kind ?? 'cannot-store');
    this.suggestedCommand.set(problem?.SuggestedCommand ?? '');
    this.visible.set(true);
  }

  close(): void {
    this.visible.set(false);
  }

  /** What a failed command offers when the credential store caused it; undefined for any other failure. */
  actionFor(error: unknown): FailureAction | undefined {
    const problem = credentialStoreProblemOf(error);
    if (!problem) return undefined;
    return {
      label: 'Fix credential storage',
      busy: signal(false),
      run: async () => this.show(problem),
    };
  }
}
