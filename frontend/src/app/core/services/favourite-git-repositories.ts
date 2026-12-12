import { Injectable, signal } from '@angular/core';
import { runtimeMode } from '../development/runtime-mode';
import { CACHE_KEY } from '../../shared/utils/cache';
import {
  gitRepositoryProblem,
  gitRepositoryUrlWithoutCredentials,
} from '../../shared/utils/git-repository';
import { validateFavouriteGitRepositories } from '../../shared/utils/settings-file';
import { dummyFavouriteGitRepositories } from '../dummy/fixtures';

export const FAVOURITE_GIT_REPOSITORIES_SETTINGS_KEY = runtimeMode.dummy
  ? 'acloud-playroom-gui-dummy-repository-settings'
  : 'acloud-playroom-gui-repository-settings';

@Injectable({ providedIn: 'root' })
export class FavouriteGitRepositoriesService {
  private readonly repositories = signal<string[]>([]);
  readonly favouriteGitRepositories = this.repositories.asReadonly();

  constructor() {
    const stored = localStorage.getItem(FAVOURITE_GIT_REPOSITORIES_SETTINGS_KEY);
    if (stored !== null) {
      // Like readCache, an unreadable value must not stop the app from starting.
      try {
        const settings = JSON.parse(stored);
        validateFavouriteGitRepositories(settings.favouriteGitRepositories);
        this.repositories.set(settings.favouriteGitRepositories);
      } catch {
        this.repositories.set([]);
      }
      return;
    }
    let cache: Record<string, unknown> = {};
    try {
      const parsed: unknown = JSON.parse(localStorage.getItem(CACHE_KEY) || '{}');
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed))
        cache = parsed as Record<string, unknown>;
    } catch {
      // Like readCache, an unreadable legacy cache has no usable preferences.
    }
    // Only the first load reads the legacy cache; save before removing it.
    const legacy: unknown = cache['favouriteGitRepositories'];
    const favourites = Array.isArray(legacy)
      ? [
          ...new Set(
            legacy
              .filter((url): url is string => typeof url === 'string')
              .map(gitRepositoryUrlWithoutCredentials)
              .filter((url) => url && !gitRepositoryProblem(url)),
          ),
        ]
      : runtimeMode.dummy
        ? dummyFavouriteGitRepositories
        : [];
    this.save(favourites);
    if (Object.hasOwn(cache, 'favouriteGitRepositories')) {
      delete cache['favouriteGitRepositories'];
      localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
    }
  }

  save(favourites: string[]): void {
    validateFavouriteGitRepositories(favourites);
    localStorage.setItem(
      FAVOURITE_GIT_REPOSITORIES_SETTINGS_KEY,
      JSON.stringify({ favouriteGitRepositories: favourites }),
    );
    this.repositories.set([...favourites]);
  }

  remove(url: string): void {
    this.save(this.repositories().filter((entry) => entry !== url));
  }
}
