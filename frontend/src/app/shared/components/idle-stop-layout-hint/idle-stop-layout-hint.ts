import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { UPDATE_PLAYHOUSE_QUERY_PARAM } from '../../data/query-params';
import type { PlayhouseEntry } from '../../models/playhouse';
import { playhouseStopsIdleRooms } from '../../utils/playhouse-layout';

/** Shown where idle stop is set or explained, when the playhouse's layout has no idle reaper yet. */
@Component({
  selector: 'app-idle-stop-layout-hint',
  imports: [RouterLink],
  templateUrl: './idle-stop-layout-hint.html',
  styleUrl: './idle-stop-layout-hint.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class IdleStopLayoutHintComponent {
  readonly playhouse = input<PlayhouseEntry>();

  protected readonly visibleFor = computed(() => {
    const playhouse = this.playhouse();
    return playhouse && playhouseStopsIdleRooms(playhouse) === false ? playhouse : null;
  });
  protected readonly updateQueryParams = computed(() => ({
    [UPDATE_PLAYHOUSE_QUERY_PARAM]: this.visibleFor()?.Identity,
  }));
}
