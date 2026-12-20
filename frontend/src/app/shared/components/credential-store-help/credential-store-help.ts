import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { ButtonModule } from 'primeng/button';
import { CommandPreviewComponent } from '../command-preview/command-preview';
import { describeCredentialStoreProblem, type CredentialStoreProblemKind } from '../../utils';

/** Says what is wrong with the credential store and offers the plain-text login. */
@Component({
  selector: 'app-credential-store-help',
  imports: [ButtonModule, CommandPreviewComponent],
  templateUrl: './credential-store-help.html',
  styleUrl: './credential-store-help.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CredentialStoreHelpComponent {
  @Input() kind: CredentialStoreProblemKind = 'cannot-store';
  /** acloud's own command, shown as it printed it. */
  @Input() suggestedCommand = '';
  @Input() busy = false;
  @Output() plainTextLogin = new EventEmitter<void>();

  explanation() {
    return describeCredentialStoreProblem({ Kind: this.kind, SuggestedCommand: '' });
  }
}
