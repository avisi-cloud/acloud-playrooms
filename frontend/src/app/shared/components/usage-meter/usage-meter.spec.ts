import { TestBed } from '@angular/core/testing';
import { UsageMeterComponent } from './usage-meter';

describe('UsageMeterComponent', () => {
  function render(fraction: number, tone?: 'normal' | 'warning') {
    const fixture = TestBed.createComponent(UsageMeterComponent);
    fixture.componentRef.setInput('label', 'CPU used');
    fixture.componentRef.setInput('text', '1 / 4 cores');
    fixture.componentRef.setInput('fraction', fraction);
    if (tone) fixture.componentRef.setInput('tone', tone);
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('[role="meter"]') as HTMLElement;
  }

  it('exposes a named meter with the exact value as its text', () => {
    const meter = render(0.254);
    expect(meter.getAttribute('aria-label')).toBe('CPU used');
    expect(meter.getAttribute('aria-valuenow')).toBe('25');
    expect(meter.getAttribute('aria-valuetext')).toBe('1 / 4 cores');
    expect(meter.querySelector<HTMLElement>('.usage-meter-fill')?.style.width).toBe('25%');
  });

  it('keeps the value between 0 and 100', () => {
    expect(render(3).getAttribute('aria-valuenow')).toBe('100');
  });

  it('uses the warning tone only when asked, and keeps role meter', () => {
    expect(render(0.9).classList.contains('warning')).toBe(false);
    const warning = render(0.9, 'warning');
    expect(warning.classList.contains('warning')).toBe(true);
    expect(warning.getAttribute('role')).toBe('meter');
  });
});
