// How each rewards currency converts when redeemed. Static reference data: update by hand.
//
// Values marked `reported: true` come from credit card news coverage and were NOT visible on the bank's
// public card page when last checked; everything else was confirmed on the linked official page.

export const pointsCheckedOn = '2026-12-06';

export type Cell = { text: string; reported?: boolean };

export type PointsProgram = {
	currency: string;
	/** Banks whose logos represent this row (see $lib/bank-logos). Empty shows a travel icon instead. */
	issuers: string[];
	cards: string;
	cash: Cell;
	travel: Cell;
	transfers: Cell;
	note?: Cell;
	source: { label: string; url: string };
};

export const pointsPrograms: PointsProgram[] = [
	{
		currency: 'Chase Ultimate Rewards points',
		issuers: ['Chase'],
		cards: 'Sapphire Preferred, Sapphire Reserve, Freedom Unlimited, Freedom Flex, Ink Business Preferred / Cash / Unlimited',
		cash: { text: '1¢ (statement credit or deposit)', reported: true },
		travel: { text: '1¢ in Chase Travel; Points Boost up to 1.5x or 2x (Reserve) on select flights and hotels' },
		transfers: {
			text: 'Yes, to airline and hotel programs, mostly 1:1. Needs Sapphire Preferred, Sapphire Reserve, or Ink Preferred. Hyatt is 4:3 on Ink Preferred from Oct 1, 2026'
		},
		note: { text: 'Freedom and Ink Cash/Unlimited “cash” bonuses are paid as points. Pay with Points at checkout: 0.8¢' },
		source: { label: 'Sapphire Reserve page', url: 'https://creditcards.chase.com/rewards-credit-cards/sapphire/reserve' }
	},
	{
		currency: 'Capital One miles',
		issuers: ['Capital One'],
		cards: 'Venture, Venture X',
		cash: { text: '0.5¢', reported: true },
		travel: { text: '1¢ in Capital One Travel, or against past travel purchases', reported: true },
		transfers: { text: 'Yes, to 15+ travel loyalty programs (most 1:1)' },
		source: { label: 'Venture X page', url: 'https://www.capitalone.com/credit-cards/venture-x/' }
	},
	{
		currency: 'Wells Fargo Rewards points',
		issuers: ['Wells Fargo'],
		cards: 'Autograph, Autograph Journey',
		cash: { text: '1¢ (statement credit or deposit)' },
		travel: { text: '1¢', reported: true },
		transfers: { text: 'Yes, to select travel programs, in any amount; available on both cards, including the no-fee Autograph' },
		source: { label: 'Autograph page', url: 'https://creditcards.wellsfargo.com/autograph-visa-credit-card/' }
	},
	{
		currency: 'U.S. Bank Altitude points',
		issuers: ['U.S. Bank'],
		cards: 'Altitude Connect, Altitude Go',
		cash: { text: 'Up to 1¢ (deposit to a U.S. Bank account); statement credits may be worth less', reported: true },
		travel: { text: '1¢', reported: true },
		transfers: { text: 'No (U.S. Bank transfers cover other cards)', reported: true },
		source: { label: 'Altitude Connect page', url: 'https://www.usbank.com/credit-cards/altitude-connect-visa-signature-credit-card.html' }
	},
	{
		currency: 'American Express Membership Rewards points',
		issuers: ['American Express'],
		cards: 'Gold, Platinum (check by hand)',
		cash: { text: '0.6¢ (statement credit)', reported: true },
		travel: { text: '1¢ on flights through Amex Travel; less on hotels', reported: true },
		transfers: { text: 'Yes, to 20 airline and hotel partners (most 1:1; small fee for U.S. airlines)' },
		source: { label: 'Gold Card page', url: 'https://www.americanexpress.com/us/credit-cards/card/gold-card/' }
	},
	{
		currency: 'Citi ThankYou points',
		issuers: ['Citi'],
		cards: 'Strata Premier, Double Cash (check by hand)',
		cash: { text: 'Varies by card: 1¢ on Double Cash; reportedly 0.75¢ on Strata Premier', reported: true },
		travel: { text: '1¢ in Citi Travel', reported: true },
		transfers: {
			text: 'Yes: American Airlines, JetBlue, Virgin Atlantic, Cathay, EVA Air, Choice Hotels and others. Full 1:1 needs Strata Premier'
		},
		source: { label: 'Strata Premier page', url: 'https://www.citi.com/credit-cards/citi-strata-premier-credit-card' }
	},
	{
		currency: 'Bank of America points',
		issuers: ['Bank of America'],
		cards: 'Travel Rewards (check by hand)',
		cash: { text: '0.6¢', reported: true },
		travel: { text: '1¢ as a statement credit against travel and dining purchases', reported: true },
		transfers: { text: 'No', reported: true },
		source: { label: 'Travel Rewards page', url: 'https://www.bankofamerica.com/credit-cards/products/travel-rewards-credit-card/' }
	},
	{
		currency: 'Cash back',
		issuers: ['Capital One', 'Discover', 'Wells Fargo', 'U.S. Bank', 'American Express', 'Bank of America'],
		cards: 'Capital One Savor, Discover it, Wells Fargo Active Cash, U.S. Bank Cash+, Blue Cash Preferred, Customized Cash',
		cash: { text: '1¢ — it’s already dollars' },
		travel: { text: '—' },
		transfers: { text: 'Generally no; Capital One cash can be moved into a Venture account as miles', reported: true },
		source: { label: 'Savor page', url: 'https://www.capitalone.com/credit-cards/savor/' }
	},
	{
		currency: 'Airline and hotel points',
		issuers: [],
		cards: 'United Explorer (United miles), Southwest Plus (Rapid Rewards), IHG Premier (IHG points)',
		cash: { text: 'No fixed value' },
		travel: { text: 'Redeemed with the airline or hotel; award prices vary by date and demand' },
		transfers: { text: '—' },
		source: { label: 'United Explorer page', url: 'https://creditcards.chase.com/travel-credit-cards/united/united-explorer' }
	}
];
