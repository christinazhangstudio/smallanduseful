// Run with `npm test`. Pure pattern tests: no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findOffer, type OfferRules } from './extract.ts';

const page = (...paragraphs: string[]) => `<html><body>${paragraphs.map((text) => `<p>${text}</p>`).join('')}</body></html>`;

function expectOffer(text: string, rules: OfferRules, expected: { amount: number; spend: number | null; count?: number; per?: 'months' | 'days' }) {
	const offer = findOffer(page(text), rules);
	assert.ok(offer, `no offer found in: ${text}`);
	assert.equal(offer.amount, expected.amount, text);
	assert.equal(offer.unit, rules.unit, text);
	assert.equal(offer.spend, expected.spend, text);
	if (expected.count) assert.deepEqual(offer.window, { count: expected.count, unit: expected.per ?? 'months' }, text);
}

const points: OfferRules = { unit: 'points' };
const miles: OfferRules = { unit: 'miles' };
const cash: OfferRules = { unit: 'cash' };

test('reads the wordings banks use today', () => {
	expectOffer('Earn 75,000 points after you spend $5,000 on purchases in the first 3 months from account opening.', points, { amount: 75000, spend: 5000, count: 3 });
	expectOffer('Earn a $200 bonus after you spend $500 on purchases in the first 3 months.', cash, { amount: 200, spend: 500, count: 3 });
	expectOffer('Earn 20,000 points if you spend $1,000 in the first 90 days.', points, { amount: 20000, spend: 1000, count: 90, per: 'days' });
	expectOffer('Earn a one-time $200 cash bonus once you spend $500 on purchases within the first 3 months.', cash, { amount: 200, spend: 500, count: 3 });
	expectOffer('New Cardmember Bonus – 75,000 Points: To qualify, you must make $5,000 in purchases during the first 3 months.', points, { amount: 75000, spend: 5000, count: 3 });
});

test('reads wider wordings', () => {
	expectOffer('Receive 60k bonus points after you spend $4,000 within 3 months of account opening.', points, { amount: 60000, spend: 4000, count: 3 });
	expectOffer("You'll earn a 50,000-point bonus when you spend $3,000 in your first three months.", points, { amount: 50000, spend: 3000, count: 3 });
	expectOffer('Get a bonus of $250 after $1,500 in purchases in the first 90 days.', cash, { amount: 250, spend: 1500, count: 90, per: 'days' });
	expectOffer('Unlock 100,000 miles after making $6,000 in eligible purchases within 6 months of opening.', miles, { amount: 100000, spend: 6000, count: 6 });
	expectOffer('Earn up to 80,000 bonus miles when you spend $3,000 on purchases in the first 6 months.', miles, { amount: 80000, spend: 3000, count: 6 });
	expectOffer('Earn $750 cash back after you spend $6,000 on purchases 3 months from account opening.', cash, { amount: 750, spend: 6000, count: 3 });
	expectOffer('Score a $300 statement credit if you charge $2,000 to your card in the first 120 days.', cash, { amount: 300, spend: 2000, count: 120, per: 'days' });
});

test('ignores perks, wrong currencies, and cross-sell banners', () => {
	assert.equal(findOffer(page('Earn up to $10 in statement credits each month after you spend $50 at participating restaurants.'), cash), null);
	assert.equal(findOffer(page('Earn 80,000 bonus miles after you spend $3,000 in purchases in your first 3 months.'), points), null);
	const offer = findOffer(
		page(
			'Chase Sapphire Reserve Credit Card Earn 100,000 bonus points after you spend $6,000 on purchases in the first 3 months.',
			'Earn 75,000 points after you spend $5,000 on purchases in the first 3 months.'
		),
		{ unit: 'points', avoid: ['Sapphire Reserve'] }
	);
	assert.equal(offer?.amount, 75000);
});

test('does not join two sentences into one offer', () => {
	assert.equal(findOffer(page('Earn 60,000 points. Separately, spend $4,000 within 3 months to unlock a free night.'), points), null);
});

test('prefers visible text over script data unless enabled', () => {
	const html =
		'<p>Earn a $200 bonus after you spend $500 on purchases in the first 3 months.</p>' +
		'<script>{"offer":"Earn a $750 bonus after you spend $6,000 on purchases in the first 3 months."}</script>';
	assert.equal(findOffer(html, cash)?.amount, 200);
	assert.equal(findOffer('<script>{"t":"Earn 75,000 bonus miles once you spend $4,000 within the first 3 months."}</script>', miles), null);
	assert.equal(findOffer('<script>{"t":"Earn 75,000 bonus miles once you spend $4,000 within the first 3 months."}</script>', { ...miles, scripts: true })?.amount, 75000);
});
