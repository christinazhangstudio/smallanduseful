import { error, json } from '@sveltejs/kit';
import { requestImport } from '$lib/server/mail/import';
import { requireOwner } from '$lib/server/owner';

export const prerender = false;

/** "Check email now": records a request for the mail worker (the web app itself never reads email). */
export async function POST(event) {
	const { request, url } = event;
	const origin = request.headers.get('origin');
	if (origin && origin !== url.origin) error(403, 'Cross-origin requests are not allowed.');
	await requireOwner(event);
	const requested = await requestImport();
	return json({ requested }, { status: requested ? 202 : 429, headers: { 'cache-control': 'no-store' } });
}
