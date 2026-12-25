import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { dummyPlayhouses } from '../../../core/dummy/fixtures';
import type { PlayhouseEntry } from '../../models/playhouse';
import { IdleStopFieldComponent } from './idle-stop-field';

function render(inputs: { timeout?: string; placeholder?: string; playhouse?: PlayhouseEntry }) {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(IdleStopFieldComponent);
  fixture.componentRef.setInput('inputId', 'idle');
  if (inputs.timeout !== undefined) fixture.componentRef.setInput('timeout', inputs.timeout);
  if (inputs.placeholder !== undefined)
    fixture.componentRef.setInput('placeholder', inputs.placeholder);
  if (inputs.playhouse !== undefined) fixture.componentRef.setInput('playhouse', inputs.playhouse);
  fixture.detectChanges();
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

describe('IdleStopFieldComponent', () => {
  it("says acloud's default applies while nothing is chosen", () => {
    expect(render({})).toContain('Default (1 hour)');
  });

  it('takes another placeholder where an empty choice means something else', () => {
    expect(render({ placeholder: 'Keep current' })).toContain('Keep current');
  });
});

describe('IdleStopFieldComponent layout hint', () => {
  const layoutFive = dummyPlayhouses['development/product'].find(
    (entry) => entry.Slug === 'playhouse-product-preview',
  )!;

  it('explains the playhouse update under the field for a layout 5 playhouse', () => {
    expect(render({ timeout: '1h', playhouse: layoutFive })).toContain(
      'Idle stop works after the playhouse is updated',
    );
  });

  it('shows no hint without a playhouse, so the defaults screen stays quiet', () => {
    expect(render({ timeout: '1h' })).not.toContain('Idle stop works after');
  });
});
