import { TestBed } from '@angular/core/testing';
import { wailsApi, type GitBranches } from '../../../core/services/wails-api';
import { GitBranchPickerComponent } from './git-branch-picker';

const url = 'https://gitlab.example.com/team/repo.git';
const listed: GitBranches = {
  Available: true,
  Message: '',
  DefaultBranch: 'main',
  Branches: ['main', 'develop'],
  Truncated: false,
};

async function setup(entry: string, result: GitBranches | Error) {
  vi.useFakeTimers();
  const lookup = vi
    .spyOn(wailsApi, 'listGitBranches')
    .mockImplementation(() =>
      result instanceof Error ? Promise.reject(result) : Promise.resolve(result),
    );
  const fixture = TestBed.createComponent(GitBranchPickerComponent);
  fixture.componentRef.setInput('entry', entry);
  fixture.componentRef.setInput('position', 1);
  fixture.detectChanges();
  await vi.advanceTimersByTimeAsync(500);
  fixture.detectChanges();
  return { fixture, lookup };
}

describe('GitBranchPickerComponent', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('lists the default branch first and marked, selected when there is no ref', async () => {
    const { fixture, lookup } = await setup(url, listed);
    expect(lookup).toHaveBeenCalledWith(url);
    const component = fixture.componentInstance;
    expect(component.options()).toEqual([
      { label: 'main (default)', value: 'main' },
      { label: 'develop', value: 'develop' },
    ]);
    expect(component.selected()).toBe('main');
  });

  it('writes URL@branch for a branch and the plain URL for the default', async () => {
    const { fixture } = await setup(`${url}@old`, listed);
    const chosen: string[] = [];
    fixture.componentInstance.chosen.subscribe((entry) => chosen.push(entry));
    fixture.componentInstance.choose('develop');
    fixture.componentInstance.choose('main');
    expect(chosen).toEqual([`${url}@develop`, url]);
  });

  it('keeps a ref typed by hand visible and selected', async () => {
    const { fixture } = await setup(`${url}@v1.0`, listed);
    expect(fixture.componentInstance.options()[0]).toEqual({ label: 'v1.0', value: 'v1.0' });
    expect(fixture.componentInstance.selected()).toBe('v1.0');
  });

  it('shows nothing for hosts no tool is logged in to', async () => {
    const { fixture } = await setup(url, { ...listed, Available: false, Branches: [] });
    expect(fixture.nativeElement.querySelector('p-select')).toBeNull();
    expect(fixture.nativeElement.textContent.trim()).toBe('');
  });

  it('does not look up entries acloud would not clone', async () => {
    const { lookup } = await setup('git@github.com:org/tool.git', listed);
    expect(lookup).not.toHaveBeenCalled();
  });

  it('says why the list is missing when the read fails', async () => {
    const { fixture } = await setup(url, new Error('GitLab branches failed: 404'));
    expect(fixture.nativeElement.textContent).toContain('GitLab branches failed: 404');
  });
});
