import { json } from '@sveltejs/kit';
import { listNotes } from '$lib/server/notes';

export const prerender = false;

export async function GET() {
	const notes = await listNotes();
	return json(notes, { headers: { 'cache-control': 'no-store' } });
}
