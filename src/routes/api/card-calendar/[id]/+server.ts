import { error, json } from '@sveltejs/kit';
import { isEntryId, manualSource, readEntry } from '$lib/card-calendar';
import { deleteEntry, saveEntry } from '$lib/server/card-calendar';
import type { RequestEvent } from './$types';

export const prerender = false;

function checkRequest({ request, url, params }: RequestEvent) {
	const origin = request.headers.get('origin');
	if (origin && origin !== url.origin) error(403, 'Cross-origin writes are not allowed.');
	if (!isEntryId(params.id)) error(400, 'Invalid entry ID.');
	return params.id;
}

export async function PUT(event: RequestEvent) {
	const id = checkRequest(event);
	let value: unknown;
	try {
		value = await event.request.json();
	} catch {
		error(400, 'Expected a JSON entry.');
	}
	const result = readEntry(value);
	if (typeof result === 'string') error(400, result);
	// Entries written through this endpoint come from the calendar page; connectors will call saveEntry
	// directly with their own source.
	const entry = await saveEntry(id, result, manualSource);
	return json(entry, { headers: { 'cache-control': 'no-store' } });
}

export async function DELETE(event: RequestEvent) {
	const id = checkRequest(event);
	await deleteEntry(id);
	return new Response(null, { status: 204 });
}
