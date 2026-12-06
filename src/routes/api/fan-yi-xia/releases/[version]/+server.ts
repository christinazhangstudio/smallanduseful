import { json } from '@sveltejs/kit';
import { MAX_APK_BYTES, publishRelease, ReleaseStoreError } from '$lib/server/mobile-release-store.mjs';
import { authenticatePublisher, releaseDirectory, releaseError, releaseVersion } from '$lib/server/mobile-releases';
import type { RequestHandler } from './$types';

export const prerender = false;

// Lets the CLI fail authentication/configuration checks before building an APK.
export const HEAD: RequestHandler = async ({ request, url, params }) => {
	try {
		authenticatePublisher(request, url);
		releaseVersion(params.version);
		return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });
	} catch (error) {
		return releaseError(error);
	}
};

export const PUT: RequestHandler = async ({ request, url, params }) => {
	try {
		authenticatePublisher(request, url);
		const versionCode = releaseVersion(params.version);
		if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/vnd.android.package-archive') {
			throw new ReleaseStoreError(415, 'invalid_type', 'Send a raw APK with Content-Type application/vnd.android.package-archive.');
		}
		const encoding = request.headers.get('content-encoding');
		if (encoding && encoding.toLowerCase() !== 'identity') {
			throw new ReleaseStoreError(415, 'invalid_encoding', 'Compressed upload bodies are not supported.');
		}
		const length = request.headers.get('content-length');
		if (length !== null && (!/^\d+$/.test(length) || !Number.isSafeInteger(Number(length)) || Number(length) < 1)) {
			throw new ReleaseStoreError(400, 'invalid_length', 'Content-Length must be a positive byte count.');
		}
		if (length !== null && Number(length) > MAX_APK_BYTES) {
			throw new ReleaseStoreError(413, 'apk_too_large', 'APK exceeds the 100 MiB limit.');
		}
		let versionName: string;
		try {
			versionName = decodeURIComponent(request.headers.get('x-app-version-name') || '');
		} catch {
			throw new ReleaseStoreError(400, 'invalid_name', 'X-App-Version-Name must be encodeURIComponent(versionName).');
		}
		const certificateSha256 = request.headers.get('x-app-certificate-sha256') || '';
		if (!request.body) throw new ReleaseStoreError(400, 'empty_apk', 'APK body must not be empty.');
		const reader = request.body.getReader();
		async function* chunks(): AsyncGenerator<Uint8Array> {
			let size = 0;
			try {
				while (true) {
					let chunk: ReadableStreamReadResult<Uint8Array>;
					try {
						chunk = await reader.read();
					} catch (error) {
						if (error && typeof error === 'object' && 'status' in error && error.status === 413) {
							throw new ReleaseStoreError(413, 'apk_too_large', 'APK exceeds the 100 MiB limit.');
						}
						throw new ReleaseStoreError(400, 'incomplete_upload', 'APK upload was interrupted or incomplete.');
					}
					if (chunk.done) break;
					size += chunk.value.byteLength;
					yield chunk.value;
				}
				if (length !== null && size !== Number(length)) {
					throw new ReleaseStoreError(400, 'incomplete_upload', 'APK body does not match Content-Length.');
				}
			} finally {
				await reader.cancel().catch(() => {});
				reader.releaseLock();
			}
		}
		try {
			const release = await publishRelease(releaseDirectory(), { versionCode, versionName, certificateSha256 }, chunks());
			return json({ release }, { status: 201, headers: { 'cache-control': 'no-store' } });
		} finally {
			// Metadata/lock failures can occur before the iterable is first consumed.
			if (request.body.locked) {
				await reader.cancel().catch(() => {});
				reader.releaseLock();
			}
		}
	} catch (error) {
		return releaseError(error);
	}
};
