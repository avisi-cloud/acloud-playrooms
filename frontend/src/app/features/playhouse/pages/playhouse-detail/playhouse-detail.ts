import { Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { TagModule } from 'primeng/tag';
import { TooltipModule } from 'primeng/tooltip';
import { EMPTY, Subject, catchError, exhaustMap, from } from 'rxjs';
import { PageLoadingService } from '../../../../core/services/page-loading';
import { PlayhouseJobsService } from '../../../../core/services/playhouse-jobs';
import { PlayroomStateService } from '../../../../core/services/playroom-state';
import { ScopeService } from '../../../../core/services/scope';
import { ShortcutsService } from '../../../../core/services/shortcuts';
import { TerminalPlayhouseService } from '../../../../core/services/terminal-playhouse';
import {
  type ClusterDetails,
  type NodePoolDetails,
  type PlayhouseEntry,
  type PlayhouseUpdateInput,
  wailsApi,
} from '../../../../core/services/wails-api';
import { PageHeadingDirective } from '../../../../shared/directives/page-heading';
import {
  describeError,
  describeLayout,
  describeLayoutNote,
  describePlayhouseUpgrade,
} from '../../../../shared/utils';
import { repeatWhileTheWindowIsVisible } from '../../../../shared/utils/repeat-while-visible';
import { playhouseReference } from '../../../../shared/utils/playhouse-reference';
import { describePlayhouseStatus } from '../../../../shared/utils/playhouse-status';
import { UpdatePlayhouseDrawerComponent } from '../../components/update-playhouse-drawer/update-playhouse-drawer';

const NOT_REPORTED = 'Not reported';
const STATUS_POLL_MS = 10000;

const upgradeStrategies: Record<NodePoolDetails['upgradeStrategy'], string> = {
  '': NOT_REPORTED,
  REPLACE: 'Replace',
  INPLACE: 'In place',
  INPLACE_WITHOUT_DRAIN: 'In place without drain',
  REPLACE_MINOR_INPLACE_PATCH: 'Replace for minor, in place for patch',
  REPLACE_MINOR_INPLACE_PATCH_WITHOUT_DRAIN: 'Replace for minor, in place without drain for patch',
};

const securityUpdates: Record<NodePoolDetails['securityUpdatesOnJoin'], string> = {
  '': NOT_REPORTED,
  OFF: 'Off',
  INSTALL: 'Security updates',
  INSTALL_AND_REBOOT: 'Security updates and reboot if needed',
  UPGRADE: 'All updates',
  UPGRADE_AND_REBOOT: 'All updates and reboot if needed',
};

function setting(value: boolean | null | undefined): string {
  return value == null ? NOT_REPORTED : value ? 'On' : 'Off';
}

function amount(value: number | null | undefined, unit = ''): string {
  return value == null ? NOT_REPORTED : `${value}${unit}`;
}

/** "8 cores, 16 GiB": what the cluster is configured for, with a part that was not reported said so. */
export function describeConfiguredCapacity(
  cpu: number | null | undefined,
  memoryMiB: number | null | undefined,
): string {
  if (cpu == null && memoryMiB == null) return NOT_REPORTED;
  const cores = cpu == null ? 'CPU not reported' : `${cpu} ${cpu === 1 ? 'core' : 'cores'}`;
  const memory =
    memoryMiB == null
      ? 'memory not reported'
      : memoryMiB % 1024 === 0
        ? `${memoryMiB / 1024} GiB`
        : `${memoryMiB} MiB`;
  return `${cores}, ${memory}`;
}

export function nodePoolSize(pool: NodePoolDetails): string {
  if (pool.autoScaling == null) return NOT_REPORTED;
  if (!pool.autoScaling) return amount(pool.minSize);
  if (pool.minSize == null || pool.maxSize == null) {
    return `Min ${amount(pool.minSize)} · Max ${amount(pool.maxSize)}`;
  }
  return `${pool.minSize}–${pool.maxSize}`;
}

@Component({
  selector: 'app-playhouse-detail-page',
  imports: [
    ButtonModule,
    PageHeadingDirective,
    RouterLink,
    TagModule,
    TooltipModule,
    UpdatePlayhouseDrawerComponent,
  ],
  templateUrl: './playhouse-detail.html',
  styleUrl: './playhouse-detail.css',
})
export class PlayhouseDetailPageComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly terminalPlayhouse = inject(TerminalPlayhouseService);
  private readonly jobs = inject(PlayhouseJobsService);
  private readonly state = inject(PlayroomStateService);
  private readonly scope = inject(ScopeService);
  private readonly pageLoading = inject(PageLoadingService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly params = toSignal(this.route.paramMap, { requireSync: true });
  private request = 0;

  readonly loading = signal(true);
  readonly refreshing = signal(false);
  readonly failure = signal('');
  readonly clusterFailure = signal('');
  /** True when the last status read failed and the shown status is the last known one. */
  readonly statusStale = signal(false);
  readonly nodePoolsFailure = signal('');
  readonly playhouse = signal<PlayhouseEntry | null>(null);
  /** The whole list, because a playhouse is referred to by `<environment>/<slug>` when its slug is not unique. */
  private readonly listedPlayhouses = signal<PlayhouseEntry[]>([]);
  readonly showUpdate = signal(false);
  /** Kept while the drawer is open, so a refresh does not reset what was typed. */
  readonly updateTarget = signal<PlayhouseEntry | null>(null);
  /** The same rule as the table row: no action while the playhouse is being updated or deleted. */
  readonly actionsAvailable = computed(() => {
    const slug = this.playhouse()?.Slug;
    return !!slug && !this.jobs.isConverging(slug) && !this.jobs.isDeleting(slug);
  });
  readonly updating = computed(() => {
    const slug = this.playhouse()?.Slug;
    return !!slug && this.jobs.isConverging(slug);
  });
  readonly canBringUpToDate = computed(() => {
    const playhouse = this.playhouse();
    return (
      !!playhouse &&
      this.actionsAvailable() &&
      describeLayout(playhouse).opensUpdate &&
      !this.jobs.canResume(playhouse.Slug)
    );
  });
  readonly cluster = signal<ClusterDetails | null>(null);
  readonly playhouseStatus = computed(() =>
    describePlayhouseStatus(this.cluster() ?? { status: this.playhouse()?.Status ?? '' }),
  );
  private readonly statusTransitioning = computed(
    () => this.cluster() !== null && this.playhouseStatus().transitioning,
  );
  readonly nodePools = signal<NodePoolDetails[] | null>(null);
  private readonly clusterVersions = signal<string[] | null>(null);
  readonly notReported = NOT_REPORTED;
  /** What the playhouse holds, said under its name; empty until it is read. */
  private readonly playroomCount = signal<number | undefined>(undefined);
  readonly subline = computed(() => {
    const playhouse = this.playhouse();
    if (!playhouse) return '';
    const count = this.playroomCount();
    return [
      playhouse.Environment,
      count === undefined ? '' : `${count} ${count === 1 ? 'playroom' : 'playrooms'}`,
    ]
      .filter(Boolean)
      .join(' · ');
  });
  /** The same line the table shows under an outdated layout; quiet while a job owns the playhouse. */
  readonly layoutNote = computed(() => {
    const playhouse = this.playhouse();
    if (!playhouse || !this.actionsAvailable() || this.jobs.canResume(playhouse.Slug)) return null;
    return describeLayoutNote(playhouse);
  });

  readonly groups = computed(() => {
    const cluster = this.cluster();
    const playhouse = this.playhouse();
    const upgrade = describePlayhouseUpgrade(cluster, this.clusterVersions());
    const next =
      upgrade.state === 'available'
        ? `${upgrade.version}${upgrade.installsAutomatically ? ', installs automatically' : ''}`
        : upgrade.state === 'up-to-date'
          ? 'Up to date'
          : null;
    const layout = playhouse?.LayoutVersion;
    return [
      {
        id: 'version',
        title: 'Version',
        icon: 'pi-tag',
        facts: [
          { label: 'Kubernetes', value: cluster?.version || playhouse?.Version || NOT_REPORTED },
          ...(next ? [{ label: 'Next', value: next }] : []),
          { label: 'Update channel', value: cluster?.updateChannel?.name || NOT_REPORTED },
          { label: 'Auto-upgrade', value: setting(cluster?.autoUpgrade) },
          { label: 'Layout', value: layout == null ? NOT_REPORTED : `v${layout}` },
        ],
      },
      {
        id: 'location',
        title: 'Where it runs',
        icon: 'pi-map-marker',
        facts: [
          { label: 'Environment', value: playhouse?.Environment || NOT_REPORTED },
          {
            label: 'Cloud account',
            value:
              cluster?.cloudAccount?.displayName ||
              cluster?.cloudAccount?.identity ||
              playhouse?.CloudAccount ||
              NOT_REPORTED,
          },
          { label: 'Cloud provider', value: cluster?.cloudProvider || NOT_REPORTED },
          { label: 'Region', value: cluster?.region || playhouse?.Region || NOT_REPORTED },
        ],
      },
      {
        id: 'capacity',
        title: 'Capacity',
        icon: 'pi-server',
        facts: [
          { label: 'Type', value: cluster?.type || NOT_REPORTED },
          { label: 'Configured', value: describeConfiguredCapacity(cluster?.cpu, cluster?.memory) },
          { label: 'Multi-AZ', value: setting(cluster?.enableMultiAvailabilityZones) },
          { label: 'High availability', value: setting(cluster?.highlyAvailable) },
          { label: 'NAT gateway', value: setting(cluster?.enableNATGateway) },
        ],
      },
      { id: 'security', title: 'Security', icon: 'pi-shield', facts: this.security() },
    ];
  });

  readonly security = computed(() => {
    const cluster = this.cluster();
    return [
      {
        label: 'Pod Security Standards profile',
        value: cluster?.podSecurityStandardsProfile || NOT_REPORTED,
      },
      { label: 'Network encryption', value: setting(cluster?.enableNetworkEncryption) },
      { label: 'NodePort access', value: cluster?.nodePortAccess || NOT_REPORTED },
      { label: 'Monitoring', value: setting(cluster?.monitoring) },
      { label: 'Logging', value: setting(cluster?.logging) },
      { label: 'Delete protection', value: setting(cluster?.deleteProtection) },
    ];
  });

  constructor() {
    inject(ShortcutsService).registerPageActions(
      { refresh: () => void this.refresh() },
      this.destroyRef,
    );
    // A finished update changes what this page shows; the first run is the page opening.
    let seenCompleted = this.jobs.completed();
    effect(() => {
      const completed = this.jobs.completed();
      if (completed === seenCompleted) return;
      seenCompleted = completed;
      untracked(() => void this.refresh());
    });
    effect(() => {
      this.params();
      this.state.scopeRevision();
      const switching = this.scope.switching();
      untracked(() => {
        this.request++;
        this.playhouse.set(null);
        this.listedPlayhouses.set([]);
        this.showUpdate.set(false);
        this.cluster.set(null);
        this.nodePools.set(null);
        this.clusterVersions.set(null);
        this.playroomCount.set(undefined);
        this.statusStale.set(false);
        this.loading.set(true);
        this.refreshing.set(false);
        if (!switching) void this.refresh();
      });
    });

    effect((onCleanup) => {
      const identity = this.params().get('identity');
      const scopeRevision = this.state.scopeRevision();
      if (!identity || this.scope.switching() || this.refreshing() || !this.statusTransitioning()) {
        return;
      }

      const request = this.request;
      const ticks = new Subject<void>();
      const stopTicking = repeatWhileTheWindowIsVisible(() => ticks.next(), STATUS_POLL_MS, true);
      const poll = ticks
        .pipe(
          exhaustMap(() =>
            this.isCurrentRequest(request, identity, scopeRevision)
              ? from(wailsApi.getPlayhouseCluster(identity)).pipe(
                  catchError(() => {
                    if (this.isCurrentRequest(request, identity, scopeRevision)) {
                      this.statusStale.set(true);
                    }
                    return EMPTY;
                  }),
                )
              : EMPTY,
          ),
        )
        .subscribe((cluster) => {
          if (!this.isCurrentRequest(request, identity, scopeRevision)) return;
          this.cluster.set(cluster);
          this.statusStale.set(false);
        });
      onCleanup(() => {
        stopTicking();
        poll.unsubscribe();
      });
    });
  }

  poolFacts(pool: NodePoolDetails): { label: string; value: string }[] {
    return [
      { label: 'Node size', value: pool.nodeSize || NOT_REPORTED },
      { label: 'Autoscaling', value: setting(pool.autoScaling) },
      { label: 'Nodes', value: nodePoolSize(pool) },
      { label: 'Zone', value: pool.availabilityZone || NOT_REPORTED },
      {
        label: 'Upgrade strategy',
        value: upgradeStrategies[pool.upgradeStrategy] ?? pool.upgradeStrategy,
      },
      {
        label: 'Security updates on join',
        value: securityUpdates[pool.securityUpdatesOnJoin] ?? pool.securityUpdatesOnJoin,
      },
      { label: 'Volume size', value: amount(pool.volumeSize, ' GB') },
    ];
  }

  async refresh(): Promise<void> {
    if (this.refreshing() || this.scope.switching()) return;
    const request = ++this.request;
    const identity = this.params().get('identity');
    const scopeRevision = this.state.scopeRevision();
    const isCurrent = () => this.isCurrentRequest(request, identity, scopeRevision);

    this.refreshing.set(true);
    this.failure.set('');
    this.clusterFailure.set('');
    this.nodePoolsFailure.set('');
    try {
      await this.pageLoading.runAndShowIndicatorIf(this.loading(), async () => {
        const playhouses = await wailsApi.listPlayhouses();
        if (!isCurrent()) return;
        this.listedPlayhouses.set(playhouses);

        const playhouse = playhouses.find((entry) => entry.Identity === identity) ?? null;
        if (!playhouse) {
          this.playhouse.set(null);
          this.cluster.set(null);
          this.nodePools.set(null);
          this.clusterVersions.set(null);
          return;
        }

        const [cluster, pools, versions] = await Promise.allSettled([
          wailsApi.getPlayhouseCluster(playhouse.Identity),
          wailsApi.listPlayhouseNodePools(playhouse.Identity),
          wailsApi.listClusterVersions(),
        ]);
        if (!isCurrent()) return;

        this.playhouse.set(playhouse);
        void this.readPlayroomCount(playhouse.Slug, isCurrent);
        // A failed re-read keeps the last known cluster, so the status does not fall back to unknown.
        const lastKnown = this.cluster();
        this.cluster.set(cluster.status === 'fulfilled' ? cluster.value : lastKnown);
        this.statusStale.set(cluster.status === 'rejected' && lastKnown !== null);
        this.nodePools.set(pools.status === 'fulfilled' ? pools.value : null);
        // Older acloud cannot list versions; the badge then says nothing instead of failing the page.
        this.clusterVersions.set(
          versions.status === 'fulfilled' ? versions.value.map((entry) => entry.version) : null,
        );
        if (cluster.status === 'rejected') this.clusterFailure.set(describeError(cluster.reason));
        if (pools.status === 'rejected') this.nodePoolsFailure.set(describeError(pools.reason));
      });
    } catch (error) {
      if (isCurrent()) this.failure.set(describeError(error));
    } finally {
      if (isCurrent()) {
        this.loading.set(false);
        this.refreshing.set(false);
      }
    }
  }

  /** Not waited for: counting rooms asks the cluster, and a failed count is simply left out. */
  private async readPlayroomCount(slug: string, isCurrent: () => boolean): Promise<void> {
    let count: number | undefined;
    try {
      count = (await wailsApi.listPlayrooms({ Playhouse: slug }))?.length;
    } catch {
      count = undefined;
    }
    if (isCurrent()) this.playroomCount.set(count);
  }

  /** The same as "Use playhouse" in the table: choose it and open its playrooms. */
  usePlayhouse(): void {
    const playhouse = this.playhouse();
    if (!playhouse) return;
    void this.terminalPlayhouse.choose(playhouseReference(playhouse, this.listedPlayhouses()));
    void this.router.navigate(['/rooms']);
  }

  /** Edit and Bring up to date both open the update drawer, as the table does. */
  openUpdate(): void {
    this.updateTarget.set(this.playhouse());
    this.showUpdate.set(true);
  }

  onUpdate(event: { input: Partial<PlayhouseUpdateInput>; slug: string }): void {
    this.jobs.update(event.slug, event.input);
  }

  private isCurrentRequest(
    request: number,
    identity: string | null,
    scopeRevision: number,
  ): boolean {
    return (
      !this.destroyRef.destroyed &&
      request === this.request &&
      identity === this.params().get('identity') &&
      scopeRevision === this.state.scopeRevision() &&
      !this.scope.switching()
    );
  }
}
