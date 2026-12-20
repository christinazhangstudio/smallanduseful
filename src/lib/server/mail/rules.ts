// Turns a bank email into a calendar event using fixed rules (no models). Pure functions: no network,
// no storage, so they're covered by unit tests.

import type { EventType } from '../../card-calendar.ts';

export type BankEmail = { from: string; subject: string; text: string; date: Date };
export type CardOption = { name: string; issuer: string };
export type ParsedEvent = { type: EventType; card: string; date: string; note: string; issuer: string };

/** Sender domains of card issuers. Subdomains match too (e.g. email.chase.com). */
export const bankSenders: Array<{ domain: string; issuer: string }> = [
	{ domain: 'chase.com', issuer: 'Chase' },
	{ domain: 'americanexpress.com', issuer: 'American Express' },
	{ domain: 'aexp.com', issuer: 'American Express' },
	{ domain: 'capitalone.com', issuer: 'Capital One' },
	{ domain: 'citi.com', issuer: 'Citi' },
	{ domain: 'citibank.com', issuer: 'Citi' },
	{ domain: 'discover.com', issuer: 'Discover' },
	{ domain: 'wellsfargo.com', issuer: 'Wells Fargo' },
	{ domain: 'usbank.com', issuer: 'U.S. Bank' },
	{ domain: 'bankofamerica.com', issuer: 'Bank of America' },
	{ domain: 'barclaysus.com', issuer: 'Barclays' },
	{ domain: 'barclays.com', issuer: 'Barclays' },
	{ domain: 'syf.com', issuer: 'Synchrony' },
	{ domain: 'synchrony.com', issuer: 'Synchrony' },
	{ domain: 'goldmansachs.com', issuer: 'Goldman Sachs' },
	{ domain: 'navyfederal.org', issuer: 'Navy Federal' },
	{ domain: 'penfed.org', issuer: 'PenFed' },
	{ domain: 'usaa.com', issuer: 'USAA' },
	{ domain: 'pnc.com', issuer: 'PNC' },
	{ domain: 'td.com', issuer: 'TD Bank' },
	{ domain: 'tdbank.com', issuer: 'TD Bank' },
	{ domain: 'elanfinancialservices.com', issuer: 'Elan' },
	{ domain: 'bilt.com', issuer: 'Bilt' },
	{ domain: 'bread.com', issuer: 'Bread Financial' },
	{ domain: 'breadfinancial.com', issuer: 'Bread Financial' },
	{ domain: 'firsttechfed.com', issuer: 'First Tech' },
	{ domain: 'alliantcreditunion.org', issuer: 'Alliant' }
];

export function issuerFor(from: string): string | null {
	const domain = from.toLowerCase().split('@').pop()?.replace(/[>\s]/g, '') ?? '';
	return bankSenders.find((sender) => domain === sender.domain || domain.endsWith('.' + sender.domain))?.issuer ?? null;
}

// Offers and ads, judged on the subject only (real account emails often carry promo footers).
const marketing =
	/\b(pre-?approved|pre-?qualified|pre-?selected|you(?:'|’)re invited|invitation to apply|apply (?:now|today)|limited[- ]time|special offer|exclusive offer|refer (?:a )?friends?|earn up to|don(?:'|’)t miss|last chance)\b/i;

const apostrophe = "(?:'|’)";
// Checked in this order: a denial email may also say "application", an approval may mention a bonus, etc.
const rules: Array<{ type: EventType; pattern: RegExp }> = [
	{
		type: 'denied',
		pattern: new RegExp(
			String.raw`\b(unable to approve|not able to approve|can(?:not|${apostrophe}t) approve|could not approve|application (?:was|has been) (?:declined|denied|not approved)|not approved for|declined your application)\b`,
			'i'
		)
	},
	{
		type: 'approved',
		pattern: new RegExp(
			String.raw`(?<!pre-?)\b(you${apostrophe}re approved|you${apostrophe}ve been approved|(?:application|request) (?:has been|was|is) approved|card (?:has been |was |is )?approved|congratulations[!,.]?\s*[^.!?]{0,60}\b(?:card|account|approved)|welcome to (?:your new |the )?[^.!?]{0,40}\bcard(?:member)?\b|your (?:new )?card is on (?:its|the) way|approved for (?:the|a|an|your) )`,
			'i'
		)
	},
	{
		type: 'applied',
		pattern: new RegExp(
			String.raw`\b(we(?:${apostrophe}ve)? received your (?:credit card |card )?application|thank(?:s| you) for (?:your )?(?:credit card |card )?appl(?:ying|ication)|application (?:received|confirmation|status|update|is (?:being reviewed|under review|pending|in process))|(?:reviewing|processing) your (?:credit card )?application|need (?:more|additional) (?:time|information) to (?:review|process|complete) your application)\b`,
			'i'
		)
	},
	{
		type: 'bonus',
		pattern: new RegExp(
			String.raw`\b((?:welcome |sign[- ]?up |new cardmember )?bonus[^.!?]{0,50}\b(?:has|have) (?:been )?(?:posted|added|credited|earned|awarded)|you${apostrophe}ve earned (?:your|the) (?:welcome |sign[- ]?up |new cardmember )?(?:bonus|offer)|earned (?:your|the) (?:welcome|sign[- ]?up|new cardmember) (?:bonus|offer))\b`,
			'i'
		)
	},
	{
		type: 'fee',
		pattern: /\bannual (?:membership )?fee\b[^.!?]{0,120}\b(?:will (?:post|be (?:charged|billed|assessed))|is (?:coming up|due|upcoming)|upcoming|renews?)\b/i
	}
];

const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const pad = (value: number) => String(value).padStart(2, '0');

/** Calendar day of the email in Central Time (where the site's owner is). */
export function localDay(date: Date, timeZone = 'America/Chicago'): string {
	return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

function feeDate(text: string): string | null {
	const match =
		/\bannual (?:membership )?fee\b[^.]{0,160}?\b(?:on|by|of)\s+(?:(?<month>jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(?<day>\d{1,2}),?\s+(?<year>\d{4})|(?<m>\d{1,2})\/(?<d>\d{1,2})\/(?<y>\d{2,4}))/i.exec(text);
	if (!match?.groups) return null;
	const { month, day, year, m, d, y } = match.groups;
	const result = month
		? `${year}-${pad(months.indexOf(month.toLowerCase()) + 1)}-${pad(Number(day))}`
		: `${y.length === 2 ? '20' + y : y}-${pad(Number(m))}-${pad(Number(d))}`;
	return /^\d{4}-\d{2}-\d{2}$/.test(result) ? result : null;
}

const clean = (value: string) => value.replace(/[®™℠]/g, '').replace(/\s+/g, ' ').trim();

function aliasesFor(card: CardOption): string[] {
	const name = clean(card.name);
	const withoutIssuer = name.replace(/^(Chase|Capital One|Citi|American Express|Wells Fargo|U\.S\. Bank|Discover|Bank of America)\s+/i, '');
	const extra: Record<string, string[]> = {
		'American Express Gold': ['Gold Card'],
		'The Platinum Card': ['Platinum Card'],
		'Ink Business Preferred': ['Ink Preferred'],
		'Ink Business Cash': ['Ink Cash'],
		'Ink Business Unlimited': ['Ink Unlimited']
	};
	return [...new Set([name, withoutIssuer, ...(extra[name] ?? [])])].filter((alias) => alias.length >= 6);
}

// A known card's name must stand on its own: "Gold Card" inside "Delta SkyMiles Gold Card" is a different card.
const leadIns = new Set(['your', 'the', 'new', 'a', 'an', 'american', 'express', 'amex', 'chase', 'citi', 'capital', 'one', 'for', 'to', 'of', 'with', 'congratulations', 'welcome']);

function standsAlone(text: string, at: number): boolean {
	if (at <= 0) return true;
	const previous = /([A-Za-z][\w&'’.-]*)\s*$/.exec(text.slice(Math.max(0, at - 40), at));
	if (!previous) return true;
	const word = previous[1];
	return !/^[A-Z]/.test(word) || leadIns.has(word.toLowerCase());
}

function findAlias(text: string, alias: string): number {
	const lower = text.toLowerCase();
	const needle = alias.toLowerCase();
	for (let at = lower.indexOf(needle); at >= 0; at = lower.indexOf(needle, at + 1)) {
		if (standsAlone(text, at)) return at;
	}
	return -1;
}

function findCard(subject: string, body: string, issuer: string, cards: CardOption[]): string {
	const candidates = cards
		.filter((card) => card.issuer === issuer)
		.flatMap((card) => aliasesFor(card).map((alias) => ({ card: card.name, alias })))
		.toSorted((a, b) => b.alias.length - a.alias.length);
	const cleanSubject = clean(subject);
	const cleanBody = clean(body);
	const inSubject = candidates.find((candidate) => findAlias(cleanSubject, candidate.alias) >= 0);
	if (inSubject) return inSubject.card;
	const inBody = candidates
		.map((candidate) => ({ ...candidate, at: findAlias(cleanBody, candidate.alias) }))
		.filter((candidate) => candidate.at >= 0)
		.toSorted((a, b) => a.at - b.at || b.alias.length - a.alias.length)[0];
	if (inBody) return inBody.card;
	// Unknown card: "your Delta SkyMiles Gold Card" -> "Delta SkyMiles Gold Card".
	const named = /\b(?:your|the)\s+(?:new\s+)?((?:[A-Z][\w&'’.-]*\s+){0,4}[A-Z][\w&'’.-]*)\s+(?:Credit\s+)?Card\b/.exec(clean(subject) + ' ' + clean(body));
	if (named && !/^(New|Credit|Card|Account)$/i.test(named[1])) return `${named[1].replace(/^New\s+/i, '')} Card`;
	return `${issuer} card`;
}

export function parseBankEmail(email: BankEmail, cards: CardOption[]): ParsedEvent | null {
	const issuer = issuerFor(email.from);
	if (!issuer || marketing.test(email.subject)) return null;
	const opening = clean(email.text).slice(0, 1500);
	const haystack = `${clean(email.subject)}. ${opening}`;
	const rule = rules.find((candidate) => candidate.pattern.test(clean(email.subject))) ?? rules.find((candidate) => candidate.pattern.test(haystack));
	if (!rule) return null;
	const date = (rule.type === 'fee' && feeDate(haystack)) || localDay(email.date);
	const subject = clean(email.subject).slice(0, 120);
	return {
		type: rule.type,
		card: findCard(email.subject, email.text.slice(0, 4000), issuer, cards),
		date,
		note: `Email from ${issuer}: “${subject}”`,
		issuer
	};
}
