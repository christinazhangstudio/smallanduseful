// How each rewards currency can be used, split into cash back, airlines, hotels, and everything else.
// Static reference data, checked by hand against each bank's own documents: update `pointsCheckedOn`
// whenever you re-check.
//
// Every fact cites the bank's canonical source (rewards program agreement or terms, official transfer
// partner page, or the bank's own points-value tool) by number: `cite: [1]` points at `sources[0]`.
// `unconfirmed: true` marks facts the bank doesn't publish publicly (e.g. rules only shown after sign-in);
// they're kept only where useful and clearly labelled. `na: true` marks a line that doesn't apply.

export const pointsCheckedOn = '2026-12-06';

export type Part = { text: string; cite?: number[]; unconfirmed?: boolean };
export type Line = { parts: Part[]; na?: boolean };
export type Source = { label: string; url: string };

export type PointsProgram = {
	currency: string;
	/** Banks whose logos represent this row (see $lib/bank-logos). Empty shows a travel icon instead. */
	issuers: string[];
	cards: string;
	cashBack: Line;
	airlines: Line;
	hotels: Line;
	misc: Line;
	sources: Source[];
};

const fact = (text: string, ...cite: number[]): Part => ({ text, cite });
const unconfirmed = (text: string): Part => ({ text, unconfirmed: true });
const line = (...parts: Part[]): Line => ({ parts });
const notApplicable = (reason: string, ...cite: number[]): Line => ({ parts: [{ text: reason, cite }], na: true });

export const pointsPrograms: PointsProgram[] = [
	{
		currency: 'Chase Ultimate Rewards points',
		issuers: ['Chase'],
		cards: 'Sapphire Preferred, Sapphire Reserve, Freedom Unlimited, Freedom Flex, Ink Business Preferred / Cash / Unlimited',
		cashBack: line(fact('1¢ per point as a statement credit or a deposit to a Chase account.', 1)),
		airlines: line(
			fact('1¢ on flights in Chase Travel; Points Boost raises that up to 2x on select airlines with Sapphire Reserve.', 1, 4),
			fact(
				'Transfers to 10 airline programs: Aer Lingus, Air Canada Aeroplan, British Airways, Flying Blue, Iberia, JetBlue, Singapore KrisFlyer, Southwest, United, and Virgin Atlantic, in 1,000-point increments.',
				2
			)
		),
		hotels: line(
			fact('1¢ in Chase Travel; Points Boost up to 2x on top-booked hotels, including The Edit, with Sapphire Reserve.', 1, 4),
			fact('Transfers to IHG One Rewards, Marriott Bonvoy, World of Hyatt, and Wyndham Rewards;', 2),
			fact('World of Hyatt is 4:3 on Ink Business Preferred from Oct 1, 2026.', 5)
		),
		misc: line(
			fact('Gift cards at 1¢.', 1),
			fact('Transfers need Sapphire Preferred, Sapphire Reserve, or Ink Business Preferred;', 2),
			fact('Freedom cards’ agreement offers no transfers, but their points can be combined into an eligible card.', 3),
			fact('Pay with Points at checkout: 0.8¢.', 6)
		),
		sources: [
			{ label: 'Sapphire Reserve Rewards Program Agreement (PDF)', url: 'https://www.chase.com/sapphirereserve/rewardsagreement' },
			{ label: 'Chase: How to transfer Ultimate Rewards points', url: 'https://www.chase.com/personal/credit-cards/education/basics/how-to-transfer-chase-ultimate-rewards-points' },
			{ label: 'Freedom Unlimited Rewards Program Agreement (PDF)', url: 'https://static.chasecdn.com/content/dam/card/rulesregulations/en/RPA0509_Web.pdf' },
			{ label: 'Sapphire Reserve card page (Points Boost)', url: 'https://creditcards.chase.com/rewards-credit-cards/sapphire/reserve' },
			{ label: 'Ink Business Preferred card page (Hyatt rate)', url: 'https://creditcards.chase.com/business-credit-cards/ink/business-preferred' },
			{ label: 'Freedom Unlimited card page (Pay with Points)', url: 'https://creditcards.chase.com/cash-back-credit-cards/freedom/unlimited' }
		]
	},
	{
		currency: 'Capital One miles',
		issuers: ['Capital One'],
		cards: 'Venture, Venture X',
		cashBack: line(fact('Statement credit or check;', 1), unconfirmed('Capital One shows the rate only after sign-in (widely reported as 0.5¢).')),
		airlines: line(
			fact('Book in Capital One Travel, or cover airline purchases made in the last 90 days.', 1),
			fact(
				'Transfers 1:1 to Aeromexico, Aeroplan, Avianca LifeMiles, British Airways, Cathay, Etihad, Finnair, Flying Blue, Qantas, Qatar, Singapore, TAP, Turkish, and Virgin Red; 2:1.5 to Copa, Emirates, EVA Air, and JAL; 5:3 to JetBlue.',
				2
			)
		),
		hotels: line(
			fact('Book in Capital One Travel, or cover hotel purchases made in the last 90 days.', 1),
			fact('Transfers 1:1 to Choice Privileges and Wyndham Rewards, 1:2 to I Prefer, and 2:1 to Accor Live Limitless.', 2)
		),
		misc: line(
			fact('Gift cards, Amazon.com and PayPal checkout, and Capital One Entertainment tickets.', 1),
			fact('Transfers need a Capital One travel or business rewards card, at least 1,000 miles, and a matching name on the loyalty account.', 2)
		),
		sources: [
			{ label: 'Capital One: Ways to redeem Venture miles', url: 'https://www.capitalone.com/learn-grow/money-management/ways-to-redeem-venture-miles/' },
			{ label: 'Capital One: Miles transfer partners and ratios', url: 'https://www.capitalone.com/learn-grow/money-management/venture-miles-transfer-partnerships/' }
		]
	},
	{
		currency: 'Wells Fargo Rewards points',
		issuers: ['Wells Fargo'],
		cards: 'Autograph, Autograph Journey',
		cashBack: line(fact('$0.01 per point as a credit to your account.', 2)),
		airlines: line(
			fact('Transfers to participating airline programs: 1 point = 1 mile unless stated otherwise, minimum 1 point, and final once sent. Wells Fargo lists current partners after sign-in.', 1)
		),
		hotels: line(fact('Any hotel program on the Points Transfer page follows the same rule: 1 point = 1 hotel point unless stated otherwise.', 1)),
		misc: line(fact('Transfers work on any Wells Fargo card that earns points, including the no-fee Autograph.', 1, 2)),
		sources: [
			{ label: 'Wells Fargo Rewards Terms and Autograph Addendum', url: 'https://consumercard.wellsfargorewards.com/#/tnc' },
			{ label: 'Autograph card page', url: 'https://creditcards.wellsfargo.com/autograph-visa-credit-card/' }
		]
	},
	{
		currency: 'U.S. Bank Altitude points',
		issuers: ['U.S. Bank'],
		cards: 'Altitude Connect, Altitude Go',
		cashBack: line(fact('Full value as a deposit to a U.S. Bank account; statement credits, gift cards, and merchandise may be worth less.', 1)),
		airlines: line(
			fact('Book flights in the U.S. Bank Travel Center at full value ($6.99 domestic / $10.99 international fee per ticket booked online).', 1),
			fact('No airline transfers: points only move between Altitude Connect and Altitude Go accounts, up to 20,000 a year.', 1)
		),
		hotels: line(fact('Book hotels in the Travel Center at full value, paid entirely with points or entirely with the card. No hotel transfers.', 1)),
		misc: line(fact('Real-Time Rewards: reply to a text to cover a recent purchase with points.', 1)),
		sources: [{ label: 'Altitude Connect Rewards Program Rules', url: 'https://rewards.usbank.com/benefits/card/AltitudeConnectBenefits/program-rules' }]
	},
	{
		currency: 'American Express Membership Rewards points',
		issuers: ['American Express'],
		cards: 'Gold, Platinum (check by hand)',
		cashBack: line(fact('0.6¢ as a statement credit (10,000 points = $60).', 1)),
		airlines: line(
			fact('1¢ on flights through Amex Travel.', 1),
			fact(
				'16 airline partners, mostly 1,000 : 1,000; Aeromexico 1,000 : 1,600, Cathay and Emirates 1,000 : 800, JetBlue 250 : 200.',
				2
			),
			fact('U.S. airlines add a $0.0006 per point fee, up to $99.', 3)
		),
		hotels: line(
			fact('1¢ on Fine Hotels + Resorts and 0.7¢ on other prepaid hotels through Amex Travel.', 1),
			fact('Transfers to Hilton (1:2), Marriott and Choice (1:1), and The Leading Hotels of the World (1,000 : 250).', 2)
		),
		misc: line(fact('Pay with Points at checkout (Amazon, PayPal, Best Buy and others): 0.7¢.', 1)),
		sources: [
			{ label: 'Amex points value calculator (shown for the Platinum Card)', url: 'https://global.americanexpress.com/rewards/calculator' },
			{ label: 'Amex transfer partners and ratios', url: 'https://global.americanexpress.com/rewards/transfer' },
			{ label: 'Membership Rewards Terms, Sept 2026 (PDF)', url: 'https://www.americanexpress.com/content/dam/amex/us/rewards/membership-rewards/mr-terms-conditions-september-2026.pdf' }
		]
	},
	{
		currency: 'Citi ThankYou points',
		issuers: ['Citi'],
		cards: 'Strata Premier, Double Cash (check by hand)',
		cashBack: line(fact('0.75¢ on Strata Premier and 1¢ on Double Cash, as a statement credit, deposit, or check.', 1)),
		airlines: line(
			fact('1¢ on travel booked through Citi.', 1),
			fact('Transfers to American Airlines, JetBlue, Virgin Atlantic, Cathay, EVA Air and others; minimum 1,000 points.', 2),
			unconfirmed('Citi doesn’t publish its ratios outside sign-in; Double Cash alone is reported to transfer at a lower rate.')
		),
		hotels: line(fact('1¢ on travel booked through Citi.', 1), fact('Transfers to Choice Hotels and The Leading Hotels of the World.', 2)),
		misc: line(fact('Gift cards at 1¢; Shop with Points at 0.8¢; Pay with Points at 0.8¢ on Strata Premier.', 1)),
		sources: [
			{ label: 'Citi “Points to Dollars” value tool', url: 'https://www.thankyou.com/pointsTransparency.htm' },
			{ label: 'Strata Premier card page', url: 'https://www.citi.com/credit-cards/citi-strata-premier-credit-card' }
		]
	},
	{
		currency: 'Bank of America points',
		issuers: ['Bank of America'],
		cards: 'Travel Rewards (check by hand)',
		cashBack: line(unconfirmed('0.6¢.')),
		airlines: line(unconfirmed('1¢ as a statement credit against airfare charged to the card. No transfer partners.')),
		hotels: line(unconfirmed('1¢ as a statement credit against hotel stays charged to the card. No transfer partners.')),
		misc: line(unconfirmed('The same 1¢ credit also covers dining purchases.')),
		sources: [{ label: 'Travel Rewards card page (rules are provided with the card, not published)', url: 'https://www.bankofamerica.com/credit-cards/products/travel-rewards-credit-card/' }]
	},
	{
		currency: 'Cash back',
		issuers: ['Capital One', 'Discover', 'Wells Fargo', 'U.S. Bank', 'American Express', 'Bank of America'],
		cards: 'Capital One Savor, Discover it, Wells Fargo Active Cash, U.S. Bank Cash+, Blue Cash Preferred, Customized Cash',
		cashBack: line(fact('1¢: it’s already dollars, paid as an account credit or check.', 1)),
		airlines: notApplicable('Not applicable: cash isn’t tied to airlines; spend it on any flight.'),
		hotels: notApplicable('Not applicable: cash isn’t tied to hotels; spend it on any stay.'),
		misc: line(fact('Credits lower your balance but don’t count toward the minimum payment.', 1, 2)),
		sources: [
			{ label: 'Discover cash rewards terms (Capital One)', url: 'https://ecm.capitalone.com/Messaging/pages/CARD/DFS/1478_WEB_11_en-us.html' },
			{ label: 'Savor card page', url: 'https://www.capitalone.com/credit-cards/savor/' }
		]
	},
	{
		currency: 'Airline and hotel points',
		issuers: [],
		cards: 'United Explorer (United miles), Southwest Plus (Rapid Rewards), IHG Premier (IHG points)',
		cashBack: notApplicable('Not available: these programs don’t cash out.'),
		airlines: line({ text: 'United miles and Southwest points book flights with that airline; award prices vary by date and demand.' }),
		hotels: line({ text: 'IHG points book IHG hotel stays; award prices vary by date and demand.' }),
		misc: notApplicable('Not applicable: the points live in the airline or hotel program, not with a bank.'),
		sources: [
			{ label: 'Southwest Rapid Rewards rules', url: 'https://support.southwest.com/helpcenter/s/article/rapid-rewards-rules-and-regulations' },
			{ label: 'United Explorer card page', url: 'https://creditcards.chase.com/travel-credit-cards/united/united-explorer' }
		]
	}
];
