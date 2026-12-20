import { vi } from 'vitest';
import { allFeaturesAvailable, featuresNeedingAcloud042 } from '../dummy/fixtures';
import { TestBed } from '@angular/core/testing';
import { AcloudSessionService } from './acloud-session';
import { AcloudCompatibility, wailsApi } from './wails-api';
import { PlayroomStateService } from './playroom-state';

describe('AcloudSessionService', () => {
  let session: AcloudSessionService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    session = TestBed.inject(AcloudSessionService);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  // The account button and setup both read this to avoid starting a second login.
  it('stays busy for the whole login, not only while the terminal opens', async () => {
    let finishLogin!: () => void;
    vi.spyOn(wailsApi, 'loginWithTerminal').mockReturnValue(
      new Promise<void>((resolve) => (finishLogin = resolve)),
    );
    vi.spyOn(wailsApi, 'isLoggedIn').mockResolvedValue(true);
    vi.spyOn(wailsApi, 'getCurrentUserEmail').mockResolvedValue('sem@avisi.nl');
    const terminalOpened = vi.fn();

    const login = session.signInThroughTerminal(terminalOpened);
    expect(terminalOpened).toHaveBeenCalledTimes(1);
    expect(session.signingInOrOut()).toBe(true);

    finishLogin();

    expect(await login).toBe(true);
    expect(session.signingInOrOut()).toBe(false);
  });

  it('stays signed in with no user when acloud has moved the token and the email is unknown', async () => {
    vi.spyOn(wailsApi, 'isLoggedIn').mockResolvedValue(true);
    vi.spyOn(wailsApi, 'getCurrentUserName').mockResolvedValue('demo-user');
    vi.spyOn(wailsApi, 'getCurrentUserEmail').mockRejectedValue(new Error('email unknown'));
    const state = TestBed.inject(PlayroomStateService);
    state.setUser('old@example.test');

    await session.refreshSignedInUser();

    expect(state.loggedIn()).toBe(true);
    expect(state.user()).toBe('');
    expect(session.userName()).toBe('demo-user');
  });

  it('logs in without the plain-text option unless asked for it', async () => {
    const login = vi.spyOn(wailsApi, 'loginWithTerminal').mockResolvedValue();
    vi.spyOn(wailsApi, 'isLoggedIn').mockResolvedValue(true);
    vi.spyOn(wailsApi, 'getCurrentUserEmail').mockResolvedValue('demo@example.test');
    await session.signInThroughTerminal(vi.fn());
    await session.signInThroughTerminal(vi.fn(), { InsecureStorage: true });
    expect(login.mock.calls.map(([, options]) => options)).toEqual([{}, { InsecureStorage: true }]);
  });

  it('keeps looking for the credentials when the terminal returns before the login lands', async () => {
    vi.useFakeTimers();
    vi.spyOn(wailsApi, 'loginWithTerminal').mockResolvedValue();
    const signedIn = vi
      .spyOn(wailsApi, 'isLoggedIn')
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(false)
      .mockResolvedValue(true);
    vi.spyOn(wailsApi, 'getCurrentUserEmail').mockResolvedValue('demo@example.test');

    const login = session.signInThroughTerminal(vi.fn());
    await vi.advanceTimersByTimeAsync(4_000);

    expect(await login).toBe(true);
    expect(signedIn).toHaveBeenCalledTimes(3);
  });

  it('gives up when no credentials appear in time', async () => {
    vi.useFakeTimers();
    vi.spyOn(wailsApi, 'loginWithTerminal').mockResolvedValue();
    vi.spyOn(wailsApi, 'isLoggedIn').mockResolvedValue(false);

    const login = session.signInThroughTerminal(vi.fn());
    await vi.advanceTimersByTimeAsync(121_000);

    expect(await login).toBe(false);
    expect(session.signingInOrOut()).toBe(false);
  });

  it('is no longer busy when the terminal could not open', async () => {
    vi.spyOn(wailsApi, 'loginWithTerminal').mockRejectedValue(new Error('no terminal'));
    const terminalOpened = vi.fn();

    await expect(session.signInThroughTerminal(terminalOpened)).rejects.toThrow('no terminal');

    expect(terminalOpened).toHaveBeenCalledOnce();
    expect(session.signingInOrOut()).toBe(false);
  });

  describe('compatibility notice', () => {
    function loadWith(compatibility: Partial<AcloudCompatibility>): Promise<void> {
      vi.spyOn(wailsApi, 'getAcloudBinaryStatus').mockResolvedValue({
        Found: true,
      } as Awaited<ReturnType<typeof wailsApi.getAcloudBinaryStatus>>);
      vi.spyOn(wailsApi, 'getAcloudVersion').mockResolvedValue('0.39.0');
      vi.spyOn(wailsApi, 'getToolStatuses').mockResolvedValue([]);
      vi.spyOn(wailsApi, 'getAcloudCompatibility').mockResolvedValue({
        RunningVersion: '0.39.0',
        VerifiedVersion: '0.39.0',
        MinimumVersion: '0.39.0',
        RunningVersionIsNewerThanVerified: false,
        RunningVersionIsOlderThanMinimum: false,
        ConfigHasCredentialStoreItemsForNewerAcloud: false,
        Features: allFeaturesAvailable,
        Explanation: '',
        ...compatibility,
      });
      return session.loadInstallationFacts();
    }

    // Too old means commands fail, so it must reach the sidebar.
    it('shows an acloud older than the minimum', async () => {
      await loadWith({ RunningVersionIsOlderThanMinimum: true, Explanation: 'needs 0.39.0' });
      expect(session.compatibility()?.RunningVersionIsOlderThanMinimum).toBe(true);
    });

    it('shows an acloud newer than verified', async () => {
      await loadWith({ RunningVersion: '0.40.0', RunningVersionIsNewerThanVerified: true });
      expect(session.compatibility()?.RunningVersionIsNewerThanVerified).toBe(true);
    });

    it('stays quiet for the verified 0.39 release', async () => {
      await loadWith({});
      expect(session.compatibility()).toBeNull();
    });

    it('shows the credential store warning for an older acloud', async () => {
      await loadWith({
        ConfigHasCredentialStoreItemsForNewerAcloud: true,
        Explanation: 'Your acloud config keeps credentials in the system credential store',
      });
      expect(session.compatibility()?.ConfigHasCredentialStoreItemsForNewerAcloud).toBe(true);
    });

    it('keeps the feature table when there is nothing to warn about', async () => {
      await loadWith({ Features: featuresNeedingAcloud042 });
      expect(session.compatibility()).toBeNull();
      expect(session.featureSupport('HTTPProxy')).toEqual(featuresNeedingAcloud042.HTTPProxy);
      expect(session.featureSupport('CredentialStore')?.Available).toBe(false);
    });

    // Unknown is not "cannot": a screen must not claim a missing feature before the read lands.
    it('knows nothing about features before they are read, or when the read fails', async () => {
      expect(session.featureSupport('HTTPProxy')).toBeNull();
      vi.spyOn(wailsApi, 'getAcloudBinaryStatus').mockResolvedValue({
        Found: true,
      } as Awaited<ReturnType<typeof wailsApi.getAcloudBinaryStatus>>);
      vi.spyOn(wailsApi, 'getAcloudVersion').mockResolvedValue('0.41.0');
      vi.spyOn(wailsApi, 'getToolStatuses').mockResolvedValue([]);
      vi.spyOn(wailsApi, 'getAcloudCompatibility').mockRejectedValue(new Error('no acloud'));
      await session.loadInstallationFacts();
      expect(session.featureSupport('HTTPProxy')).toBeNull();
    });

    // Picking another acloud in Settings can change the version under the notice.
    it('reads the version again when the binary changes', async () => {
      await loadWith({});
      vi.spyOn(wailsApi, 'getAcloudCompatibility').mockResolvedValue({
        RunningVersion: '0.37.0',
        VerifiedVersion: '0.39.0',
        MinimumVersion: '0.39.0',
        RunningVersionIsNewerThanVerified: false,
        RunningVersionIsOlderThanMinimum: true,
        ConfigHasCredentialStoreItemsForNewerAcloud: false,
        Features: featuresNeedingAcloud042,
        Explanation: 'needs 0.39.0',
      });

      await session.setBinaryStatus({ Found: true } as Awaited<
        ReturnType<typeof wailsApi.getAcloudBinaryStatus>
      >);

      expect(session.compatibility()?.RunningVersionIsOlderThanMinimum).toBe(true);
    });
  });
});
