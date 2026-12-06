// Picks credit card sign-up bonus posts out of an RSS feed using title patterns only.

import type { FeedResult, NewsItem, Unit } from '../../card-bonuses.ts';
import { decodeEntities } from './extract.ts';

const tag = (xml: string, name: string) => {
	const match = new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'i').exec(xml);
	if (!match) return '';
	return decodeEntities(match[1].replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, '$1')).trim();
};

const skip = /shopping portal|rakuten|shopback|referral bonus|checking|savings|brokerage|\b529\b|should i apply|gift ?card/i;
const cardLike = /\bcards?\b|visa|mastercard|signature|amex|american express|chase|citi|capital one|discover|wells fargo|barclays|u\.?s\.? bank|synchrony|signup bonus/i;
const roundup = /best current credit card sign[- ]?up bonuses/i;

function bonusOf(title: string): { amount: number; unit: Unit } | null {
	const points = [...title.matchAll(/(\d{1,3}(?:,\d{3})+)(?:\s*[-–]\s*(\d{1,3}(?:,\d{3})+))?\s+(points|miles)\b/gi)];
	if (points.length) {
		const best = Math.max(...points.flatMap((match) => [match[1], match[2]].filter(Boolean).map((value) => Number(value.replace(/,/g, '')))));
		return { amount: best, unit: /miles/i.test(points[0][3]) ? 'miles' : 'points' };
	}
	const cash = /\$(\d{2,3}(?:,\d{3})*|\d{2,5})\s+(?:signup\s+|sign-up\s+|cash\s+)?bonus/i.exec(title);
	return cash ? { amount: Number(cash[1].replace(/,/g, '')), unit: 'cash' } : null;
}

export function parseFeed(xml: string, since: Date): FeedResult {
	const result: FeedResult = { items: [], roundup: null };
	for (const [, item] of xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)) {
		const title = tag(item, 'title');
		const link = tag(item, 'link');
		const published = new Date(tag(item, 'pubDate'));
		if (!title || !/^https:\/\//.test(link) || Number.isNaN(published.getTime())) continue;
		if (roundup.test(title)) {
			result.roundup ??= { title, link };
			continue;
		}
		if (published < since || /^\s*\[expired\]/i.test(title) || skip.test(title) || !cardLike.test(title)) continue;
		const bonus = bonusOf(title);
		if (!bonus) continue;
		const labels = [...title.matchAll(/^\s*(?:\[([^\]]{1,24})\]|\(([^)]{1,24})\))/g)].map((match) => match[1] ?? match[2]);
		result.items.push({
			title: title.replace(/^\s*(?:\[[^\]]{1,24}\]|\([^)]{1,24}\))\s*/, ''),
			link,
			published: published.toISOString(),
			amount: bonus.amount,
			unit: bonus.unit,
			labels
		});
	}
	return result;
}
