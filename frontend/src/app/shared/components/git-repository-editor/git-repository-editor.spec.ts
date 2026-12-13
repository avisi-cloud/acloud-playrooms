import { TestBed } from '@angular/core/testing';
import { EnvironmentService } from '../../../core/services/environment';
import { wailsApi } from '../../../core/services/wails-api';
import { GitRepositoryEditorComponent } from './git-repository-editor';

const gitLab = 'https://gitlab.example.com/team/api.git';
const gitHub = 'https://github.com/team/web.git';
const generic = 'https://git.example.com/team/tool.git';

function setup(values: string[], environmentVariables: string[] = []) {
  const fixture = TestBed.createComponent(GitRepositoryEditorComponent);
  fixture.componentRef.setInput('values', values);
  fixture.componentRef.setInput('environmentVariables', environmentVariables);
  fixture.detectChanges();
  const root: HTMLElement = fixture.nativeElement;
  return { fixture, root, editor: fixture.componentInstance };
}

describe('GitRepositoryEditorComponent', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(wailsApi, 'searchGitLabRepositories').mockResolvedValue({
      Available: true,
      Host: 'gitlab.example.com',
      Message: '',
      Projects: [],
    });
    vi.spyOn(wailsApi, 'searchGitHubRepositories').mockResolvedValue({
      Available: true,
      Host: 'github.com',
      Message: '',
      Repositories: [],
    });
  });
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('shows the source, path and separate branch control for each non-blank entry', () => {
    const { root } = setup([gitLab, ' ', gitHub + '@develop', generic]);
    expect([...root.querySelectorAll('.source-tag')].map((tag) => tag.textContent?.trim())).toEqual(
      ['GitLab', 'GitHub', 'Git'],
    );
    expect([...root.querySelectorAll('.repository-path')].map((path) => path.textContent)).toEqual([
      'team/api',
      'team/web',
      'team/tool',
    ]);
    expect(root.querySelectorAll('app-git-branch-picker')).toHaveLength(3);
  });

  it('respects token precedence and the preference to pass Git tokens', () => {
    const { root, fixture } = setup([gitLab, gitHub, generic], ['GITHUB_TOKEN', 'GITLAB_TOKEN']);
    expect(root.querySelectorAll('.token-badge')).toHaveLength(1);
    expect(root.querySelector('.token-hint')?.textContent).toContain(
      'acloud clones with GITLAB_TOKEN',
    );
    TestBed.inject(EnvironmentService).setPassGitTokens(true);
    fixture.detectChanges();
    expect(root.querySelectorAll('.token-badge')).toHaveLength(2);
    expect(root.querySelector('.token-hint')).toBeNull();
  });

  it('fixes an SSH URL without dropping its ref, and removes only the named repository', () => {
    const sshWithoutHttps = 'ssh://git@git.example.com:2222/team/tool';
    const { fixture, root, editor } = setup([
      gitLab,
      'git@github.com:team/web.git@feature/x',
      sshWithoutHttps,
    ]);
    expect(root.querySelectorAll('.problem')).toHaveLength(2);
    expect(root.querySelectorAll('.https-fix')).toHaveLength(1);
    expect(root.querySelectorAll('.ssh-badge')).toHaveLength(1);
    root.querySelector<HTMLButtonElement>('.https-fix')!.click();
    fixture.detectChanges();
    expect(editor.values()).toEqual([gitLab, gitHub + '@feature/x', sshWithoutHttps]);
    expect(root.querySelectorAll('.problem')).toHaveLength(1);
    expect(root.querySelector('.token-hint')?.textContent).toContain('forward GITLAB_TOKEN');
    root.querySelector<HTMLButtonElement>('[aria-label="Remove team/web"]')!.click();
    expect(editor.values()).toEqual([gitLab, sshWithoutHttps]);
  });

  it('adds a batch once after existing entries, and writes branch changes to the chosen card', () => {
    const { editor } = setup([gitLab + '@main', '']);
    editor.add([gitLab, '', gitHub, generic, gitHub]);
    expect(editor.values()).toEqual([gitLab + '@main', gitHub, generic]);
    editor.replaceAt(1, gitHub + '@develop');
    expect(editor.values()).toEqual([gitLab + '@main', gitHub + '@develop', generic]);
  });
});
