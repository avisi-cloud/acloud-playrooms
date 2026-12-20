import { TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import { CredentialStoreHelpService } from './credential-store-help';
import { CommandFixService } from './command-fix';
import { ToastService } from './toast';

const credentialStoreFailure = (Kind: string, SuggestedCommand: string) =>
  Object.assign(new Error('store the access token of context "dev": no secret service'), {
    cause: { CredentialStore: { Kind, SuggestedCommand } },
  });

describe('CredentialStoreHelpService', () => {
  let help: CredentialStoreHelpService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [MessageService] });
    help = TestBed.inject(CredentialStoreHelpService);
  });

  it('opens with the kind and the command acloud suggested', async () => {
    const action = help.actionFor(
      credentialStoreFailure('cannot-read', 'acloud --context dev auth login --insecure-storage'),
    );
    expect(action?.label).toBe('Fix credential storage');
    await action?.run();
    expect(help.visible()).toBe(true);
    expect(help.kind()).toBe('cannot-read');
    expect(help.suggestedCommand()).toBe('acloud --context dev auth login --insecure-storage');
    help.close();
    expect(help.visible()).toBe(false);
  });

  it('offers nothing for any other failure', () => {
    expect(help.actionFor(new Error('session not active'))).toBeUndefined();
  });

  it('opens the general explanation when the user only suspects a problem', () => {
    help.show();
    expect(help.visible()).toBe(true);
    expect(help.kind()).toBe('cannot-store');
    expect(help.suggestedCommand()).toBe('');
  });

  it('is offered by a toast and by a command fix, whatever else the call site knows', () => {
    const failure = credentialStoreFailure('cannot-store', '');
    const notify = TestBed.inject(ToastService);
    notify.failure('Could not refresh the playrooms', failure);
    const [shown] = notify.history();
    expect(shown.detail).toBe('Your system has no credential store, or it is locked.');
    expect(shown.remedy).toBe(
      'acloud can keep your credentials in plain text in ~/.acloud.yaml instead.',
    );
    expect(shown.action?.label).toBe('Fix credential storage');

    const fix = TestBed.inject(CommandFixService).action(failure, {});
    expect(fix?.label).toBe('Fix credential storage');
  });
});
