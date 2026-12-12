import { autoCards, manualCards } from '$lib/server/card-bonuses/cards';

// Entries load in the browser from /api/card-calendar; only the static card list is rendered here.
export function load() {
	return {
		// Card names for the picker (any other name can be typed too).
		cards: [...autoCards, ...manualCards]
			.map((card) => ({ name: card.name.replace(/ \(free-night bonus\)$/, ''), issuer: card.issuer }))
			.toSorted((a, b) => a.name.localeCompare(b.name))
	};
}
