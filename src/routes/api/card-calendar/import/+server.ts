import { env } from '$env/dynamic/private';
import { error, json } from '@sveltejs/kit';
import { createHash, timingSafeEqual } from 'node:crypto';
import { startImport } from '$lib/server/mail/import';
import { isOwner } from '$lib/server/owner';

export const prerender = false;

const digest = (value: string) => createHash('sha256').update(value).digest();

/** The hourly CronJob sends `Authorization: Bearer <MAIL_IMPORT_TOKEN>`; the calendar page uses the owner session. */
function hasImportToken(request: Request): boolean {
	const expected = env.MAIL_IMPORT_TOKEN;
	const header = request.headers.get('authorization') ?? '';
	if (!expected || expected.length < 32 || !header.startsWith('Bearer ')) return false;
	return timingSafeEqual(digest(header.slice(7)), digest(expected));
}

export async function POST({ request, url, cookies }) {
	const origin = request.headers.get('origin');
	if (origin && origin !== url.origin) error(403, 'Cross-origin requests are not allowed.');
	if (!hasImportToken(request) && !(await isOwner(cookies))) error(401, 'Not allowed.');
	const started = await startImport();
	return json({ started }, { status: started ? 202 : 429, headers: { 'cache-control': 'no-store' } });
}
