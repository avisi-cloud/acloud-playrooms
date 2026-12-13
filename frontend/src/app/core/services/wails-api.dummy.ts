import { readCache, updateCache } from '../../shared/utils/cache';
import { dummyRecentGitRepositories } from '../dummy/fixtures';

if (readCache().recentGitRepositories.length === 0) {
  updateCache({ recentGitRepositories: dummyRecentGitRepositories });
}

export type * from './wails-api-live';
export { newOperationId } from './operation-id';
export { dummyApi as wailsApi } from '../dummy/dummy-api';
