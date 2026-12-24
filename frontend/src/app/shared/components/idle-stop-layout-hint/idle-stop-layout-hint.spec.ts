import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { dummyPlayhouses } from '../../../core/dummy/fixtures';
import type { PlayhouseEntry } from '../../models/playhouse';
import { IdleStopLayoutHintComponent } from './idle-stop-layout-hint';

describe('IdleStopLayoutHintComponent', () => {
  const [current] = dummyPlayhouses['development/platform'];
  const layoutFive = dummyPlayhouses['development/product'].find(
    (entry) => entry.Slug === 'playhouse-product-preview',
  )!;

  function render(playhouse: PlayhouseEntry | undefined): HTMLElement {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(IdleStopLayoutHintComponent);
    fixture.componentRef.setInput('playhouse', playhouse);
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  it('offers the playhouse update when the layout has no idle reaper', () => {
    const root = render(layoutFive);
    expect(root.textContent).toContain('Idle stop works after the playhouse is updated');
    const link = root.querySelector('a');
    expect(link?.textContent).toContain('Update playhouse');
    expect(link?.getAttribute('href')).toBe(`/playhouse?update-playhouse=${layoutFive.Identity}`);
  });

  it('says nothing for a layout with the idle reaper', () => {
    expect(render(current).textContent?.trim()).toBe('');
  });

  it.each([
    ['not reported', { ...layoutFive, IdleStopSupport: 'unknown' }],
    ['not recognised', { ...layoutFive, IdleStopSupport: 'from-the-future' }],
    ['no playhouse is known', undefined],
  ])('says nothing when the layout is %s', (_case, playhouse) => {
    expect(render(playhouse).textContent?.trim()).toBe('');
  });
});
