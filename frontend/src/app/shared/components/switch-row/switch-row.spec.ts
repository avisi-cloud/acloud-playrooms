import { TestBed } from '@angular/core/testing';
import { SwitchRowComponent } from './switch-row';

describe('SwitchRowComponent', () => {
  function createRow(tip: string) {
    const fixture = TestBed.createComponent(SwitchRowComponent);
    fixture.componentRef.setInput('inputId', 'row-switch');
    fixture.componentRef.setInput('label', 'Read-only system files');
    fixture.componentRef.setInput('tip', tip);
    fixture.detectChanges();
    return fixture;
  }

  it('shows the ⓘ only when there is something to explain', () => {
    expect(createRow('').nativeElement.querySelector('app-info-tip')).toBeNull();
    expect(
      createRow('Only your home folder changes.').nativeElement.querySelector('app-info-tip'),
    ).not.toBeNull();
  });

  it('puts the label on the switch', () => {
    const fixture = createRow('');
    expect(fixture.nativeElement.querySelector('label').getAttribute('for')).toBe('row-switch');
  });
});
