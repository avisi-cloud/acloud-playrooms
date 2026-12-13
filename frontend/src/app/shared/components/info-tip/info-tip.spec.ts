import { TestBed } from '@angular/core/testing';
import { InfoTipComponent } from './info-tip';

describe('InfoTipComponent', () => {
  it('names the button after its label and describes it with the explanation', () => {
    const fixture = TestBed.createComponent(InfoTipComponent);
    fixture.componentRef.setInput('label', 'Storage');
    fixture.componentRef.setInput('text', 'Disk space for your home folder.');
    fixture.detectChanges();
    const button: HTMLButtonElement = fixture.nativeElement.querySelector('button');

    expect(button.getAttribute('aria-label')).toBe('About Storage');
    const description = fixture.nativeElement.querySelector(
      `#${button.getAttribute('aria-describedby')}`,
    );
    expect(description.textContent).toBe('Disk space for your home folder.');
  });
});
