import { Readable } from 'node:stream';
import { openRelease, ReleaseStoreError } from '$lib/server/mobile-release-store.mjs';
import { releaseDirectory, releaseError, releaseVersion } from '$lib/server/mobile-releases';
import type { RequestHandler } from './$types';

export const prerender = false;

const download: RequestHandler = async ({ params, request }) => {
	try {
		const release = await openRelease(releaseDirectory(), releaseVersion(params.version));
		if (!release) throw new ReleaseStoreError(404, 'not_found', 'This Android release is not available.');
		const { manifest, file } = release;
		const headers = {
			'content-type': 'application/vnd.android.package-archive',
			'content-length': String(manifest.size),
			'content-disposition': `attachment; filename="fan-yi-xia-${manifest.versionCode}.apk"`,
			'cache-control': 'public, max-age=31536000, immutable',
			'x-content-type-options': 'nosniff',
			etag: `"${manifest.sha256}"`
		};
		if (request.method === 'HEAD') {
			await file.close();
			return new Response(null, { headers });
		}
		const stream = Readable.toWeb(file.createReadStream()) as ReadableStream<Uint8Array>;
		return new Response(stream, { headers });
	} catch (error) {
		return releaseError(error);
	}
};

export const GET = download;
export const HEAD = download;
