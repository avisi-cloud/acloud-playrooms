import { TestBed } from '@angular/core/testing';
import { ChoiceTile, ChoiceTilesComponent } from './choice-tiles';

const TILES: ChoiceTile[] = [
  { value: 'a', title: 'Alpha', details: [{ text: 'first' }] },
  { value: 'b', title: 'Beta', details: [{ text: 'careful', tone: 'warning' }] },
  { value: 'c', title: 'Gamma', details: [] },
];

describe('ChoiceTilesComponent', () => {
  function createTiles(checked: string | null) {
    const fixture = TestBed.createComponent(ChoiceTilesComponent);
    fixture.componentRef.setInput('tiles', TILES);
    fixture.componentRef.setInput('checked', checked);
    fixture.componentRef.setInput('labelledBy', 'heading');
    fixture.detectChanges();
    const chosen: string[] = [];
    fixture.componentInstance.choose.subscribe((value) => chosen.push(value));
    const radios = (): HTMLButtonElement[] => [
      ...fixture.nativeElement.querySelectorAll('[role="radio"]'),
    ];
    return { fixture, chosen, radios };
  }

  it('is a radio group named by its heading, with one tile checked', () => {
    const { fixture, radios } = createTiles('b');
    const group = fixture.nativeElement.querySelector('[role="radiogroup"]');
    expect(group.getAttribute('aria-labelledby')).toBe('heading');
    expect(radios().map((radio) => radio.getAttribute('aria-checked'))).toEqual([
      'false',
      'true',
      'false',
    ]);
  });

  it('makes only the checked tile a tab stop', () => {
    const { radios } = createTiles('b');
    expect(radios().map((radio) => radio.tabIndex)).toEqual([-1, 0, -1]);
  });

  it('makes the first tile the tab stop when none is checked', () => {
    const { radios } = createTiles(null);
    expect(radios().map((radio) => radio.tabIndex)).toEqual([0, -1, -1]);
  });

  it('shows a warning detail in the warning style', () => {
    const { fixture } = createTiles('a');
    const warnings = fixture.nativeElement.querySelectorAll('.tile-detail--warning');
    expect(warnings).toHaveLength(1);
    expect(warnings[0].textContent).toBe('careful');
  });

  it('chooses the tile that is clicked', () => {
    const { radios, chosen } = createTiles('a');
    radios()[2].click();
    expect(chosen).toEqual(['c']);
  });

  it('moves with the arrow keys, wraps around and chooses what it lands on', () => {
    const { radios, chosen } = createTiles('a');
    radios()[0].dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', cancelable: true }),
    );
    radios()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', cancelable: true }));
    radios()[2].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true }));
    radios()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'End', cancelable: true }));
    radios()[2].dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', cancelable: true }));
    expect(chosen).toEqual(['b', 'c', 'a', 'c', 'a']);
  });

  it('leaves other keys alone', () => {
    const { radios, chosen } = createTiles('a');
    const event = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true });
    radios()[0].dispatchEvent(event);
    expect(chosen).toEqual([]);
    expect(event.defaultPrevented).toBe(false);
  });
});
