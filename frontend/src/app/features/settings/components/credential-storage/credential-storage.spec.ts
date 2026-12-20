import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { AcloudSessionService } from '../../../../core/services/acloud-session';
import { CliConsoleService } from '../../../../core/services/cli-console';
import { ScopeService } from '../../../../core/services/scope';
import { ToastService } from '../../../../core/services/toast';
import { wailsApi } from '../../../../core/services/wails-api';
import { CredentialStorageComponent } from './credential-storage';

describe('CredentialStorageComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [CredentialStorageComponent],
      providers: [
        { provide: AcloudSessionService, useValue: { signingInOrOut: signal(false) } },
        { provide: ScopeService, useValue: { contexts: signal([]), switching: signal(false) } },
        {
          provide: CliConsoleService,
          useValue: {
            run: (_title: string, action: (id: string) => Promise<string[]>) => action('move-op'),
          },
        },
        { provide: ToastService, useValue: { toast: vi.fn(), failure: vi.fn() } },
      ],
    });
  });
  afterEach(() => vi.restoreAllMocks());

  it('lists the storage kind, then refreshes and shows acloud warnings after confirmation', async () => {
    const read = vi
      .spyOn(wailsApi, 'getCredentialStorage')
      .mockResolvedValueOnce({
        StoreName: 'Secret Service',
        Contexts: [{ Context: 'staging', Storage: 'plain-text-by-choice' }],
      })
      .mockResolvedValue({
        StoreName: 'Secret Service',
        Contexts: [{ Context: 'staging', Storage: 'credential-store' }],
      });
    const warning = 'Warning: user "unused" still has credentials in plain text.';
    const move = vi.spyOn(wailsApi, 'moveCredentialsToSystemStore').mockResolvedValue([warning]);

    const fixture = TestBed.createComponent(CredentialStorageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    const component = fixture.componentInstance;
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Plain text by choice');

    await component.moveCredentials();
    expect(move).not.toHaveBeenCalled();
    component.confirming.set(true);
    await component.moveCredentials();

    fixture.detectChanges();
    expect(move).toHaveBeenCalledWith('move-op');
    expect(read).toHaveBeenCalledTimes(2);
    expect(fixture.nativeElement.textContent).toContain('Credential store');
    expect(fixture.nativeElement.textContent).toContain(warning);
  });

  it('refreshes after a partial failure because some contexts might have moved', async () => {
    const read = vi.spyOn(wailsApi, 'getCredentialStorage').mockResolvedValue({
      StoreName: 'macOS keychain',
      Contexts: [{ Context: 'development', Storage: 'credential-store' }],
    });
    const error = new Error('one context could not move');
    vi.spyOn(wailsApi, 'moveCredentialsToSystemStore').mockRejectedValue(error);
    const fixture = TestBed.createComponent(CredentialStorageComponent);
    fixture.detectChanges();
    await fixture.whenStable();

    fixture.componentInstance.confirming.set(true);
    await fixture.componentInstance.moveCredentials();

    expect(read).toHaveBeenCalledTimes(2);
    expect(TestBed.inject(ToastService).failure).toHaveBeenCalledWith(
      'Could not move all credentials',
      error,
      'move-op',
    );
  });
});
