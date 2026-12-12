import { json } from '@sveltejs/kit';
import { listEntries } from '$lib/server/card-calendar';

export const prerender = false;

export async function GET() {
	return json(await listEntries(), { headers: { 'cache-control': 'no-store' } });
}
