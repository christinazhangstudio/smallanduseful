import { error, json } from '@sveltejs/kit';
import { readEntry } from '$lib/card-calendar';
import { resolveSuggestion } from '$lib/server/mail/import';
import { requireOwner } from '$lib/server/owner';

export const prerender = false;

/** Body: { action: 'accept' | 'dismiss', entry?: { date, card, type, note } } (entry = the owner's edits). */
export async function POST(event) {
	const { request, url, params } = event;
	const origin = request.headers.get('origin');
	if (origin && origin !== url.origin) error(403, 'Cross-origin writes are not allowed.');
	await requireOwner(event);
	if (!/^(gmail|yahoo)-[a-f0-9]{24}$/.test(params.id)) error(400, 'Invalid suggestion ID.');

	let body: unknown;
	try {
		body = await request.json();
	} catch {
		error(400, 'Expected JSON.');
	}
	const { action, entry } = (body ?? {}) as { action?: unknown; entry?: unknown };
	if (action !== 'accept' && action !== 'dismiss') error(400, 'Action must be accept or dismiss.');
	let edits;
	if (action === 'accept' && entry !== undefined) {
		const checked = readEntry(entry);
		if (typeof checked === 'string') error(400, checked);
		edits = checked;
	}
	const saved = await resolveSuggestion(params.id, action, edits);
	return json({ entry: saved }, { headers: { 'cache-control': 'no-store' } });
}
