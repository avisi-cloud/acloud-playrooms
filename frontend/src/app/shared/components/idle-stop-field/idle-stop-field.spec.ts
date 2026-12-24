import { TestBed } from '@angular/core/testing';
import { IdleStopFieldComponent } from './idle-stop-field';

describe('IdleStopFieldComponent', () => {
  function render(placeholder?: string) {
    const fixture = TestBed.createComponent(IdleStopFieldComponent);
    fixture.componentRef.setInput('inputId', 'idle');
    if (placeholder !== undefined) fixture.componentRef.setInput('placeholder', placeholder);
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).textContent ?? '';
  }

  it("says acloud's default applies while nothing is chosen", () => {
    expect(render()).toContain('Default (1 hour)');
  });

  it('takes another placeholder where an empty choice means something else', () => {
    expect(render('Keep current')).toContain('Keep current');
  });
});
