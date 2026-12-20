// Run with `npm test`. Synthetic emails modelled on common issuer wording; add real (redacted) cases here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { issuerFor, localDay, parseBankEmail, type CardOption } from './rules.ts';

const cards: CardOption[] = [
	{ name: 'Chase Sapphire Preferred', issuer: 'Chase' },
	{ name: 'Chase Sapphire Reserve', issuer: 'Chase' },
	{ name: 'Chase Freedom Unlimited', issuer: 'Chase' },
	{ name: 'Capital One Venture X', issuer: 'Capital One' },
	{ name: 'Capital One Venture', issuer: 'Capital One' },
	{ name: 'American Express Gold', issuer: 'American Express' },
	{ name: 'The Platinum Card', issuer: 'American Express' },
	{ name: 'Citi Strata Premier', issuer: 'Citi' }
];
const date = new Date('2026-12-18T15:00:00Z');
const parse = (from: string, subject: string, text = '') => parseBankEmail({ from, subject, text, date }, cards);

test('recognises issuers by sender domain, including subdomains', () => {
	assert.equal(issuerFor('no-reply@alertsp.chase.com'), 'Chase');
	assert.equal(issuerFor('AmericanExpress@welcome.americanexpress.com'), 'American Express');
	assert.equal(issuerFor('capitalone@notification.capitalone.com'), 'Capital One');
	assert.equal(issuerFor('someone@notchase.com'), null);
	assert.equal(issuerFor('friend@gmail.com'), null);
});

test('applications, approvals, denials', () => {
	assert.deepEqual(parse('no-reply@chase.com', 'We received your application', 'Thanks for applying for the Chase Sapphire Preferred card.'), {
		type: 'applied',
		card: 'Chase Sapphire Preferred',
		date: '2026-12-18',
		note: 'Email from Chase: “We received your application”',
		issuer: 'Chase'
	});
	assert.equal(parse('no-reply@chase.com', 'Congratulations! Your Sapphire Reserve card is approved')?.type, 'approved');
	assert.equal(parse('no-reply@chase.com', 'Congratulations! Your Sapphire Reserve card is approved')?.card, 'Chase Sapphire Reserve');
	assert.equal(parse('x@welcome.americanexpress.com', 'Welcome to your new Gold Card')?.card, 'American Express Gold');
	assert.equal(parse('x@capitalone.com', 'Your new card is on its way', 'Your Venture X card will arrive in 7-10 days.')?.card, 'Capital One Venture X');
	assert.equal(parse('x@citi.com', 'An update on your application', 'Unfortunately, we are unable to approve your request at this time.')?.type, 'denied');
	assert.equal(parse('x@citi.com', 'Application status', 'We need more time to review your application.')?.type, 'applied');
});

test('bonuses and fees', () => {
	assert.equal(parse('x@chase.com', 'Your bonus points have been added', 'Your welcome bonus of 75,000 points has been posted.')?.type, 'bonus');
	const fee = parse('x@americanexpress.com', 'Your annual fee is coming up', 'Your $325 annual membership fee will be billed on January 21, 2027.');
	assert.equal(fee?.type, 'fee');
	assert.equal(fee?.date, '2027-01-21');
	assert.equal(parse('x@citi.com', 'Reminder', 'The annual fee for your card will post on 2/3/27.')?.date, '2027-02-03');
});

test('ignores marketing, non-banks, and unrelated account emails', () => {
	assert.equal(parse('offers@chase.com', "You're pre-approved for Sapphire Preferred"), null);
	assert.equal(parse('offers@capitalone.com', 'Apply now: earn up to 75,000 miles'), null);
	assert.equal(parse('friend@gmail.com', 'We received your application'), null);
	assert.equal(parse('x@chase.com', 'Your statement is ready', 'Your monthly statement is available online.'), null);
});

test('unknown cards fall back to the name in the email, then the issuer', () => {
	assert.equal(parse('x@americanexpress.com', 'Welcome to your new Delta SkyMiles Gold Card')?.card, 'Delta SkyMiles Gold Card');
	assert.equal(parse('x@usbank.com', 'We received your application')?.card, 'U.S. Bank card');
});

test('uses the Central Time day of the email', () => {
	assert.equal(localDay(new Date('2026-12-19T03:30:00Z')), '2026-12-18');
});
