import { Injectable, computed, inject, resource } from '@angular/core';
import type { Playroom } from '../../shared/models';
import {
  describePlayroomNodeStart,
  waitingPlayroomPoolLabel,
} from '../../shared/utils/playroom-capacity';
import { PlayroomStateService } from './playroom-state';
import { wailsApi } from './wails-api';
import { findPlayhouse } from '../../shared/utils/playhouse-reference';

@Injectable({ providedIn: 'root' })
export class PlayroomNodeStartService {
  private readonly state = inject(PlayroomStateService);

  private readonly hasWaitingRoom = computed(() =>
    this.state
      .rooms()
      .some(
        (room) =>
          room.playhouse === this.state.playhouse() && waitingPlayroomPoolLabel(room) !== null,
      ),
  );
  private readonly pools = resource({
    params: () => {
      const playhouse = this.state.playhouse();
      const scopeRevision = this.state.scopeRevision();
      return playhouse && this.hasWaitingRoom() ? { playhouse, scopeRevision } : undefined;
    },
    loader: async ({ params, abortSignal }) => {
      try {
        const playhouses = await wailsApi.listPlayhouses();
        const identity = findPlayhouse(params.playhouse, playhouses)?.Identity;
        if (!identity || abortSignal.aborted) return null;
        return await wailsApi.listPlayhouseNodePools(identity);
      } catch {
        return null;
      }
    },
  });

  hintFor(room: Playroom): string | null {
    if (room.playhouse !== this.state.playhouse()) return null;
    return describePlayroomNodeStart(this.pools.value() ?? null, room);
  }
}
