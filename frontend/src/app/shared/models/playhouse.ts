export interface PlayhouseEntry {
  Identity: string;
  Slug: string;
  Status: string;
  Region: string;
  Version: string;
  /** Empty when acloud is older than 0.42 and does not report it; show nothing then. */
  Organisation: string;
  /** Empty when acloud is older than 0.42 and does not report it. */
  Environment: string;
  /** The acloud context the list was read from; empty on acloud older than 0.42. */
  Context: string;
  /** acloud's "DisplayName (provider)" text; empty on acloud older than 0.42. */
  CloudAccount: string;
  /** Null when the playhouse carries no layout stamp or it could not be read. */
  LayoutVersion: number | null;
  /** A `LayoutStatus`; the generated binding types it as a plain string. */
  LayoutStatus: string;
  /** An `HTTPProxySupport`; the generated binding types it as a plain string. */
  HTTPProxySupport: string;
  /** An `IdleStopSupport`; the generated binding types it as a plain string. */
  IdleStopSupport: string;
}

/** How a playhouse's layout compares with the one the installed acloud ships. */
export type LayoutStatus = 'current' | 'outdated' | 'newer' | 'unknown';

/** Whether a playhouse's layout lets a playroom have an HTTP proxy; unknown stays unknown. */
export type HTTPProxySupport = 'supported' | 'needs-layout-update' | 'unknown';

/** Whether a playhouse's layout stops idle playrooms; unknown stays unknown. */
export type IdleStopSupport = 'supported' | 'needs-layout-update' | 'unknown';

export interface Playhouse {
  slug: string;
  ha: boolean;
  region: string;
}

/**
 * Mirrors the Go CloudAccountEntry. Identity is the value sent as
 * CreatePlayhouseInput.CloudAccount; the rest is for display.
 */
export interface CloudAccountEntry {
  Identity: string;
  DisplayName: string;
  Provider: string;
  RegionSlugs: string[];
}

/**
 * Mirrors the Go EnvironmentEntry. Slug is the value sent as
 * CreatePlayhouseInput.Environment; the rest is for display.
 */
export interface EnvironmentEntry {
  Slug: string;
  Name: string;
  Description: string;
}
