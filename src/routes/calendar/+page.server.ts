import { fail } from '@sveltejs/kit';
import { autoCards, manualCards } from '$lib/server/card-bonuses/cards';
import { isConfigured, isOwner, login, logout } from '$lib/server/owner';

// Private page: check the owner session on every request (never prerender).
export const prerender = false;

const cardOptions = [...autoCards, ...manualCards]
	.map((card) => ({ name: card.name.replace(/ \(free-night bonus\)$/, ''), issuer: card.issuer }))
	.toSorted((a, b) => a.name.localeCompare(b.name));

export async function load({ cookies, setHeaders }) {
	setHeaders({ 'cache-control': 'private, no-store' });
	const owner = await isOwner(cookies);
	return {
		owner,
		configured: isConfigured(),
		// Card names for the picker (any other name can be typed too); only sent once signed in.
		cards: owner ? cardOptions : []
	};
}

export const actions = {
	login: async (event) => {
		const form = await event.request.formData();
		const passphrase = form.get('passphrase');
		const result = await login(event, typeof passphrase === 'string' ? passphrase : '');
		if (result.ok) return { signedIn: true };
		const messages = {
			'not-configured': 'The calendar passphrase hasn’t been set up yet.',
			locked: 'Too many attempts. Try again in 15 minutes.',
			wrong: 'That passphrase isn’t right.'
		};
		return fail(result.reason === 'locked' ? 429 : 400, { message: messages[result.reason] });
	},
	logout: async ({ cookies }) => {
		await logout(cookies);
		return { signedOut: true };
	}
};
