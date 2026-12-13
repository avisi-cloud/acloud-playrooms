import { TestBed } from '@angular/core/testing';
import {
  entriesWithoutBlanks,
  formValuesOfEntries,
  TokenListEditorComponent,
} from './token-list-editor';

function editor(values: string[]) {
  const fixture = TestBed.createComponent(TokenListEditorComponent);
  fixture.componentRef.setInput('values', values);
  fixture.componentRef.setInput('label', 'Forwarded ports');
  fixture.componentRef.setInput('inputId', 'ports');
  fixture.componentRef.setInput('itemLabel', 'port');
  fixture.detectChanges();
  return fixture;
}

describe('TokenListEditorComponent', () => {
  it('keeps one blank form row when nothing is left', () => {
    expect(entriesWithoutBlanks(['', ' a ', ' '])).toEqual(['a']);
    expect(formValuesOfEntries([])).toEqual(['']);
  });

  it('adds entries on Enter, split at commas, and clears the input', () => {
    const fixture = editor(['']);
    const input: HTMLInputElement = fixture.nativeElement.querySelector('input');
    input.value = '3000, 8080:80';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    fixture.detectChanges();
    expect(fixture.componentInstance.values()).toEqual(['3000', '8080:80']);
    expect(input.value).toBe('');
    expect(fixture.nativeElement.querySelectorAll('.token')).toHaveLength(2);
  });

  it('removes a chip with its named button', () => {
    const fixture = editor(['3000', '8080']);
    fixture.nativeElement.querySelector('button[aria-label="Remove port 3000"]').click();
    expect(fixture.componentInstance.values()).toEqual(['8080']);
  });

  it('marks a problem entry, says why, and applies its fix', () => {
    const fixture = editor(['80800']);
    fixture.componentRef.setInput('problemOf', (entry: string) => `${entry} is wrong`);
    fixture.componentRef.setInput('fixOf', () => ({ label: 'Use 3000', entry: '3000' }));
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('.token--invalid')).not.toBeNull();
    expect(root.querySelector('[role="alert"]')?.textContent).toContain('80800 is wrong');
    expect(root.querySelector('input')?.getAttribute('aria-invalid')).toBe('true');
    root.querySelector<HTMLButtonElement>('.problem-fix')!.click();
    expect(fixture.componentInstance.values()).toEqual(['3000']);
  });
});
