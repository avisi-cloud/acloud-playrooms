import { TestBed } from '@angular/core/testing';
import { GitRepositoryEditorComponent } from './git-repository-editor';
import { FavouriteGitRepositoriesService } from '../../../core/services/favourite-git-repositories';
import { updateCache } from '../../utils';

describe('GitRepositoryEditorComponent', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it('explains invalid entries and hints at a missing token', () => {
    const fixture = TestBed.createComponent(GitRepositoryEditorComponent);
    fixture.componentRef.setInput('values', [
      'git@github.com:org/tool.git',
      'https://gitlab.example.com/grp/repo.git',
    ]);
    fixture.detectChanges();
    const hints = fixture.nativeElement.querySelectorAll('.field-hint');
    expect(hints[0].textContent).toContain('acloud skips SSH remotes');
    expect(hints[0].classList).toContain('error');
    expect(hints[1].textContent).toContain('forward GITLAB_TOKEN');
    expect(hints[1].classList).not.toContain('error');
    expect(
      fixture.nativeElement.querySelector('input[aria-label="git repository 1"]').ariaInvalid,
    ).toBe('true');

    fixture.componentRef.setInput('environmentVariables', ['GITLAB_TOKEN']);
    fixture.detectChanges();
    expect(fixture.componentInstance.tokenHints()[1]).toBe('');
  });

  it('offers starred favourites first, then unique recent URLs, and updates after removal', () => {
    const api = 'https://github.com/org/api';
    const web = 'https://github.com/org/web';
    const tools = 'https://github.com/org/tools';
    updateCache({ recentGitRepositories: [web, tools, tools, api] });
    const favourites = TestBed.inject(FavouriteGitRepositoriesService);
    favourites.save([api, web]);
    const fixture = TestBed.createComponent(GitRepositoryEditorComponent);
    fixture.componentRef.setInput('values', [api + '@main']);
    fixture.detectChanges();
    const options = [
      ...fixture.nativeElement.querySelectorAll('datalist option'),
    ] as HTMLOptionElement[];
    expect(options.map((option) => [option.value, option.label])).toEqual([
      [web, '★ ' + web],
      [tools, tools],
    ]);
    favourites.save(['https://github.com/org/new']);
    fixture.detectChanges();
    expect(fixture.componentInstance.suggestions()).toEqual([
      'https://github.com/org/new',
      web,
      tools,
    ]);
  });

  it('suggests recent repositories that are not listed yet', () => {
    updateCache({
      recentGitRepositories: ['https://github.com/org/api', 'https://github.com/org/web'],
    });
    const fixture = TestBed.createComponent(GitRepositoryEditorComponent);
    fixture.componentRef.setInput('values', ['https://github.com/org/api@main']);
    fixture.detectChanges();
    const options = [...fixture.nativeElement.querySelectorAll('datalist option')].map(
      (option: HTMLOptionElement) => option.value,
    );
    expect(options).toEqual(['https://github.com/org/web']);
    const input = fixture.nativeElement.querySelector('input');
    expect(input.getAttribute('list')).toBe(fixture.nativeElement.querySelector('datalist').id);
  });

  it('replaces only the chosen SSH remote, preserves its ref and clears its error', () => {
    const fixture = TestBed.createComponent(GitRepositoryEditorComponent);
    fixture.componentRef.setInput('values', [
      'https://github.com/org/other',
      'git@github.com:org/tool.git@feature/x',
      'ssh://git@host:2222/group/repo',
    ]);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const button = root.querySelector<HTMLButtonElement>(
      'button[aria-label="Use HTTPS instead for git repository 2"]',
    )!;
    expect(root.querySelectorAll('button[aria-label^="Use HTTPS instead"]')).toHaveLength(1);
    button.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.values()).toEqual([
      'https://github.com/org/other',
      'https://github.com/org/tool.git@feature/x',
      'ssh://git@host:2222/group/repo',
    ]);
    expect(fixture.componentInstance.problems()[1]).toBe('');
    expect(root.querySelectorAll('input')[1].getAttribute('aria-invalid')).toBeNull();
    expect(root.querySelectorAll('button[aria-label^="Use HTTPS instead"]')).toHaveLength(0);
    expect(document.activeElement).toBe(root.querySelectorAll('input')[1]);
  });
});

describe('GitRepositoryEditorComponent picking', () => {
  it('adds a picked repository once', () => {
    const fixture = TestBed.createComponent(GitRepositoryEditorComponent);
    fixture.componentRef.setInput('values', ['https://gitlab.example.com/a/b.git']);
    fixture.detectChanges();
    fixture.componentInstance.add('https://gitlab.example.com/a/c.git');
    fixture.componentInstance.add('https://gitlab.example.com/a/c.git');
    expect(fixture.componentInstance.values()).toEqual([
      'https://gitlab.example.com/a/b.git',
      'https://gitlab.example.com/a/c.git',
    ]);
  });

  it('fills the blank row instead of leaving it above the pick', () => {
    const fixture = TestBed.createComponent(GitRepositoryEditorComponent);
    fixture.componentRef.setInput('values', ['']);
    fixture.detectChanges();
    fixture.componentInstance.add('https://gitlab.example.com/a/c.git');
    expect(fixture.componentInstance.values()).toEqual(['https://gitlab.example.com/a/c.git']);
  });

  it('writes the chosen branch into its own row only', () => {
    const fixture = TestBed.createComponent(GitRepositoryEditorComponent);
    fixture.componentRef.setInput('values', [
      'https://gitlab.example.com/a/b.git',
      'https://gitlab.example.com/a/c.git',
    ]);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('app-git-branch-picker').length).toBe(2);
    fixture.componentInstance.replaceAt(1, 'https://gitlab.example.com/a/c.git@develop');
    expect(fixture.componentInstance.values()).toEqual([
      'https://gitlab.example.com/a/b.git',
      'https://gitlab.example.com/a/c.git@develop',
    ]);
  });
});
