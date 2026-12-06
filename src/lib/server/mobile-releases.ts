import { createHash, timingSafeEqual } from 'node:crypto';
import { resolve } from 'node:path';
import { env } from '$env/dynamic/private';
import { json } from '@sveltejs/kit';
import { ReleaseStoreError } from './mobile-release-store.mjs';

export const releaseDirectory = () => resolve(env.FAN_YI_XIA_UPDATES_DIR || '.fan-yi-xia-updates');

export function releaseVersion(value: string | undefined): number {
	if (!value || !/^[1-9]\d{0,9}$/.test(value) || Number(value) > 2100000000) {
		throw new ReleaseStoreError(400, 'invalid_version', 'Invalid Android version code.');
	}
	return Number(value);
}

export function authenticatePublisher(request: Request, url: URL): void {
	const origin = request.headers.get('origin');
	if ((origin && origin !== url.origin) || request.headers.get('sec-fetch-site') === 'cross-site') {
		throw new ReleaseStoreError(403, 'cross_origin', 'Cross-origin publishing is not allowed.');
	}
	const token = env.FAN_YI_XIA_UPDATE_TOKEN;
	if (!token || token.length < 32) {
		throw new ReleaseStoreError(503, 'publishing_disabled', 'APK publishing is not configured.');
	}
	const authorization = request.headers.get('authorization') || '';
	const supplied = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
	if (!timingSafeEqual(createHash('sha256').update(supplied).digest(), createHash('sha256').update(token).digest())) {
		throw new ReleaseStoreError(401, 'unauthorized', 'A valid publishing bearer token is required.');
	}
}

export function releaseError(error: unknown): Response {
	const known = error instanceof ReleaseStoreError;
	const status = known ? error.status : 500;
	return json({ message: known ? error.message : 'Release storage is unavailable.' }, {
		status,
		headers: {
			'cache-control': 'no-store',
			...(status === 401 ? { 'www-authenticate': 'Bearer' } : {})
		}
	});
}
