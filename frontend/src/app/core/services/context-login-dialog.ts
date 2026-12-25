import { Injectable, signal } from '@angular/core';

export type ContextLoginRequest = { kind: 'add' } | { kind: 'token'; context: string };

@Injectable({ providedIn: 'root' })
export class ContextLoginDialogService {
  readonly request = signal<ContextLoginRequest | null>(null);
}
