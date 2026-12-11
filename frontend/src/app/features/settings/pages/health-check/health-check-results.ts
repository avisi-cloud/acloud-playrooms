import type { HealthCheck } from '../../../../core/services/wails-api';

/** Plain text for a support question: one line per check, with its fix and command. */
export function describeHealthChecks(checks: HealthCheck[], appVersion: string): string {
  const lines = [`Acloud Playrooms health check (app ${appVersion || 'Not reported'})`];
  for (const check of checks) {
    lines.push(`[${check.Status}] ${check.Name}: ${check.Explanation}`);
    if (check.Fix) lines.push(`  Fix: ${check.Fix}`);
    if (check.Command) lines.push(`  Command: ${check.Command}`);
  }
  return lines.join('\n');
}
