import { Injectable, computed, inject, signal } from '@angular/core';
import { PlayroomStateService } from '../../../../core/services/playroom-state';
import { ScopeService } from '../../../../core/services/scope';
import {
  type ClusterDetails,
  type PlayhouseEntry,
  wailsApi,
} from '../../../../core/services/wails-api';
import { describePlayhouseStatus } from '../../../../shared/utils/playhouse-status';
import { describePlayhouseUpgrade } from '../../../../shared/utils/playhouse-upgrade';

const FACT_CACHE_MS = 15_000;

class PlayhouseFactCache<T> {
  private readonly values = signal(new Map<string, T | undefined>());
  private readonly reads = new Map<string, { startedAt: number; pending?: Promise<void> }>();

  get(key: string): T | undefined {
    return this.values().get(key);
  }

  loadIfStale(key: string, read: () => Promise<T | undefined>, refresh: boolean): Promise<void> {
    const previous = this.reads.get(key);
    if (!refresh && previous) {
      if (previous.pending) return previous.pending;
      if (Date.now() - previous.startedAt < FACT_CACHE_MS) return Promise.resolve();
    }

    const startedAt = Date.now();
    const pending = Promise.resolve()
      .then(read)
      .catch(() => undefined)
      .then((value) => {
        if (this.reads.get(key)?.pending !== pending) return;
        this.values.update((values) => new Map(values).set(key, value));
        this.reads.set(key, { startedAt });
      });
    this.reads.set(key, { startedAt, pending });
    return pending;
  }
}

@Injectable({ providedIn: 'root' })
export class PlayhouseFactsService {
  private readonly state = inject(PlayroomStateService);
  private readonly scope = inject(ScopeService);
  private readonly cache = computed(() => {
    this.state.scopeRevision();
    return {
      clusters: new PlayhouseFactCache<ClusterDetails>(),
      playroomCounts: new PlayhouseFactCache<number>(),
      versions: new PlayhouseFactCache<string[]>(),
    };
  });

  async loadPlayhouseFacts(
    playhouses: readonly PlayhouseEntry[],
    isCurrent: () => boolean,
    refresh = false,
  ): Promise<void> {
    const cache = this.cache();
    const canRead = () => isCurrent() && cache === this.cache() && !this.scope.switching();
    if (!playhouses.length || !canRead()) return;
    const clusterReads = playhouses
      .filter(({ Identity: identity }) => identity)
      .map(({ Identity: identity }) =>
        cache.clusters.loadIfStale(identity, () => wailsApi.getPlayhouseCluster(identity), refresh),
      );
    const versionRead = clusterReads.length
      ? cache.versions.loadIfStale(
          'versions',
          async () => (await wailsApi.listClusterVersions()).map(({ version }) => version),
          refresh,
        )
      : Promise.resolve();

    const loadPlayroomCounts = async () => {
      for (const { Identity: identity, Slug: slug } of playhouses) {
        if (!canRead()) break;
        if (!slug) continue;
        await cache.playroomCounts.loadIfStale(
          identity || slug,
          async () => (await wailsApi.listPlayrooms({ Playhouse: slug }))?.length,
          refresh,
        );
      }
    };
    await Promise.all([...clusterReads, versionRead, loadPlayroomCounts()]);
  }

  status(playhouse: PlayhouseEntry) {
    const cluster = this.cluster(playhouse);
    const status = describePlayhouseStatus({
      ...cluster,
      status: cluster?.status || playhouse.Status,
    });
    return status.label === 'Not reported' ? undefined : status;
  }

  type(playhouse: PlayhouseEntry): string | undefined {
    return this.cluster(playhouse)?.type;
  }

  version(playhouse: PlayhouseEntry): string {
    return this.cluster(playhouse)?.version || playhouse.Version;
  }

  upgrade(playhouse: PlayhouseEntry) {
    return describePlayhouseUpgrade(
      this.cluster(playhouse) ?? null,
      this.cache().versions.get('versions') ?? null,
    );
  }

  playroomCount(playhouse: PlayhouseEntry): number | undefined {
    return this.cache().playroomCounts.get(playhouse.Identity || playhouse.Slug);
  }

  isDeleteProtected(playhouse: PlayhouseEntry): boolean {
    return this.cluster(playhouse)?.deleteProtection === true;
  }

  private cluster(playhouse: PlayhouseEntry): ClusterDetails | undefined {
    return this.cache().clusters.get(playhouse.Identity);
  }
}
