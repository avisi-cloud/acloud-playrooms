import { TestBed } from '@angular/core/testing';
import type { ImageEntry } from '../../models';
import { CodingToolTilesComponent } from './coding-tool-tiles';

function entry(name: string, extra: Partial<ImageEntry> = {}): ImageEntry {
  return {
    Name: name,
    Reference: `registry.example.test/${name}:latest`,
    Description: name,
    IsDefault: false,
    RequiresPrivileged: false,
    ...extra,
  };
}

const IMAGES: ImageEntry[] = [
  entry('claude-code'),
  entry('opencode', { IsDefault: true }),
  entry('claude-code-dind', { RequiresPrivileged: true }),
  entry('codex'),
];

describe('CodingToolTilesComponent', () => {
  function createTiles(image: string, images = IMAGES) {
    const fixture = TestBed.createComponent(CodingToolTilesComponent);
    fixture.componentRef.setInput('images', images);
    fixture.componentRef.setInput('image', image);
    fixture.componentRef.setInput('labelledBy', 'tool-heading');
    fixture.componentRef.setInput('registryInputId', 'registry');
    fixture.detectChanges();
    const radios = (): HTMLButtonElement[] => [
      ...fixture.nativeElement.querySelectorAll('[role="radio"]'),
    ];
    const registry = (): HTMLInputElement | null =>
      fixture.nativeElement.querySelector('#registry');
    return { fixture, radios, registry };
  }

  it('shows three images with the default first, then Other image', () => {
    const { radios } = createTiles('opencode');
    expect(radios().map((radio) => radio.querySelector('.tile-title')?.textContent)).toEqual([
      'opencode',
      'claude-code',
      'claude-code-dind',
      'Other image…',
    ]);
  });

  it('marks the default and the image that needs privileged mode', () => {
    const { radios } = createTiles('opencode');
    expect(radios()[0].textContent).toContain('Your default');
    expect(radios()[2].textContent).toContain('Needs privileged');
    expect(radios()[1].querySelectorAll('.tile-detail')).toHaveLength(0);
  });

  it('chooses an image from the tiles and keeps the registry field closed', () => {
    const { fixture, radios, registry } = createTiles('opencode');
    radios()[1].click();
    fixture.detectChanges();
    expect(fixture.componentInstance.image()).toBe('claude-code');
    expect(radios()[1].getAttribute('aria-checked')).toBe('true');
    expect(registry()).toBeNull();
  });

  it('opens the whole catalog and the registry field under Other image without changing the image', () => {
    const { fixture, radios, registry } = createTiles('opencode');
    radios()[3].click();
    fixture.detectChanges();
    expect(fixture.componentInstance.image()).toBe('opencode');
    expect(radios()[3].getAttribute('aria-controls')).toBe('coding-tool-other-panel');
    expect(fixture.nativeElement.querySelectorAll('[role="option"]')).toHaveLength(4);
    expect(registry()).not.toBeNull();
  });

  it('works with a registry path outside the catalog', () => {
    const { fixture, radios, registry } = createTiles('opencode');
    radios()[3].click();
    fixture.detectChanges();
    registry()!.value = 'ghcr.io/example/tool:1';
    registry()!.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(fixture.componentInstance.image()).toBe('ghcr.io/example/tool:1');
    expect(radios()[3].getAttribute('aria-checked')).toBe('true');
    expect(radios()[3].textContent).toContain('ghcr.io/example/tool:1');
    expect(radios()[0].getAttribute('aria-checked')).toBe('false');
  });

  it('shows the field already when the image is not one of the tiles', () => {
    const { radios, registry } = createTiles('codex');
    expect(radios()[3].getAttribute('aria-checked')).toBe('true');
    expect(radios()[3].textContent).toContain('codex');
    expect(registry()?.value).toBe('codex');
  });

  it('still works when the catalog is empty', () => {
    const { fixture, radios, registry } = createTiles('my-image', []);
    expect(radios()).toHaveLength(1);
    expect(radios()[0].getAttribute('aria-checked')).toBe('true');
    expect(registry()?.value).toBe('my-image');
    expect(fixture.nativeElement.querySelector('[role="listbox"]')).toBeNull();
  });

  it('picks an image from the full catalog', () => {
    const { fixture, radios } = createTiles('codex');
    const options = fixture.nativeElement.querySelectorAll('[role="option"]');
    [...options]
      .find((option) => option.querySelector('.other-option-name')?.textContent === 'opencode')
      .click();
    fixture.detectChanges();
    expect(fixture.componentInstance.image()).toBe('opencode');
    expect(radios()[0].getAttribute('aria-checked')).toBe('true');
  });
});

describe('CodingToolTilesComponent when editing', () => {
  function createEditTiles(inUse: string) {
    const fixture = TestBed.createComponent(CodingToolTilesComponent);
    fixture.componentRef.setInput('images', IMAGES);
    fixture.componentRef.setInput('image', inUse);
    fixture.componentRef.setInput('inUseImage', inUse);
    fixture.componentRef.setInput('markDefault', false);
    fixture.componentRef.setInput('labelledBy', 'tool-heading');
    fixture.detectChanges();
    const radios = (): HTMLButtonElement[] => [
      ...fixture.nativeElement.querySelectorAll('[role="radio"]'),
    ];
    return { radios };
  }

  it('marks the tool in use instead of the default', () => {
    const { radios } = createEditTiles('claude-code');
    expect(radios()[0].querySelector('.tile-title')?.textContent).toBe('claude-code');
    expect(radios()[0].textContent).toContain('In use now');
    expect(
      radios()
        .map((radio) => radio.textContent)
        .join(' '),
    ).not.toContain('Your default');
  });

  it('keeps the tool in use as a tile even when it is the fourth image of the catalog', () => {
    const { radios } = createEditTiles('codex');
    expect(radios()[0].querySelector('.tile-title')?.textContent).toBe('codex');
    expect(radios()[0].getAttribute('aria-checked')).toBe('true');
  });
});
