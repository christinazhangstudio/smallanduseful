import { json } from '@sveltejs/kit';
import { listEntries } from '$lib/server/card-calendar';
import { requireOwner } from '$lib/server/owner';

export const prerender = false;

export async function GET(event) {
	await requireOwner(event);
	return json(await listEntries(), { headers: { 'cache-control': 'no-store' } });
}
