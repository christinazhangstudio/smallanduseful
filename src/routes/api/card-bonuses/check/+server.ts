import { json } from '@sveltejs/kit';
import { getState, startCheck } from '$lib/server/card-bonuses/check';

export const prerender = false;

/**
 * Starts a check. Used by the page's "Check now" button and by the weekly CronJob, which sends
 * `x-trigger: scheduled`. Rate limited server-side, so repeated calls are harmless.
 */
export async function POST({ request }) {
	const trigger = request.headers.get('x-trigger') === 'scheduled' ? 'scheduled' : 'manual';
	const started = await startCheck(trigger);
	return json({ started, state: await getState() }, { status: started ? 202 : 429, headers: { 'cache-control': 'no-store' } });
}
