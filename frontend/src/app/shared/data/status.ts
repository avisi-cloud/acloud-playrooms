export const STATUS = {
  ready: {
    label: 'Ready',
    tone: 'ok',
    icon: 'pi pi-check-circle',
    desc: 'Running · host assigned',
  },
  creating: {
    label: 'Creating',
    tone: 'busy',
    icon: 'pi pi-spinner',
    desc: 'Provisioning · waiting for readiness',
  },
  starting: {
    label: 'Starting',
    tone: 'busy',
    icon: 'pi pi-spinner',
    desc: 'Scaled to 1 · waiting for readiness',
  },
  'no-host': {
    label: 'No host',
    tone: 'warn',
    icon: 'pi pi-exclamation-circle',
    desc: 'Running · SSH address not yet assigned',
  },
  stopped: {
    label: 'Stopped',
    tone: 'idle',
    icon: 'pi pi-pause-circle',
    desc: 'Scaled to 0 · storage retained',
  },
  deleting: {
    label: 'Deleting',
    tone: 'busy',
    icon: 'pi pi-spinner',
    desc: 'Teardown in progress',
  },
  failed: {
    label: 'Failed',
    tone: 'bad',
    icon: 'pi pi-exclamation-triangle',
    desc: 'Provisioning failed',
  },
  // A status this build has not seen. It still polls, but claims nothing about
  // itself — the raw backend string travels with it.
  unknown: {
    label: 'Unknown',
    tone: 'busy',
    icon: 'pi pi-question-circle',
    desc: 'Status not recognised — still watching',
  },
} as const;
