import { getState } from '$lib/server/card-bonuses/check';

// Results change after every check, so render on each request instead of at build time.
export const prerender = false;

export async function load() {
	return { state: await getState().catch(() => null) };
}
