import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AcloudFeatureName, AcloudSessionService } from '../../../core/services/acloud-session';
import { AcloudFeatureSupport } from '../../../core/services/wails-api';
import { NeedsAcloudHintComponent } from './needs-acloud-hint';

describe('NeedsAcloudHintComponent', () => {
  const support = signal<AcloudFeatureSupport | null>(null);

  function render(feature: AcloudFeatureName): HTMLElement {
    TestBed.configureTestingModule({
      providers: [{ provide: AcloudSessionService, useValue: { featureSupport: () => support() } }],
    });
    const fixture = TestBed.createComponent(NeedsAcloudHintComponent);
    fixture.componentRef.setInput('feature', feature);
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  it('says which acloud the feature needs when it is not available', () => {
    support.set({ Available: false, FirstVersion: '0.42.0', Hint: 'Needs acloud 0.42 or later' });
    expect(render('HTTPProxy').textContent?.trim()).toBe('Needs acloud 0.42 or later');
  });

  it('says nothing when the feature is available', () => {
    support.set({ Available: true, FirstVersion: '0.42.0', Hint: '' });
    expect(render('HTTPProxy').textContent?.trim()).toBe('');
  });

  it('says nothing while the features are not known yet', () => {
    support.set(null);
    expect(render('CredentialStore').textContent?.trim()).toBe('');
  });
});
