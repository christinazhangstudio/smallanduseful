import { json } from '@sveltejs/kit';
import { readLatest } from '$lib/server/mobile-release-store.mjs';
import { releaseDirectory, releaseError } from '$lib/server/mobile-releases';
import type { RequestHandler } from './$types';

export const prerender = false;

export const GET: RequestHandler = async () => {
	try {
		const release = await readLatest(releaseDirectory());
		return json(release || { message: 'No Android release has been published yet.' }, {
			status: release ? 200 : 404,
			headers: { 'cache-control': 'no-store' }
		});
	} catch (error) {
		return releaseError(error);
	}
};
