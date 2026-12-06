import { json } from '@sveltejs/kit';
import { getState } from '$lib/server/card-bonuses/check';

export const prerender = false;

export async function GET() {
	return json(await getState(), { headers: { 'cache-control': 'no-store' } });
}
