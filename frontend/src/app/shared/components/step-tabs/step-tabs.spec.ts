import { TestBed } from '@angular/core/testing';
import { StepTabsComponent } from './step-tabs';

describe('StepTabsComponent', () => {
  it('marks the active step, shows a dot on changed steps and emits the clicked index', () => {
    const fixture = TestBed.createComponent(StepTabsComponent);
    fixture.componentRef.setInput('steps', [
      { key: 'a', label: 'Inside' },
      { key: 'b', label: 'Resources', changed: true },
    ]);
    fixture.componentRef.setInput('activeIndex', 1);
    fixture.detectChanges();
    const tabs: HTMLButtonElement[] = [...fixture.nativeElement.querySelectorAll('button')];
    const selected: number[] = [];
    fixture.componentInstance.stepSelect.subscribe((index: number) => selected.push(index));

    expect(tabs[0].getAttribute('aria-current')).toBeNull();
    expect(tabs[1].getAttribute('aria-current')).toBe('step');
    expect(tabs[0].querySelector('.step-tab-dot')).toBeNull();
    expect(tabs[1].querySelector('.step-tab-dot')).not.toBeNull();
    tabs[0].click();
    expect(selected).toEqual([0]);
  });
});
