// Deterministic offer extraction: no models, just text cleanup and regular expressions.

import type { Offer, Unit } from '../../card-bonuses.ts';

export type { Offer, Unit };

export type OfferRules = {
	unit: Unit;
	/** Skip offers whose sentence or preceding text names another card (cross-sell banners). */
	avoid?: string[];
	/** Accept a bonus amount without a spending requirement (some pages only state the amount). */
	amountOnly?: boolean;
	/**
	 * Also search script data (JSON page state). Off by default: large pages embed other cards' offers there,
	 * so only enable it for cards whose own offer exists only in script data.
	 */
	scripts?: boolean;
};

const entities: Record<string, string> = {
	amp: '&',
	nbsp: ' ',
	quot: '"',
	apos: "'",
	lt: '<',
	gt: '>',
	reg: '',
	trade: '',
	copy: '',
	ndash: '–',
	mdash: '—',
	rsquo: '’',
	lsquo: '‘',
	rdquo: '”',
	ldquo: '“',
	dollar: '$',
	hellip: '…'
};

export function decodeEntities(text: string): string {
	return text
		.replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
		.replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
		.replace(/&([a-z]+);/gi, (match, name) => entities[name.toLowerCase()] ?? match);
}

/** Flattens HTML into searchable plain text. With `scripts`, offer copy embedded in JSON is kept too. */
export function htmlToText(html: string, { scripts = true } = {}): string {
	const source = scripts ? html : html.replace(/<script[\s\S]*?<\/script>/gi, ' ');
	const unescaped = source
		.replace(/\\u([0-9a-f]{4})/gi, (_, code) => String.fromCharCode(parseInt(code, 16)))
		.replace(/\\[nrt]/g, ' ')
		.replace(/\\(["/])/g, '$1');
	return decodeEntities(
		unescaped
			.replace(/<(style|svg)[\s\S]*?<\/\1>/gi, ' ')
			.replace(/<[^>]*>/g, ' ')
			.replace(/\$\{[a-z]+:[^}]*\}/gi, ' ')
	)
		.replace(/[®™†‡§¤*]/g, '')
		.replace(/\s+/g, ' ');
}

const number = (text: string) => Number(text.replace(/[^\d]/g, ''));

const amountPattern =
	String.raw`(?:\$\s?(?<cash>\d{2,3}(?:,\d{3})*|\d{2,5})(?:\s+(?:cash|bonus|cash rewards|rewards|statement credit|online cash rewards))*\s*(?:bonus|back|cash back|statement credit|cash rewards bonus|in cash rewards)` +
	String.raw`|(?<points>\d{1,3}(?:,\d{3})+)\s+(?:bonus\s+|online\s+bonus\s+)?(?<kind>points|miles))`;

const offerPattern = new RegExp(
	String.raw`(?:earn|get|receive|enjoy)\s+(?:a\s+|an\s+|up\s+to\s+)?(?:one-time\s+)?` +
		amountPattern +
		String.raw`[^.!?]{0,90}?\b(?:after|when|once|if)\b[^.!?]{0,60}?\b(?:spend|spending|make|making|use)\b[^.!?$]{0,60}?\$\s?(?<spend>\d{1,3}(?:,\d{3})*)` +
		String.raw`[^.!?]{0,80}?\b(?:first|within)\s+(?<count>\d{1,3})\s+(?<per>months?|days?)`,
	'gi'
);

const cardmemberPattern = new RegExp(
	String.raw`New Cardmember Bonus\s*[–—-]\s*(?<points>\d{1,3}(?:,\d{3})+)\s+(?<kind>points|miles)\b[^.!?]{0,80}?\$\s?(?<spend>\d{1,3}(?:,\d{3})*)[^.!?]{0,60}?\bfirst\s+(?<count>\d{1,3})\s+(?<per>months?|days?)`,
	'gi'
);

const amountOnlyPattern = new RegExp(
	String.raw`(?:with|earn|get|enjoy)\s+(?:a\s+)?(?:one-time\s+)?` + amountPattern,
	'gi'
);

type Candidate = Offer & { index: number; context: string };

function toCandidate(match: RegExpExecArray, text: string): Candidate | null {
	const groups = match.groups ?? {};
	let amount: number;
	let unit: Unit;
	if (groups.cash) {
		amount = number(groups.cash);
		unit = 'cash';
	} else if (groups.points) {
		amount = number(groups.points);
		unit = groups.kind.toLowerCase() === 'miles' ? 'miles' : 'points';
	} else return null;
	const window = groups.count
		? { count: Number(groups.count), unit: groups.per.toLowerCase().startsWith('day') ? ('days' as const) : ('months' as const) }
		: null;
	return {
		amount,
		unit,
		spend: groups.spend ? number(groups.spend) : null,
		window,
		text: match[0].trim(),
		index: match.index,
		context: text.slice(Math.max(0, match.index - 160), match.index)
	};
}

function plausible(offer: Offer): boolean {
	if (offer.unit === 'cash') return offer.amount >= 50 && offer.amount <= 5000;
	return offer.amount >= 5000 && offer.amount <= 500000;
}

/** Trims repeated headings ("Earn a $200 bonus Earn a $200 bonus after…") down to the final offer sentence. */
function tidy(text: string): string {
	const parts = text.split(/(?=\b(?:earn|get|receive|enjoy)\s)/i);
	for (let start = parts.length - 1; start > 0; start -= 1) {
		const tail = parts.slice(start).join('').trim();
		if (new RegExp(offerPattern.source, 'i').test(tail) || new RegExp(cardmemberPattern.source, 'i').test(tail)) return tail;
	}
	return text;
}

function pick(text: string, rules: OfferRules): Offer | null {
	const collect = (pattern: RegExp) =>
		[...text.matchAll(pattern)]
			.map((match) => toCandidate(match, text))
			.filter((candidate): candidate is Candidate => candidate !== null);

	let candidates = [...collect(offerPattern), ...collect(cardmemberPattern)];
	if (!candidates.some((candidate) => candidate.unit === rules.unit) && rules.amountOnly) {
		candidates = collect(amountOnlyPattern);
	}

	const avoid = (rules.avoid ?? []).map((name) => name.toLowerCase());
	const eligible = candidates.filter((candidate) => {
		if (candidate.unit !== rules.unit || !plausible(candidate)) return false;
		const nearby = (candidate.context.slice(-100) + ' ' + candidate.text).toLowerCase();
		return !avoid.some((name) => nearby.includes(name));
	});
	if (!eligible.length) return null;

	const key = (offer: Offer) => `${offer.amount}|${offer.spend}|${offer.window?.count}${offer.window?.unit}`;
	const labelled = (candidate: Candidate) => /new cardmember (?:offer|bonus)\W*$/i.test(candidate.context.slice(-40));
	const counts = new Map<string, number>();
	for (const candidate of eligible) counts.set(key(candidate), (counts.get(key(candidate)) ?? 0) + 1);
	// Prefer complete offers (with spend), then ones labelled as the new-cardmember offer,
	// then repetition, then position on the page.
	const best = eligible.toSorted(
		(a, b) =>
			Number(b.spend !== null) - Number(a.spend !== null) ||
			Number(labelled(b)) - Number(labelled(a)) ||
			counts.get(key(b))! - counts.get(key(a))! ||
			a.index - b.index
	)[0];
	return { amount: best.amount, unit: best.unit, spend: best.spend, window: best.window, text: tidy(best.text) };
}

/**
 * Picks the card's own sign-up offer: right unit, not a cross-sell, labelled or most repeated, then earliest.
 * Visible page text is searched first; script data is searched only for cards that opt in.
 */
export function findOffer(html: string, rules: OfferRules): Offer | null {
	return pick(htmlToText(html, { scripts: false }), rules) ?? (rules.scripts ? pick(htmlToText(html), rules) : null);
}
