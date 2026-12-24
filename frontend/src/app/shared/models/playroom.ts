import { CAPABILITIES, CONNECTION_PATHS, EXPOSURES } from '../data/images';
import { STATUS } from '../data/status';

export type StatusKey = keyof typeof STATUS;
/** An `--exposure` value; blank leaves the flag off. */
export type Exposure = (typeof EXPOSURES)[number]['id'];
/** A `--via` connection path; blank leaves it to the room's exposure. */
export type ConnectionPath = (typeof CONNECTION_PATHS)[number]['id'];
/** A `--capabilities` profile; blank leaves the flag off. */
export type Capabilities = (typeof CAPABILITIES)[number]['id'] | '';
export type PlayroomSort = 'name' | 'age' | 'status';
export type ConnectTab = 'connect' | 'open';

/**
 * Mirrors the Go ImageEntry. Name is the alias sent as `--image`; Reference is
 * the full registry path it expands to.
 */
export interface ImageEntry {
  Name: string;
  Reference: string;
  Description: string;
  IsDefault: boolean;
  RequiresPrivileged: boolean;
}

/** What idle stop does for a room; `unknown` also covers a state this app does not know. */
export type IdleStopState = 'on' | 'off' | 'no-reporter' | 'unknown';

/** Idle stop of one room. A time acloud did not report stays null. */
export interface IdleStop {
  state: IdleStopState;
  /** A duration such as "1h"; empty when there is none to show. */
  timeout: string;
  /** ISO time the room was last in use, and what that was: "ssh", an agent name, or "started". */
  lastActivity: string | null;
  lastReason: string;
  /** ISO time until which the room is kept running on purpose. */
  holdUntil: string | null;
  /** ISO time the room stops, with the hold already taken into account. */
  stopsAt: string | null;
  /** ISO time the room was stopped for being idle. */
  stoppedAt: string | null;
}

export interface Playroom {
  name: string;
  owner: string;
  status: StatusKey;
  rawStatus: string;
  /** Whole minutes since creation; null when the creation date is not reported. */
  ageMin: number | null;
  createdAt?: string | null;
  disk: string;
  diskType: 'persistent' | 'ephemeral' | '';
  host: string;
  image: string;
  cpuReq: string;
  cpuLim: string;
  cpuUsed?: string;
  memReq: string;
  memLim: string;
  memUsed?: string;
  diskUsed?: string;
  ports: string;
  portForwards?: PortForwardDto[];
  system: string;
  capabilityProfile: string;
  capabilityAdditions: string[];
  /** Rendered by an older acloud; `playroom update` rolls out the new template. */
  outdated: boolean;
  /** Null when acloud is older than 0.42.0-beta.3 and does not report it: not "off". */
  idleStop: IdleStop | null;
  playhouse: string;
  ephemeral: boolean;
  env: string[];
  git: string[];
  copy: string[];
}

/** Where the name in the create form came from: typed names are never replaced; the other two follow the repositories. */
export type PlayroomNameSource = 'typed' | 'first-repository' | 'random';

export type HttpProxyCAMode = 'none' | 'generate' | 'certificate';
export type HttpProxyCAAction = HttpProxyCAMode | 'keep' | 'remove';
export type HttpProxyImageAction = 'keep' | 'set' | 'remove';
export type HttpProxyReplacementAction = 'keep' | 'replace' | 'clear';

export interface CreateForm {
  name: string;
  playhouse: string;
  image: string;
  storage: string;
  cpuReq: string;
  cpuLim: string;
  memReq: string;
  memLim: string;
  sshKey: string;
  env: string[];
  git: string[];
  copy: string[];
  ports: string[];
  proxyGroup: string;
  exposure: Exposure;
  /** `--nodeport-ssh`: SSH on a NodePort too; not for a nodeport room. */
  nodePortSSH: boolean;
  capabilities: Capabilities;
  /** `--cap-add`: Linux capabilities on top of the profile. */
  capAdd: string[];
  ephemeral: boolean;
  idleTimeout?: string;
  readOnly: boolean;
  /** `--privileged`: all Linux capabilities and host device access. */
  privileged: boolean;
  /** `--workspace-namespace`: a namespace of its own, with a kubeconfig. */
  workspaceNamespace: boolean;
  /**
   * Not a flag — the acknowledgement the GUI requires before it will send
   * `--privileged`. It never reaches the command line.
   */
  acknowledgePrivileged: boolean;
  noWait: boolean;
  waitTimeout: string;
  forceInstall: boolean;
  httpProxyEnabled?: boolean;
  httpProxyCAMode?: HttpProxyCAMode;
  /** `--http-proxy-image`: the room reaches the internet only through this proxy. */
  httpProxyImage: string;
  /** `--http-proxy-env`: KEY=VAL or a bare KEY read from the host; a template keeps keys only. */
  httpProxyEnv: string[];
  /** `--http-proxy-file`: LOCAL:PATH, mounted read-only in the proxy. */
  httpProxyFiles: string[];
  /** `--http-proxy-ca`: certificate of a proxy that inspects HTTPS. */
  httpProxyCAFile: string;
  /** `--http-proxy-generate-ca`: directory in the proxy that gets a generated CA. */
  httpProxyGenerateCADir: string;
}

/** The CPU and memory a playroom asks for; a size sets all four at once. */
export type PlayroomResources = Pick<CreateForm, 'cpuReq' | 'cpuLim' | 'memReq' | 'memLim'>;
export type PlayroomSizePreset = 'small' | 'medium' | 'max';
/** Your defaults, a preset, or custom when the four values match neither. */
export type PlayroomSize = 'defaults' | PlayroomSizePreset | 'custom';

export interface UpdateForm {
  name: string;
  playhouse: string;
  image: string;
  cpuReq: string;
  cpuLim: string;
  memReq: string;
  memLim: string;
  /** Grows the volume; blank keeps the current size. */
  storage: string;
  /** Undefined leaves idle stop as it is. */
  idleTimeout?: string;
  /** Blank keeps the current profile. */
  capabilities: Capabilities;
  changeReadOnly: boolean;
  readOnly: boolean;
  changePorts: boolean;
  clearPorts: boolean;
  ports: string[];
  changeCapAdd: boolean;
  clearCapAdd: boolean;
  capAdd: string[];
  changeWorkspaceNamespace: boolean;
  workspaceNamespace: boolean;
  /** Not a flag: the acknowledgement needed before `--workspace-namespace=false`. */
  acknowledgeWorkspaceNamespaceRemoval: boolean;
  /** Moves a nodeport or portforward room onto the tailnet; see the drawer. */
  moveToTailscale: boolean;
  /** `playroom list` does not report it, so only a change is sent. */
  changeNodePortSSH: boolean;
  nodePortSSH: boolean;
  noWait: boolean;
  waitTimeout: string;
  httpProxyImageAction: HttpProxyImageAction;
  httpProxyImage: string;
  httpProxyEnvAction: HttpProxyReplacementAction;
  httpProxyEnv: string[];
  httpProxyFilesAction: HttpProxyReplacementAction;
  httpProxyFiles: string[];
  httpProxyCAMode: HttpProxyCAAction;
  httpProxyCAFile: string;
  httpProxyGenerateCADir: string;
}

export interface ListingDto {
  Name?: string;
  Owner?: string;
  Status?: string;
  Image?: string;
  SSHHost?: string;
  CreatedAt?: string | Date | null;
  CPURequest?: string;
  CPULimit?: string;
  CPUUsed?: string;
  MemRequest?: string;
  MemLimit?: string;
  MemUsed?: string;
  DiskSize?: string;
  DiskUsed?: string;
  DiskType?: string;
  System?: string;
  CapabilityProfile?: string;
  CapabilityAdditions?: string[] | null;
  Outdated?: boolean;
  Ports?: PortForwardDto[] | null;
  Idle?: IdleStopDto | null;
}

/** Mirrors the Go IdleStop; every field may be missing from an older acloud. */
export interface IdleStopDto {
  State?: string;
  Timeout?: string;
  LastActivity?: string | Date | null;
  LastReason?: string;
  HoldUntil?: string | Date | null;
  StopsAt?: string | Date | null;
  StoppedAt?: string | Date | null;
}

export interface PortForwardDto {
  Port: number;
  TargetPort: number;
}
