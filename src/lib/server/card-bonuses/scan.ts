// Network side of a bonus check: polite fetching (robots.txt, one request at a time, honest user agent),
// then deterministic parsing. No database or framework imports so it can be exercised directly.

import type { CardResult, FeedScan } from '../../card-bonuses.ts';
import { autoCards, newsFeed, type AutoCard } from './cards.ts';
import { findOffer } from './extract.ts';
import { parseFeed } from './feed.ts';
import { isAllowed, parseRobots } from './robots.ts';

export const USER_AGENT = 'smallanduseful-bonus-check/1.0 (+https://smallanduseful.lystic.dev/card-bonuses)';
const ROBOTS_TOKEN = 'smallanduseful-bonus-check';
const MAX_BYTES = 8 * 1024 * 1024;
const TIMEOUT_MS = 25_000;
const PAUSE_MS = 1_500;

class Blocked extends Error {}

async function readCapped(response: Response): Promise<string> {
	const reader = response.body?.getReader();
	if (!reader) return '';
	const chunks: Uint8Array[] = [];
	let size = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		size += value.byteLength;
		if (size > MAX_BYTES) {
			await reader.cancel();
			throw new Error('Page is unexpectedly large');
		}
		chunks.push(value);
	}
	return new TextDecoder().decode(Buffer.concat(chunks));
}

const robotsCache = new Map<string, Promise<ReturnType<typeof parseRobots>>>();

function robotsFor(origin: string) {
	let rules = robotsCache.get(origin);
	if (!rules) {
		rules = fetch(origin + '/robots.txt', { headers: { 'user-agent': USER_AGENT }, signal: AbortSignal.timeout(TIMEOUT_MS) })
			.then(async (response) => (response.ok ? parseRobots(await readCapped(response), ROBOTS_TOKEN) : []))
			.catch(() => []);
		robotsCache.set(origin, rules);
	}
	return rules;
}

async function fetchText(url: string): Promise<string> {
	const target = new URL(url);
	if (!isAllowed(await robotsFor(target.origin), target.pathname + target.search)) {
		throw new Blocked("The site's robots.txt asks automated tools not to read this page");
	}
	const response = await fetch(target, {
		headers: { 'user-agent': USER_AGENT, accept: 'text/html,application/xhtml+xml,application/rss+xml;q=0.9,*/*;q=0.8' },
		redirect: 'follow',
		signal: AbortSignal.timeout(TIMEOUT_MS)
	});
	if (response.status === 401 || response.status === 403 || response.status === 429) {
		throw new Blocked(`The site declined the request (HTTP ${response.status})`);
	}
	if (!response.ok) throw new Error(`HTTP ${response.status}`);
	return readCapped(response);
}

const describe = (cause: unknown) =>
	cause instanceof Error ? (cause.name === 'TimeoutError' ? 'The site took too long to respond' : cause.message) : 'Unknown error';

export async function scanCard(card: AutoCard): Promise<CardResult> {
	const base = { id: card.id, name: card.name, issuer: card.issuer, url: card.url };
	try {
		const offer = findOffer(await fetchText(card.url), card);
		return offer
			? { ...base, status: 'ok', offer }
			: { ...base, status: 'not-found', offer: null, detail: 'No sign-up offer matching the expected format was found on the page' };
	} catch (cause) {
		return { ...base, status: cause instanceof Blocked ? 'blocked' : 'error', offer: null, detail: describe(cause) };
	}
}

export async function scanFeed(now = new Date()): Promise<FeedScan> {
	const since = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
	try {
		return { status: 'ok', source: newsFeed.name, ...parseFeed(await fetchText(newsFeed.url), since) };
	} catch (cause) {
		return { status: cause instanceof Blocked ? 'blocked' : 'error', source: newsFeed.name, items: [], roundup: null, detail: describe(cause) };
	}
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Reads every card page one at a time with a short pause between requests, then the news feed. */
export async function scanAll(cards: AutoCard[] = autoCards): Promise<{ cards: CardResult[]; feed: FeedScan }> {
	robotsCache.clear();
	const results: CardResult[] = [];
	for (const [index, card] of cards.entries()) {
		if (index) await pause(PAUSE_MS);
		results.push(await scanCard(card));
	}
	return { cards: results, feed: await scanFeed() };
}
