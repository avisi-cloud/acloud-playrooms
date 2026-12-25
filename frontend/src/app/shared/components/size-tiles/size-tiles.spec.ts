import { TestBed } from '@angular/core/testing';
import type { PlayroomResources, PlayroomSize } from '../../models/playroom';
import { SizeTilesComponent } from './size-tiles';

const YOUR_DEFAULTS: PlayroomResources = {
  cpuReq: '250m',
  cpuLim: '4',
  memReq: '2Gi',
  memLim: '2Gi',
};

describe('SizeTilesComponent', () => {
  function createTiles(size: PlayroomSize, current: PlayroomResources = YOUR_DEFAULTS) {
    const fixture = TestBed.createComponent(SizeTilesComponent);
    fixture.componentRef.setInput('size', size);
    fixture.componentRef.setInput('yourDefaults', YOUR_DEFAULTS);
    fixture.componentRef.setInput('current', current);
    fixture.componentRef.setInput('labelledBy', 'size-heading');
    fixture.detectChanges();
    const chosen: PlayroomSize[] = [];
    fixture.componentInstance.sizeChange.subscribe((value) => chosen.push(value));
    const radios = (): HTMLButtonElement[] => [
      ...fixture.nativeElement.querySelectorAll('[role="radio"]'),
    ];
    return { radios, chosen };
  }

  const detailsOf = (radio: HTMLElement) =>
    [...radio.querySelectorAll('.tile-detail')].map((detail) => detail.textContent);

  it('shows every size with its values, so they compare without clicking', () => {
    const { radios } = createTiles('defaults');
    expect(radios().map((radio) => radio.querySelector('.tile-title')?.textContent)).toEqual([
      'Your default',
      'Small',
      'Medium',
      'Max',
      'Custom',
    ]);
    expect(detailsOf(radios()[0])).toEqual(['0.25–4 CPU', '2 GiB memory']);
    expect(detailsOf(radios()[1])).toEqual(['0.25–2 CPU', '2 GiB memory']);
    expect(detailsOf(radios()[2])).toEqual(['0.5–4 CPU', '4 GiB memory']);
  });

  it('says Whole machine for Max', () => {
    const { radios } = createTiles('defaults');
    expect(detailsOf(radios()[3])).toEqual(['Whole machine']);
  });

  it('checks the size it is given', () => {
    const { radios } = createTiles('medium');
    expect(radios().map((radio) => radio.getAttribute('aria-checked'))).toEqual([
      'false',
      'false',
      'true',
      'false',
      'false',
    ]);
  });

  it('invites to set your own until Custom is chosen, then shows the values in the form', () => {
    expect(detailsOf(createTiles('defaults').radios()[4])).toEqual(['Set your own']);
    const custom = { cpuReq: '1', cpuLim: '3', memReq: '1Gi', memLim: '3Gi' };
    expect(detailsOf(createTiles('custom', custom).radios()[4])).toEqual([
      '1–3 CPU',
      '1 GiB–3 GiB memory',
    ]);
  });

  it('says which size was chosen', () => {
    const { radios, chosen } = createTiles('defaults');
    radios()[1].click();
    radios()[4].click();
    expect(chosen).toEqual(['small', 'custom']);
  });
});
