import { TestBed } from '@angular/core/testing';
import type { ImageEntry } from '../../models';
import { CodingToolChipComponent } from './coding-tool-chip';

const IMAGES: ImageEntry[] = [
  {
    Name: 'opencode',
    Reference: 'registry.example.test/opencode:latest',
    Description: 'OpenCode workspace',
    IsDefault: true,
    RequiresPrivileged: false,
  },
  {
    Name: 'claude-code-dind',
    Reference: 'registry.example.test/claude-code-dind:latest',
    Description: 'Workspace with Docker',
    IsDefault: false,
    RequiresPrivileged: true,
  },
];

describe('CodingToolChipComponent', () => {
  function createChip(image: string) {
    const fixture = TestBed.createComponent(CodingToolChipComponent);
    fixture.componentRef.setInput('images', IMAGES);
    fixture.componentRef.setInput('image', image);
    fixture.detectChanges();
    return fixture;
  }

  function chipButton(fixture: ReturnType<typeof createChip>): HTMLButtonElement {
    return fixture.nativeElement.querySelector('.tool-chip');
  }

  it('names the chosen tool on the chip', () => {
    const chip = chipButton(createChip('opencode'));
    expect(chip.getAttribute('aria-label')).toBe('Coding tool: opencode');
    expect(chip.textContent).toContain('opencode');
  });

  it('says when no tool is chosen instead of guessing one', () => {
    expect(chipButton(createChip('')).getAttribute('aria-label')).toBe('Coding tool: none chosen');
  });

  it('lists the catalog with the default and the privileged mode it needs', () => {
    const fixture = createChip('opencode');
    chipButton(fixture).click();
    fixture.detectChanges();
    const options = [...fixture.nativeElement.querySelectorAll('[role="option"]')];
    expect(options.map((option) => option.querySelector('.tool-option-name')?.textContent)).toEqual(
      ['opencode', 'claude-code-dind'],
    );
    expect(options[0].textContent).toContain('default');
    expect(options[0].getAttribute('aria-selected')).toBe('true');
    expect(options[1].textContent).toContain('Needs privileged');
  });

  it('closes the choices on Escape and on a click elsewhere', () => {
    const fixture = createChip('opencode');
    chipButton(fixture).click();
    fixture.detectChanges();
    chipButton(fixture).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );
    fixture.detectChanges();
    expect(fixture.componentInstance.open()).toBe(false);
    chipButton(fixture).click();
    document.body.click();
    expect(fixture.componentInstance.open()).toBe(false);
  });

  it('chooses a catalog entry and a typed registry path', () => {
    const fixture = createChip('opencode');
    chipButton(fixture).click();
    fixture.detectChanges();
    (fixture.nativeElement.querySelectorAll('[role="option"]')[1] as HTMLButtonElement).click();
    expect(fixture.componentInstance.image()).toBe('claude-code-dind');
    expect(fixture.componentInstance.open()).toBe(false);
    fixture.componentInstance.typeOtherImage('registry.example.test/other:1');
    expect(fixture.componentInstance.image()).toBe('registry.example.test/other:1');
  });
});
