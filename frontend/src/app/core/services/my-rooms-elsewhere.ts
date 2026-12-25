import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { Playroom } from '../../shared/models';
import { describeError, listingToRoom } from '../../shared/utils';
import { PlayroomStateService } from './playroom-state';
import { type PlayhouseEntry, wailsApi } from './wails-api';

/** The most playhouses one search reads; each read is a command that logs in to that playhouse. */
export const MAX_PLAYHOUSES_READ = 25;

export type ElsewhereReadState = 'waiting' | 'reading' | 'read' | 'failed';

/** What one playhouse said when asked for your playrooms. */
export interface ElsewhereRead {
  playhouse: PlayhouseEntry;
  state: ElsewhereReadState;
  /** Empty until `state` is `read`. */
  rooms: Playroom[];
  /** What acloud said when the playhouse could not be read; empty otherwise. */
  error: string;
}

/**
 * "Find mine in all playhouses": the playrooms you own in the other playhouses
 * of the organisation. acloud has no call for all of them, so this runs
 * `playroom list --mine` once per playhouse, one after the other, and only when
 * asked. A playhouse that cannot be read says why and the others carry on.
 */
@Injectable({ providedIn: 'root' })
export class MyRoomsElsewhereService {
  private readonly state = inject(PlayroomStateService);
  private readonly _reads = signal<ElsewhereRead[]>([]);
  private readonly _started = signal(false);
  private readonly _running = signal(false);
  private readonly _notRead = signal(0);
  private readonly _listError = signal('');
  private run = 0;

  /** One entry per playhouse, filled in as the reads come back. */
  readonly reads = this._reads.asReadonly();
  /** True from the click until it is hidden or the context or organisation changes. */
  readonly started = this._started.asReadonly();
  readonly running = this._running.asReadonly();
  /** Playhouses beyond MAX_PLAYHOUSES_READ that were not read. */
  readonly notRead = this._notRead.asReadonly();
  /** Set when the list of playhouses itself could not be read. */
  readonly listError = this._listError.asReadonly();

  constructor() {
    // Rooms found under another context or organisation are not these.
    let seen = this.state.scopeRevision();
    effect(() => {
      const revision = this.state.scopeRevision();
      if (revision === seen) return;
      seen = revision;
      untracked(() => this.forget());
    });
  }

  /** Drops the results and stops reading; what is still in flight is ignored. */
  forget(): void {
    this.run += 1;
    this._reads.set([]);
    this._started.set(false);
    this._running.set(false);
    this._notRead.set(0);
    this._listError.set('');
  }

  async find(): Promise<void> {
    if (this._running()) return;
    this.forget();
    const run = this.run;
    const revision = this.state.scopeRevision();
    const current = () => run === this.run && revision === this.state.scopeRevision();
    this._started.set(true);
    this._running.set(true);

    let playhouses: PlayhouseEntry[];
    try {
      playhouses = await wailsApi.listPlayhouses();
    } catch (error) {
      if (!current()) return;
      this._listError.set(describeError(error));
      this._running.set(false);
      return;
    }
    if (!current()) return;

    // Two environments can use the same slug, and `--playhouse` takes the slug.
    const seen = new Set<string>([this.state.playhouse()]);
    const others = playhouses.filter(({ Slug: slug }) => {
      if (!slug || seen.has(slug)) return false;
      seen.add(slug);
      return true;
    });
    const targets = others.slice(0, MAX_PLAYHOUSES_READ);
    this._notRead.set(others.length - targets.length);
    this._reads.set(
      targets.map((playhouse) => ({ playhouse, state: 'waiting', rooms: [], error: '' })),
    );

    for (const [index, { Slug: slug }] of targets.entries()) {
      if (!current()) return;
      this.update(index, { state: 'reading' });
      try {
        const listing = await wailsApi.listPlayrooms({ Playhouse: slug, Mine: true });
        if (!current()) return;
        this.update(index, {
          state: 'read',
          rooms: (listing ?? []).map((entry) => listingToRoom(entry, slug)),
        });
      } catch (error) {
        if (!current()) return;
        this.update(index, { state: 'failed', error: describeError(error) });
      }
    }
    if (current()) this._running.set(false);
  }

  private update(index: number, change: Partial<ElsewhereRead>): void {
    this._reads.update((reads) =>
      reads.map((read, position) => (position === index ? { ...read, ...change } : read)),
    );
  }
}
