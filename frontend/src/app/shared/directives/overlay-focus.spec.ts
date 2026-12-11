import { Component, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Dialog } from 'primeng/dialog';
import { OverlayFocusDirective } from './overlay-focus';

@Component({
  imports: [Dialog, OverlayFocusDirective],
  template: `<p-dialog appOverlayFocus="Example" [appOverlayVisible]="false" [visible]="false" />`,
})
class HostComponent {
  readonly dialog = viewChild.required(Dialog);
}

describe('OverlayFocusDirective', () => {
  it('owns the initial focus so PrimeNG does not move it again after the transition', async () => {
    const fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
    expect(fixture.componentInstance.dialog().focusOnShow).toBe(false);
  });
});
