import { RememberedConnectChoices } from '../models';
import { readCache, updateCache } from './cache';

export function rememberedConnectChoices(): RememberedConnectChoices | null {
  return readCache().connectChoices;
}

/** Null forgets them, so Connect goes back to acloud's own defaults. */
export function rememberConnectChoices(choices: RememberedConnectChoices | null): void {
  updateCache({ connectChoices: choices });
}
