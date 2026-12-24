import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { dummyPlayhouses } from '../../../core/dummy/fixtures';
import type { PlayhouseEntry } from '../../models/playhouse';
import { IdleStopFieldComponent } from './idle-stop-field';

describe('IdleStopFieldComponent layout hint', () => {
  const layoutFive = dummyPlayhouses['development/product'].find(
    (entry) => entry.Slug === 'playhouse-product-preview',
  )!;

  function render(playhouse?: PlayhouseEntry): HTMLElement {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(IdleStopFieldComponent);
    fixture.componentRef.setInput('inputId', 'idle');
    fixture.componentRef.setInput('timeout', '1h');
    fixture.componentRef.setInput('playhouse', playhouse);
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  it('explains the playhouse update under the field for a layout 5 playhouse', () => {
    expect(render(layoutFive).textContent).toContain(
      'Idle stop works after the playhouse is updated',
    );
  });

  it('shows no hint without a playhouse, so the defaults screen stays quiet', () => {
    expect(render().textContent).not.toContain('Idle stop works after');
  });
});
