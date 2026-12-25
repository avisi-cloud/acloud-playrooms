import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { AcloudFeatureName, AcloudSessionService } from '../../../core/services/acloud-session';

/** Stands where a screen or field would be when the running acloud lacks the feature behind it. */
@Component({
  selector: 'app-needs-acloud-hint',
  templateUrl: './needs-acloud-hint.html',
  styleUrl: './needs-acloud-hint.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NeedsAcloudHintComponent {
  private readonly session = inject(AcloudSessionService);

  readonly feature = input.required<AcloudFeatureName>();

  protected readonly hint = computed(() => {
    const support = this.session.featureSupport(this.feature());
    return support && !support.Available ? support.Hint : '';
  });
}
