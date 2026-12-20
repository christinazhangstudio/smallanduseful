import { json } from '@sveltejs/kit';
import { getImportState } from '$lib/server/mail/import';
import { requireOwner } from '$lib/server/owner';

export const prerender = false;

export async function GET(event) {
	await requireOwner(event);
	return json(await getImportState(), { headers: { 'cache-control': 'no-store' } });
}
