import { IDLE_TIMEOUT_DEFAULT } from '../../shared/data/playroom-options';
import { templateFromCreateForm } from '../../shared/utils/playroom-template';
import { blankCreateForm } from '../../shared/utils/forms';
import type { IdleStopDto, ListingDto } from '../../shared/models';
import type {
  AcloudFeatures,
  ClusterDetails,
  ClusterVersionEntry,
  UpdateChannelEntry,
  ContextEntry,
  NodePoolDetails,
  OrganisationEntry,
  PlayhouseEntry,
  ImageEntry,
  PlayroomDefaultEntry,
} from '../services/wails-api-live';

export const dummyLoginShellEnvironmentKeys = ['DEMO_API_KEY', 'ANTHROPIC_API_KEY'];

export const allFeaturesAvailable: AcloudFeatures = {
  HTTPProxy: { Available: true, FirstVersion: '0.42.0', Hint: '' },
  CredentialStore: { Available: true, FirstVersion: '0.42.0', Hint: '' },
  IdleStop: { Available: true, FirstVersion: '0.42.0-beta.3', Hint: '' },
};

export const featuresNeedingAcloud042: AcloudFeatures = {
  HTTPProxy: { Available: false, FirstVersion: '0.42.0', Hint: 'Needs acloud 0.42 or later' },
  CredentialStore: { Available: false, FirstVersion: '0.42.0', Hint: 'Needs acloud 0.42 or later' },
  IdleStop: {
    Available: false,
    FirstVersion: '0.42.0-beta.3',
    Hint: 'Needs acloud 0.42.0-beta.3 or later',
  },
};

export const dummyUser = 'alex@example.test';

export const dummyContexts: ContextEntry[] = [
  { Name: 'development', Organisation: 'platform' },
  { Name: 'staging', Organisation: 'sandbox' },
  { Name: 'archive', Organisation: 'sandbox' },
  { Name: 'sandbox', Organisation: 'sandbox' },
];

export const dummyCredentialStorage = {
  development: 'credential-store',
  staging: 'plain-text-by-choice',
  archive: 'plain-text',
  sandbox: 'signed-out',
} as const;

export const dummyOrganisations: Record<string, OrganisationEntry[]> = {
  development: [
    { Slug: 'platform', Name: 'Platform team' },
    { Slug: 'product', Name: 'Product engineering' },
    { Slug: 'new-team', Name: 'New team (empty)' },
  ],
  staging: [{ Slug: 'sandbox', Name: 'Integration sandbox' }],
  archive: [{ Slug: 'sandbox', Name: 'Archive sandbox' }],
  sandbox: [{ Slug: 'sandbox', Name: 'Sandbox' }],
};

/**
 * Real acloud 0.42 numbers: layout 5 is the first one that can confine a room to an HTTP proxy,
 * and layout 6 the first one with the idle reaper.
 */
export const dummyCurrentLayoutVersion = 6;
export const dummyOutdatedLayoutVersion = 4;

function playhouse(
  slug: string,
  region = 'eu-west-1',
  layoutStatus = 'current',
  environment = 'development',
): PlayhouseEntry {
  return {
    Slug: slug,
    Identity: environment === 'development' ? `demo-${slug}` : `demo-${environment}-${slug}`,
    Status: slug === 'playhouse-platform-shared' ? 'starting' : 'running',
    Region: region,
    Version: 'v1.34.1',
    Organisation: '',
    Environment: environment,
    Context: '',
    CloudAccount: 'Demo AWS account (aws)',
    LayoutVersion:
      layoutStatus === 'outdated' ? dummyOutdatedLayoutVersion : dummyCurrentLayoutVersion,
    LayoutStatus: layoutStatus,
    HTTPProxySupport: layoutStatus === 'outdated' ? 'needs-layout-update' : 'supported',
    IdleStopSupport: layoutStatus === 'outdated' ? 'needs-layout-update' : 'supported',
  };
}

// Keys include the complete scope, so switching never leaks data between contexts.
const dummyPlayhousesByScope: Record<string, PlayhouseEntry[]> = {
  'development/platform': [
    playhouse('playhouse-platform-dev'),
    playhouse('playhouse-platform-shared', 'eu-central-1', 'outdated'),
    playhouse('playhouse-platform-infrastructure-experiments-with-a-long-name'),
    playhouse('playhouse-platform-sandbox', 'eu-west-1'),
  ],
  'development/product': [
    playhouse('playhouse-product-dev'),
    {
      ...playhouse('playhouse-product-preview', 'eu-west-1', 'outdated'),
      LayoutVersion: 5,
      HTTPProxySupport: 'supported',
    },
    playhouse('playhouse-product-integration', 'eu-central-1'),
    { ...playhouse('playhouse-product-load-test', 'eu-central-1'), Status: 'stopped' },
    { ...playhouse('playhouse-product-release'), Status: 'starting' },
    playhouse('playhouse-product-staging'),
  ],
  'development/new-team': [],
  'staging/sandbox': [
    playhouse('playhouse-integration-staging', 'eu-west-1', 'current', 'staging'),
    // Same slug in another environment, so the GUI has to tell them apart.
    playhouse('playhouse-integration-staging', 'eu-central-1', 'current', 'acceptance'),
  ],
};

export const dummyPlayhouses: Record<string, PlayhouseEntry[]> = Object.fromEntries(
  Object.entries(dummyPlayhousesByScope).map(([scope, entries]) => {
    const [context, organisation] = scope.split('/');
    return [
      scope,
      entries.map((entry) => ({ ...entry, Context: context, Organisation: organisation })),
    ];
  }),
);

function room(name: string, extra: Partial<ListingDto> = {}): ListingDto {
  return {
    Name: name,
    Owner: dummyUser,
    Status: 'Ready',
    Image: 'opencode',
    SSHHost: `${name}.dummy.example.test`,
    CreatedAt: new Date(Date.now() - 3 * 60 * 60_000).toISOString(),
    CPURequest: '500m',
    CPULimit: '4',
    MemRequest: '2Gi',
    MemLimit: '4Gi',
    DiskSize: '20Gi',
    DiskType: 'persistent',
    System: 'read-only',
    CapabilityProfile: 'standard',
    CapabilityAdditions: [],
    Outdated: false,
    Ports: [
      { Port: 3000, TargetPort: 3000 },
      { Port: 8080, TargetPort: 80 },
    ],
    ...extra,
  };
}

const minutesFromNow = (minutes: number): string =>
  new Date(Date.now() + minutes * 60_000).toISOString();

/** One room's idle stop, as acloud 0.42.0-beta.3 lists it; times are relative to now. */
function idleStop(extra: IdleStopDto): IdleStopDto {
  return {
    State: 'on',
    Timeout: IDLE_TIMEOUT_DEFAULT,
    LastActivity: null,
    LastReason: '',
    HoldUntil: null,
    StopsAt: null,
    StoppedAt: null,
    ...extra,
  };
}

const platformDev = 'development/platform/playhouse-platform-dev';

const dummyRooms: Record<string, ListingDto[]> = {
  [platformDev]: [
    room('api-development', {
      SSHHost: 'api-development.example.ts.net',
      CPUUsed: '120m',
      MemUsed: '1.1Gi',
      DiskUsed: '3.2Gi',
      // Stops in 40 minutes.
      Idle: idleStop({
        LastActivity: minutesFromNow(-20),
        LastReason: 'claude',
        StopsAt: minutesFromNow(40),
      }),
    }),
    room('frontend-redesign', {
      Image: 'claude-code',
      DiskSize: '40Gi',
      CPUUsed: '3800m',
      MemUsed: '3.9Gi',
      DiskUsed: '38Gi',
      Outdated: true,
      SSHHost: 'tunnel',
      // On hold: kept running for two more hours.
      Idle: idleStop({
        Timeout: '2h',
        LastActivity: minutesFromNow(-5),
        LastReason: 'ssh',
        HoldUntil: minutesFromNow(120),
        StopsAt: minutesFromNow(120),
      }),
    }),
    room('review-payments', {
      Owner: 'sam@example.test',
      Status: 'Stopped',
      SSHHost: '',
      Ports: [],
      // Stopped for being idle.
      Idle: idleStop({ StoppedAt: minutesFromNow(-90) }),
    }),
    room('integration-tests', {
      Status: 'Pending',
      SSHHost: '',
      DiskType: 'ephemeral',
      CapabilityProfile: 'privileged',
      // An ephemeral room never stops by itself.
      Idle: idleStop({ State: 'off', Timeout: '' }),
    }),
    room('failed-image-build', {
      Status: 'ImagePullBackOff',
      Image: 'custom-image:missing',
      SSHHost: '',
      // Never started, so it reports no system files: this room shows the Show more fold.
      System: '',
      // The playhouse has no working idle reaper yet, or the room just started.
      Idle: idleStop({ State: 'unknown' }),
    }),
    room('workspace-with-a-long-name-for-layout-experiments', {
      Owner: 'jordan@example.test',
      Image: 'registry.example.test/playrooms/opencode:latest',
      SSHHost: '1.2.3.4:30022',
      CPURequest: '2',
      CPUUsed: '840m',
      MemRequest: '8Gi',
      MemLimit: '16Gi',
      MemUsed: '6400Mi',
      // An older room that never reported activity, so it does not stop.
      Idle: idleStop({ State: 'no-reporter', Timeout: '' }),
    }),
  ],
  'development/platform/playhouse-platform-shared': [
    room('shared-tooling', { Owner: 'sam@example.test' }),
  ],
  // Rooms of yours in a second playhouse, for Find mine in all playhouses.
  'development/platform/playhouse-platform-sandbox': [
    room('load-experiment', { Image: 'claude-code' }),
    room('terraform-spike', { Status: 'Stopped', SSHHost: '' }),
    room('colleague-sandbox', { Owner: 'jordan@example.test' }),
  ],
  'development/product/playhouse-product-dev': [
    room('product-api'),
    // A running room whose owner turned idle stop off.
    room('design-system', { Image: 'claude-code', Idle: idleStop({ State: 'off', Timeout: '' }) }),
    // Older acloud listing: details it did not report fold behind Show more.
    room('legacy-sandbox', {
      CreatedAt: null,
      DiskType: undefined,
      System: '',
      CapabilityProfile: '',
    }),
  ],
  'development/product/playhouse-product-preview': [
    room('preview-api'),
    room('queued-build', { Status: 'Pending', SSHHost: '' }),
  ],
  'development/product/playhouse-product-integration': [room('integration-tests')],
  'development/product/playhouse-product-release': [room('release-validation')],
  'staging/sandbox/playhouse-integration-staging': [
    room('release-validation', { Status: 'Stopped', SSHHost: '' }),
  ],
};

export function dummyRoomsForPreview(roomCount: string | null): Record<string, ListingDto[]> {
  const platformRooms = dummyRooms[platformDev];
  switch (roomCount) {
    case '1':
    case '3':
      return { ...dummyRooms, [platformDev]: platformRooms.slice(0, Number(roomCount)) };
    case '10':
      return {
        ...dummyRooms,
        [platformDev]: [
          ...platformRooms,
          // Usage without a limit: shown as text only, no meter.
          room('cli-development', {
            Status: 'NotReady',
            SSHHost: '',
            CPULimit: '',
            CPUUsed: '600m',
            MemUsed: '900Mi',
          }),
          room('release-preview', { Image: 'claude-code', Status: 'Hibernating' }),
          room('database-migration', { Status: 'Stopped', SSHHost: '' }),
          room('documentation', { DiskType: 'ephemeral' }),
        ],
      };
    default:
      return dummyRooms;
  }
}

/**
 * `?idle=warning` makes api-development stop in 9 minutes. `?idle=stopped` does the same, and
 * `idleStoppedRoom` then stops it for being idle on the first read of the list 3 seconds after the first one.
 */
export function applyIdleStopPreview(
  rooms: Record<string, ListingDto[]>,
  preview: string | null,
): void {
  if (preview !== 'warning' && preview !== 'stopped') return;
  const room = rooms[platformDev].find((entry) => entry.Name === 'api-development');
  if (!room?.Idle) return;
  room.Idle.LastActivity = minutesFromNow(-51);
  room.Idle.StopsAt = minutesFromNow(9);
}

/** What acloud lists after it stopped a room for being idle. */
export function idleStoppedRoom(room: ListingDto): void {
  room.Status = 'Stopped';
  room.SSHHost = '';
  if (room.Idle) {
    room.Idle.StopsAt = null;
    room.Idle.StoppedAt = new Date().toISOString();
  }
}

export const dummyImages: ImageEntry[] = [
  {
    Name: 'opencode',
    Reference: 'registry.example.test/playrooms/opencode:latest',
    Description: 'OpenCode workspace',
    IsDefault: true,
    RequiresPrivileged: false,
  },
  {
    Name: 'claude-code',
    Reference: 'registry.example.test/playrooms/claude-code:latest',
    Description: 'Claude Code workspace',
    IsDefault: false,
    RequiresPrivileged: false,
  },
  {
    Name: 'claude-code-dind',
    Reference: 'registry.example.test/playrooms/claude-code-dind:latest',
    Description: 'Workspace with Docker',
    IsDefault: false,
    RequiresPrivileged: true,
  },
];

export const dummyDefaults: PlayroomDefaultEntry[] = Object.entries({
  image: 'opencode',
  storage: '20Gi',
  'cpu-request': '250m',
  'cpu-limit': '4',
  'memory-request': '2Gi',
  'memory-limit': '2Gi',
  user: '',
  'ssh-key': '',
  'forward-agent': 'false',
  'wait-timeout': '10m',
  'idle-timeout': IDLE_TIMEOUT_DEFAULT,
  exposure: 'tailscale',
  via: '',
  'proxy-group': '',
  editor: '',
  capabilities: 'standard',
  ephemeral: 'false',
  'read-only': 'false',
  privileged: 'false',
  'workspace-namespace': 'false',
}).map(([key, builtin]) => ({ Key: key, Builtin: builtin, Value: builtin, Source: 'built-in' }));

export const dummyActivityOutput = Array.from(
  { length: 24 },
  (_, index) => `Simulated output line ${index + 1} of 24. No external action was taken.`,
);

export const dummyProxyRepairFixture = {
  playhouse: 'playhouse-platform-dev',
  name: 'api-development',
  image: 'registry.example.test/playrooms/proxy:1',
};

const dummyProxyFilePath = '/demo/proxy.conf';
export const dummyProxyFileSizes = {
  [dummyProxyFilePath]: 2048,
};

export const dummyTemplates = [
  templateFromCreateForm('Web development', {
    ...blankCreateForm(''),
    image: 'opencode',
    ports: ['8080:8080'],
  }),
  templateFromCreateForm('SSH repository conversion', {
    ...blankCreateForm(''),
    image: 'opencode',
    git: ['git@github.com:example/demo.git@main'],
  }),
  templateFromCreateForm('HTTP proxy example', {
    ...blankCreateForm(''),
    httpProxyImage: 'registry.example.test/playrooms/proxy:1',
    httpProxyFiles: [dummyProxyFilePath + ':/etc/proxy/proxy.conf'],
    httpProxyGenerateCADir: '/etc/proxy/ca',
  }),
];

const dummyClusterTypes: Record<string, ClusterDetails['type']> = {
  'playhouse-product-dev': 'development',
  'playhouse-product-preview': 'demo',
  'playhouse-product-integration': 'test',
  'playhouse-product-load-test': 'test',
  'playhouse-product-release': 'staging',
  'playhouse-product-staging': 'staging',
  'playhouse-integration-staging': 'staging',
};

export function dummyClusterDetails(playhouse: PlayhouseEntry): ClusterDetails {
  const details: ClusterDetails = {
    identity: playhouse.Identity,
    status: playhouse.Status,
    desiredStatus: playhouse.Status === 'stopped' ? '' : 'starting',
    provisionStatus: playhouse.Status === 'starting' ? 'INITIAL_ADDONS_PROVISIONED' : 'DONE',
    region: playhouse.Region,
    version: playhouse.Version,
    type: dummyClusterTypes[playhouse.Slug] ?? '',
    updateChannel:
      playhouse.Slug === 'playhouse-product-preview'
        ? { name: 'stable', available: true, kubernetesClusterVersion: 'v1.35.0' }
        : null,
    autoUpgrade: null,
    cloudProvider: '',
    cloudAccount: null,
    cpu: null,
    memory: null,
    enableMultiAvailabilityZones: null,
    highlyAvailable: null,
    enableNATGateway: null,
    podSecurityStandardsProfile: '',
    enableNetworkEncryption: null,
    nodePortAccess: '',
    monitoring: null,
    logging: null,
    deleteProtection: playhouse.Identity === 'demo-playhouse-platform-shared' ? false : null,
  };
  if (
    playhouse.Identity !== demoClusterIdentity &&
    playhouse.Identity !== demoUpgradeClusterIdentity
  )
    return details;
  const upgradeAvailable = playhouse.Identity === demoUpgradeClusterIdentity;
  return {
    ...details,
    type: 'development',
    updateChannel: {
      name: 'stable',
      available: upgradeAvailable,
      kubernetesClusterVersion: upgradeAvailable ? 'v1.35.0' : playhouse.Version,
    },
    autoUpgrade: true,
    cloudProvider: 'openstack',
    cloudAccount: { identity: 'demo-account', displayName: 'Platform cloud account' },
    cpu: 8,
    memory: 16384,
    enableMultiAvailabilityZones: true,
    highlyAvailable: false,
    enableNATGateway: false,
    podSecurityStandardsProfile: 'baseline',
    enableNetworkEncryption: true,
    nodePortAccess: 'allowlist',
    monitoring: true,
    logging: false,
    // The upgrade demo keeps its explicit false, so both reported states show.
    deleteProtection: !upgradeAvailable,
  };
}

const demoClusterIdentity = 'demo-playhouse-platform-dev';
const demoUpgradeClusterIdentity = 'demo-playhouse-platform-shared';

export const dummyClusterVersions: ClusterVersionEntry[] = [
  { version: 'v1.34.1' },
  { version: 'v1.35.0' },
];

export const dummyUpdateChannels: UpdateChannelEntry[] = [
  { name: 'regular', available: true, kubernetesClusterVersion: 'v1.34.1' },
  { name: 'stable', available: true, kubernetesClusterVersion: 'v1.35.0' },
  { name: 'rapid', available: false, kubernetesClusterVersion: 'v1.36.0' },
];

function playroomPool(
  clusterIdentity: string,
  settings: Pick<NodePoolDetails, 'autoScaling' | 'minSize' | 'maxSize'>,
): NodePoolDetails {
  return {
    identity: `${clusterIdentity}-pool-playrooms`,
    name: 'playrooms',
    labels: { playroom: 'true' },
    clusterIdentity,
    nodeSize: 'medium',
    ...settings,
    availabilityZone: 'eu-west-1b',
    upgradeStrategy: 'REPLACE',
    securityUpdatesOnJoin: 'INSTALL_AND_REBOOT',
    volumeSize: null,
  };
}

function systemPool(clusterIdentity: string): NodePoolDetails {
  return {
    ...playroomPool(clusterIdentity, { autoScaling: false, minSize: 1, maxSize: 1 }),
    identity: `${clusterIdentity}-pool-system`,
    name: 'system',
    labels: {},
  };
}

// Each playhouse below shows one capacity hint in the create drawer, or none.
export const dummyNodePools: Record<string, NodePoolDetails[]> = {
  // Scales from zero and has no room on a node: "needs a new node".
  'demo-playhouse-platform-infrastructure-experiments-with-a-long-name': [
    playroomPool('demo-playhouse-platform-infrastructure-experiments-with-a-long-name', {
      autoScaling: true,
      minSize: 0,
      maxSize: 4,
    }),
  ],
  // Cannot add nodes and a room is already waiting: "probably won't fit".
  'demo-playhouse-product-preview': [
    playroomPool('demo-playhouse-product-preview', { autoScaling: false, minSize: 2, maxSize: 2 }),
  ],
  // A pool with no nodes at all: "probably won't fit".
  'demo-playhouse-platform-shared': [
    playroomPool('demo-playhouse-platform-shared', {
      autoScaling: false,
      minSize: 0,
      maxSize: 0,
    }),
  ],
  // From before the privileged pool: its update adds only that one.
  'demo-playhouse-product-dev': [
    systemPool('demo-playhouse-product-dev'),
    playroomPool('demo-playhouse-product-dev', { autoScaling: true, minSize: 0, maxSize: 3 }),
  ],
  [demoClusterIdentity]: [
    {
      identity: 'demo-pool-system',
      name: 'system',
      labels: {},
      clusterIdentity: demoClusterIdentity,
      nodeSize: 'small',
      autoScaling: false,
      minSize: 1,
      maxSize: 1,
      availabilityZone: 'eu-west-1a',
      upgradeStrategy: 'INPLACE',
      securityUpdatesOnJoin: 'INSTALL',
      volumeSize: 40,
    },
    {
      identity: 'demo-pool-playrooms',
      name: 'playrooms',
      labels: { playroom: 'true' },
      clusterIdentity: demoClusterIdentity,
      nodeSize: 'medium',
      autoScaling: true,
      minSize: 0,
      maxSize: 4,
      availabilityZone: 'eu-west-1b',
      upgradeStrategy: 'REPLACE',
      securityUpdatesOnJoin: 'INSTALL_AND_REBOOT',
      volumeSize: null,
    },
    {
      ...playroomPool(demoClusterIdentity, { autoScaling: true, minSize: 0, maxSize: 2 }),
      identity: 'demo-pool-playrooms-privileged',
      name: 'playrooms-privileged',
      labels: { 'playroom-privileged': 'true' },
    },
  ],
};

// Enter this host in Create to preview the unavailable Git token remedy.
export const dummyGitTokenUnavailableHost = 'gitlab-unavailable.example';
export const dummyFavouriteGitRepositories = [
  'https://gitlab.example.com/platform/identity-api.git',
  'https://github.com/avisi-cloud/acloud-playrooms.git',
];

export const dummyRecentGitRepositories = [
  'https://gitlab.example.com/platform/console.git',
  'https://gitlab.example.com/docs/handbook.git',
  'https://github.com/sample-user/dotfiles.git',
];
