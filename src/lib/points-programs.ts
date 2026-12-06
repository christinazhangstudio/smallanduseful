// How each rewards currency can be used, split into cash back, airlines, hotels, and everything else.
// Static reference data: update by hand and bump `pointsCheckedOn`.
//
// A line is made of parts so confirmed and unconfirmed facts can sit side by side. Parts marked
// `reported: true` come from credit card news coverage and were NOT visible on the bank's public card page
// when last checked; everything else was confirmed on the linked official page. `na: true` marks a line
// that doesn't apply, with a short reason why.

export const pointsCheckedOn = '2026-12-06';

export type Part = { text: string; reported?: boolean };
export type Line = { parts: Part[]; na?: boolean };

export type PointsProgram = {
	currency: string;
	/** Banks whose logos represent this row (see $lib/bank-logos). Empty shows a travel icon instead. */
	issuers: string[];
	cards: string;
	cashBack: Line;
	airlines: Line;
	hotels: Line;
	misc: Line;
	source: { label: string; url: string };
};

const confirmed = (text: string): Part => ({ text });
const reported = (text: string): Part => ({ text, reported: true });
const line = (...parts: Part[]): Line => ({ parts });
const notApplicable = (reason: string): Line => ({ parts: [{ text: reason }], na: true });

export const pointsPrograms: PointsProgram[] = [
	{
		currency: 'Chase Ultimate Rewards points',
		issuers: ['Chase'],
		cards: 'Sapphire Preferred, Sapphire Reserve, Freedom Unlimited, Freedom Flex, Ink Business Preferred / Cash / Unlimited',
		cashBack: line(reported('1¢ as a statement credit or deposit.')),
		airlines: line(
			confirmed('1¢ on flights in Chase Travel; Points Boost up to 1.5x, or 2x with Reserve, on select airlines.'),
			confirmed('Transfers to airline programs such as Aer Lingus, Air Canada Aeroplan, and British Airways, mostly 1:1.')
		),
		hotels: line(
			confirmed('1¢ in Chase Travel; Points Boost up to 2x on top-booked hotels with Reserve.'),
			confirmed('Transfers to hotel programs; World of Hyatt is 4:3 on Ink Preferred from Oct 1, 2026.')
		),
		misc: line(
			confirmed('Pay with Points at checkout: 0.8¢.'),
			confirmed('Transfers need Sapphire Preferred, Sapphire Reserve, or Ink Preferred; Freedom and Ink Cash/Unlimited “cash” bonuses are paid as points.')
		),
		source: { label: 'Sapphire Reserve page', url: 'https://creditcards.chase.com/rewards-credit-cards/sapphire/reserve' }
	},
	{
		currency: 'Capital One miles',
		issuers: ['Capital One'],
		cards: 'Venture, Venture X',
		cashBack: line(reported('0.5¢.')),
		airlines: line(
			reported('1¢ on flights in Capital One Travel, or against past travel purchases.'),
			confirmed('Transfers to airline programs (part of 15+ travel loyalty programs),'),
			reported('most 1:1.')
		),
		hotels: line(reported('1¢ in Capital One Travel; transfers to a few hotel programs such as Wyndham and Choice.')),
		misc: line(reported('Gift cards and shopping, usually worth less than 1¢.')),
		source: { label: 'Venture X page', url: 'https://www.capitalone.com/credit-cards/venture-x/' }
	},
	{
		currency: 'Wells Fargo Rewards points',
		issuers: ['Wells Fargo'],
		cards: 'Autograph, Autograph Journey',
		cashBack: line(confirmed('1¢ as a statement credit or deposit.')),
		airlines: line(confirmed('Transfers to select airline programs, in any amount;'), reported('about 8 airlines, 1:1. 1¢ booking through Wells Fargo.')),
		hotels: line(reported('Transfers to Choice Privileges (1:2). 1¢ booking through Wells Fargo.')),
		misc: line(confirmed('Transfers work on both cards, including the no-fee Autograph.')),
		source: { label: 'Autograph page', url: 'https://creditcards.wellsfargo.com/autograph-visa-credit-card/' }
	},
	{
		currency: 'U.S. Bank Altitude points',
		issuers: ['U.S. Bank'],
		cards: 'Altitude Connect, Altitude Go',
		cashBack: line(reported('Up to 1¢ as a deposit to a U.S. Bank account; statement credits may be worth less.')),
		airlines: line(reported('1¢ booking through U.S. Bank. No airline transfers: U.S. Bank transfers cover other cards.')),
		hotels: line(reported('1¢ booking through U.S. Bank. No hotel transfers on these cards.')),
		misc: line(reported('Real-Time Rewards: 1¢ against eligible purchases right after you make them.')),
		source: { label: 'Altitude Connect page', url: 'https://www.usbank.com/credit-cards/altitude-connect-visa-signature-credit-card.html' }
	},
	{
		currency: 'American Express Membership Rewards points',
		issuers: ['American Express'],
		cards: 'Gold, Platinum (check by hand)',
		cashBack: line(reported('0.6¢ as a statement credit.')),
		airlines: line(
			reported('1¢ on flights through Amex Travel.'),
			confirmed('Transfers to airline partners (part of 20 airline and hotel partners);'),
			reported('most 1:1, small fee for U.S. airlines.')
		),
		hotels: line(reported('About 0.7¢ on prepaid hotels through Amex Travel; transfers to Hilton (1:2) and Marriott (1:1).')),
		misc: line(reported('Pay with Points at checkout (e.g. Amazon): about 0.7¢.')),
		source: { label: 'Gold Card page', url: 'https://www.americanexpress.com/us/credit-cards/card/gold-card/' }
	},
	{
		currency: 'Citi ThankYou points',
		issuers: ['Citi'],
		cards: 'Strata Premier, Double Cash (check by hand)',
		cashBack: line(reported('1¢ on Double Cash; about 0.75¢ on Strata Premier.')),
		airlines: line(
			confirmed('Transfers to American Airlines, JetBlue, Virgin Atlantic, Cathay, EVA Air and others;'),
			reported('full 1:1 needs Strata Premier. 1¢ on flights in Citi Travel.')
		),
		hotels: line(confirmed('Transfers to Choice Hotels and The Leading Hotels of the World.'), reported('1¢ in Citi Travel.')),
		misc: line(confirmed('Shop with points at partner retailers;'), reported('gift cards at about 1¢.')),
		source: { label: 'Strata Premier page', url: 'https://www.citi.com/credit-cards/citi-strata-premier-credit-card' }
	},
	{
		currency: 'Bank of America points',
		issuers: ['Bank of America'],
		cards: 'Travel Rewards (check by hand)',
		cashBack: line(reported('0.6¢.')),
		airlines: line(reported('1¢ as a statement credit against airfare already charged to the card. No transfer partners.')),
		hotels: line(reported('1¢ as a statement credit against hotel stays charged to the card. No transfer partners.')),
		misc: line(reported('The same 1¢ credit also covers dining purchases.')),
		source: { label: 'Travel Rewards page', url: 'https://www.bankofamerica.com/credit-cards/products/travel-rewards-credit-card/' }
	},
	{
		currency: 'Cash back',
		issuers: ['Capital One', 'Discover', 'Wells Fargo', 'U.S. Bank', 'American Express', 'Bank of America'],
		cards: 'Capital One Savor, Discover it, Wells Fargo Active Cash, U.S. Bank Cash+, Blue Cash Preferred, Customized Cash',
		cashBack: line(confirmed('1¢: it’s already dollars, as a statement credit or deposit.')),
		airlines: notApplicable('Not applicable: cash isn’t tied to airlines; spend it on any flight.'),
		hotels: notApplicable('Not applicable: cash isn’t tied to hotels; spend it on any stay.'),
		misc: line(reported('Capital One cash can be moved into a Venture account as miles, which then transfer.')),
		source: { label: 'Savor page', url: 'https://www.capitalone.com/credit-cards/savor/' }
	},
	{
		currency: 'Airline and hotel points',
		issuers: [],
		cards: 'United Explorer (United miles), Southwest Plus (Rapid Rewards), IHG Premier (IHG points)',
		cashBack: notApplicable('Not available: these programs don’t cash out.'),
		airlines: line(confirmed('United miles and Southwest points book flights with that airline; award prices vary by date and demand.')),
		hotels: line(confirmed('IHG points book IHG hotel stays; award prices vary by date and demand.')),
		misc: line(reported('Merchandise and gift cards, usually poor value.')),
		source: { label: 'United Explorer page', url: 'https://creditcards.chase.com/travel-credit-cards/united/united-explorer' }
	}
];
