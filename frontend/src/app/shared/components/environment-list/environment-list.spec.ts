import { TestBed } from '@angular/core/testing';
import { EnvironmentListComponent, environmentEntryOf } from './environment-list';
import { wailsApi } from '../../../core/services/wails-api';

describe('environmentEntryOf', () => {
  it('reads a bare key as passed from your Mac and KEY=VALUE as a value', () => {
    expect(environmentEntryOf('TOKEN')).toEqual({ kind: 'from-your-mac', key: 'TOKEN' });
    expect(environmentEntryOf('MODE=a=b')).toEqual({
      kind: 'with-value',
      key: 'MODE',
      value: 'a=b',
    });
  });
});

describe('EnvironmentListComponent', () => {
  afterEach(() => vi.restoreAllMocks());

  it('lists rows, tags the image key, shows presence and adds and removes entries', async () => {
    vi.spyOn(wailsApi, 'getEnvironmentPresence').mockResolvedValue([
      { Key: 'ANTHROPIC_API_KEY', Set: true },
    ]);
    const fixture = TestBed.createComponent(EnvironmentListComponent);
    fixture.componentRef.setInput('values', ['ANTHROPIC_API_KEY', 'MODE=local', '']);
    fixture.componentRef.setInput('imageApiKey', 'ANTHROPIC_API_KEY');
    fixture.componentRef.setInput('imageApiKeyTag', 'for Claude Code');
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelectorAll('.lrow:not(.lrow--add)')).toHaveLength(2);
    expect(root.textContent).toContain('from your Mac');
    expect(root.textContent).toContain('= local');
    expect(root.querySelector('.tag')?.textContent).toBe('for Claude Code');
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root.querySelector('.presence--set')).not.toBeNull();
    });

    const input: HTMLInputElement = root.querySelector('input')!;
    input.value = 'GITHUB_TOKEN';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(fixture.componentInstance.values()).toEqual([
      'ANTHROPIC_API_KEY',
      'MODE=local',
      'GITHUB_TOKEN',
    ]);
    root.querySelector<HTMLButtonElement>('button[aria-label="Remove MODE"]')!.click();
    expect(fixture.componentInstance.values()).toEqual(['ANTHROPIC_API_KEY', 'GITHUB_TOKEN']);
    fixture.destroy();
  });

  it('says only "not set on your Mac" for a missing key', async () => {
    vi.spyOn(wailsApi, 'getEnvironmentPresence').mockResolvedValue([{ Key: 'TOKEN', Set: false }]);
    const fixture = TestBed.createComponent(EnvironmentListComponent);
    fixture.componentRef.setInput('values', ['TOKEN']);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root.querySelector('.presence--missing')?.textContent).toContain(
        'not set on your Mac',
      );
    });
    expect(root.querySelector('.lrow .meta')).toBeNull();
    fixture.destroy();
  });

  it('shows no presence when the check fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(wailsApi, 'getEnvironmentPresence').mockRejectedValue(new Error('shell failed'));
    const fixture = TestBed.createComponent(EnvironmentListComponent);
    fixture.componentRef.setInput('values', ['TOKEN']);
    fixture.detectChanges();
    await vi.waitFor(() => expect(console.warn).toHaveBeenCalled());
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.presence')).toBeNull();
    fixture.destroy();
  });
});
