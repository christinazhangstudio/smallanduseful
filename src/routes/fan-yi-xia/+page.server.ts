import { readLatest } from '$lib/server/mobile-release-store.mjs';
import { releaseDirectory } from '$lib/server/mobile-releases';
import type { PageServerLoad } from './$types';

export const prerender = false;

export const load: PageServerLoad = async ({ setHeaders }) => {
	setHeaders({ 'cache-control': 'no-store' });
	try {
		return { release: await readLatest(releaseDirectory()), unavailable: false };
	} catch {
		return { release: null, unavailable: true };
	}
};
