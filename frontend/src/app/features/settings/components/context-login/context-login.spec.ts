import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';
import { vi } from 'vitest';
import { AcloudSessionService } from '../../../../core/services/acloud-session';
import { ContextLoginDialogService } from '../../../../core/services/context-login-dialog';
import { ScopeService } from '../../../../core/services/scope';
import { wailsApi } from '../../../../core/services/wails-api';
import { ContextLoginComponent } from './context-login';

describe('ContextLoginComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [ContextLoginComponent],
      providers: [MessageService, provideRouter([])],
    });
  });
  afterEach(() => vi.restoreAllMocks());

  it('creates a context with the configured browser options and reloads the scope', async () => {
    const component = TestBed.createComponent(ContextLoginComponent).componentInstance;
    const dialog = TestBed.inject(ContextLoginDialogService);
    const session = TestBed.inject(AcloudSessionService);
    const scope = TestBed.inject(ScopeService);
    const login = vi.spyOn(session, 'signInThroughTerminal').mockResolvedValue(true);
    const refreshUser = vi.spyOn(session, 'refreshSignedInUser').mockResolvedValue();
    const refreshScope = vi.spyOn(scope, 'loadContextAndOrganisation').mockResolvedValue();
    vi.spyOn(scope, 'currentContext').mockReturnValue('new-context');
    const ignoreNavigation = TestBed.inject(Router);
    vi.spyOn(ignoreNavigation, 'navigate').mockResolvedValue(true);
    const request = { kind: 'add' } as const;
    dialog.request.set(request);
    component.context.Name = ' new-context ';
    component.context.Organisation = 'example';
    component.context.HTTPProxy = 'http://proxy.example.test';

    await component.submit(request);

    expect(login).toHaveBeenCalledWith(
      expect.any(Function),
      expect.objectContaining({
        NewContext: expect.objectContaining({
          Name: 'new-context',
          Organisation: 'example',
          HTTPProxy: 'http://proxy.example.test',
        }),
      }),
    );
    expect(refreshScope).toHaveBeenCalledOnce();
    expect(refreshUser).toHaveBeenCalledOnce();
    expect(dialog.request()).toBeNull();
  });

  it('sends an existing-context token as a separate argument and clears the password on close', async () => {
    const component = TestBed.createComponent(ContextLoginComponent).componentInstance;
    const request = { kind: 'token', context: 'development' } as const;
    TestBed.inject(ContextLoginDialogService).request.set(request);
    vi.spyOn(TestBed.inject(AcloudSessionService), 'refreshSignedInUser').mockResolvedValue();
    vi.spyOn(TestBed.inject(ScopeService), 'loadContextAndOrganisation').mockResolvedValue();
    const login = vi.spyOn(wailsApi, 'loginWithToken').mockResolvedValue();
    component.token = 'test-private-token';

    await component.submit(request);

    expect(login).toHaveBeenCalledWith(
      expect.any(String),
      {
        ExistingContext: 'development',
        InsecureStorage: false,
      },
      'test-private-token',
    );
    expect(component.token).toBe('');
    expect(component.request()).toBeNull();
  });
});
