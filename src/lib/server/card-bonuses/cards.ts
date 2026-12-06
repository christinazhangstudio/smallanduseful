// The cards to watch. Edit this list to add or remove cards.
//
// `auto` cards are read from the bank's own page every check. `unit` is the bonus currency; `avoid` lists
// other card names that appear in cross-sell banners on that page. `manual` cards are banks whose pages
// load offers with JavaScript or personalise them, so they cannot be read reliably; they're shown as links.

import type { ManualCard } from '../../card-bonuses.ts';
import type { OfferRules } from './extract.ts';

export type AutoCard = OfferRules & { id: string; name: string; issuer: string; url: string };

const chasePersonal = ['Sapphire Preferred', 'Sapphire Reserve', 'Freedom Unlimited', 'Freedom Flex', 'Freedom Rise'];
const chaseBusiness = ['Ink Business Preferred', 'Ink Business Cash', 'Ink Business Unlimited', 'Ink Business Premier'];
const others = (names: string[], own: string) => names.filter((name) => name !== own);

export const autoCards: AutoCard[] = [
	{ id: 'chase-sapphire-preferred', name: 'Chase Sapphire Preferred', issuer: 'Chase', url: 'https://creditcards.chase.com/rewards-credit-cards/sapphire/preferred', unit: 'points', avoid: others(chasePersonal, 'Sapphire Preferred') },
	{ id: 'chase-sapphire-reserve', name: 'Chase Sapphire Reserve', issuer: 'Chase', url: 'https://creditcards.chase.com/rewards-credit-cards/sapphire/reserve', unit: 'points', avoid: others(chasePersonal, 'Sapphire Reserve') },
	{ id: 'chase-freedom-unlimited', name: 'Chase Freedom Unlimited', issuer: 'Chase', url: 'https://creditcards.chase.com/cash-back-credit-cards/freedom/unlimited', unit: 'cash', avoid: others(chasePersonal, 'Freedom Unlimited') },
	{ id: 'chase-freedom-flex', name: 'Chase Freedom Flex', issuer: 'Chase', url: 'https://creditcards.chase.com/cash-back-credit-cards/freedom/flex', unit: 'cash', avoid: others(chasePersonal, 'Freedom Flex') },
	{ id: 'chase-united-explorer', name: 'United Explorer', issuer: 'Chase', url: 'https://creditcards.chase.com/travel-credit-cards/united/united-explorer', unit: 'miles', avoid: ['Quest', 'Club', 'Gateway', 'Business'] },
	{ id: 'chase-southwest-plus', name: 'Southwest Rapid Rewards Plus', issuer: 'Chase', url: 'https://creditcards.chase.com/travel-credit-cards/southwest/plus', unit: 'points', avoid: ['Priority', 'Premier', 'Performance'] },
	{ id: 'chase-ihg-premier', name: 'IHG One Rewards Premier', issuer: 'Chase', url: 'https://creditcards.chase.com/travel-credit-cards/ihg-rewards-club/premier', unit: 'points', avoid: ['Traveler', 'Business'] },
	{ id: 'chase-ink-preferred', name: 'Ink Business Preferred', issuer: 'Chase', url: 'https://creditcards.chase.com/business-credit-cards/ink/business-preferred', unit: 'points', avoid: [...others(chaseBusiness, 'Ink Business Preferred'), ...chasePersonal] },
	{ id: 'chase-ink-cash', name: 'Ink Business Cash', issuer: 'Chase', url: 'https://creditcards.chase.com/business-credit-cards/ink/cash', unit: 'cash', avoid: [...others(chaseBusiness, 'Ink Business Cash'), ...chasePersonal] },
	{ id: 'chase-ink-unlimited', name: 'Ink Business Unlimited', issuer: 'Chase', url: 'https://creditcards.chase.com/business-credit-cards/ink/unlimited', unit: 'cash', avoid: [...others(chaseBusiness, 'Ink Business Unlimited'), ...chasePersonal] },
	{ id: 'capital-one-venture-x', name: 'Capital One Venture X', issuer: 'Capital One', url: 'https://www.capitalone.com/credit-cards/venture-x/', unit: 'miles', amountOnly: true, scripts: true, avoid: ['refer'] },
	{ id: 'capital-one-venture', name: 'Capital One Venture', issuer: 'Capital One', url: 'https://www.capitalone.com/credit-cards/venture/', unit: 'miles', amountOnly: true, scripts: true, avoid: ['refer', 'Venture X'] },
	{ id: 'capital-one-savor', name: 'Capital One Savor', issuer: 'Capital One', url: 'https://www.capitalone.com/credit-cards/savor/', unit: 'cash', amountOnly: true, scripts: true, avoid: ['refer'] },
	{ id: 'discover-it-cash-back', name: 'Discover it Cash Back', issuer: 'Discover', url: 'https://www.discover.com/credit-cards/cash-back/it-card/', unit: 'cash' },
	{ id: 'wells-fargo-active-cash', name: 'Wells Fargo Active Cash', issuer: 'Wells Fargo', url: 'https://creditcards.wellsfargo.com/active-cash-credit-card/', unit: 'cash' },
	{ id: 'wells-fargo-autograph', name: 'Wells Fargo Autograph', issuer: 'Wells Fargo', url: 'https://creditcards.wellsfargo.com/autograph-visa-credit-card/', unit: 'points', avoid: ['Journey'] },
	{ id: 'wells-fargo-autograph-journey', name: 'Wells Fargo Autograph Journey', issuer: 'Wells Fargo', url: 'https://creditcards.wellsfargo.com/autograph-journey-visa-credit-card/', unit: 'points' },
	{ id: 'us-bank-altitude-connect', name: 'U.S. Bank Altitude Connect', issuer: 'U.S. Bank', url: 'https://www.usbank.com/credit-cards/altitude-connect-visa-signature-credit-card.html', unit: 'points' },
	{ id: 'us-bank-altitude-go', name: 'U.S. Bank Altitude Go', issuer: 'U.S. Bank', url: 'https://www.usbank.com/credit-cards/altitude-go-visa-signature-credit-card.html', unit: 'points' },
	{ id: 'us-bank-cash-plus', name: 'U.S. Bank Cash+', issuer: 'U.S. Bank', url: 'https://www.usbank.com/credit-cards/cash-plus-visa-signature-credit-card.html', unit: 'cash' }
];

export const manualCards: ManualCard[] = [
	{ id: 'amex-gold', name: 'American Express Gold', issuer: 'American Express', url: 'https://www.americanexpress.com/us/credit-cards/card/gold-card/' },
	{ id: 'amex-platinum', name: 'The Platinum Card', issuer: 'American Express', url: 'https://www.americanexpress.com/us/credit-cards/card/platinum/' },
	{ id: 'amex-blue-cash-preferred', name: 'Blue Cash Preferred', issuer: 'American Express', url: 'https://www.americanexpress.com/us/credit-cards/card/blue-cash-preferred/' },
	{ id: 'citi-strata-premier', name: 'Citi Strata Premier', issuer: 'Citi', url: 'https://www.citi.com/credit-cards/citi-strata-premier-credit-card' },
	{ id: 'citi-double-cash', name: 'Citi Double Cash', issuer: 'Citi', url: 'https://www.citi.com/credit-cards/citi-double-cash-credit-card' },
	{ id: 'boa-customized-cash', name: 'Customized Cash Rewards', issuer: 'Bank of America', url: 'https://www.bankofamerica.com/credit-cards/products/cash-back-credit-card/' },
	{ id: 'boa-travel-rewards', name: 'Travel Rewards', issuer: 'Bank of America', url: 'https://www.bankofamerica.com/credit-cards/products/travel-rewards-credit-card/' },
	{ id: 'chase-world-of-hyatt', name: 'World of Hyatt (free-night bonus)', issuer: 'Chase', url: 'https://creditcards.chase.com/travel-credit-cards/world-of-hyatt-credit-card' },
	{ id: 'chase-marriott-boundless', name: 'Marriott Bonvoy Boundless (free-night bonus)', issuer: 'Chase', url: 'https://creditcards.chase.com/travel-credit-cards/marriott-bonvoy/boundless' }
];

export const newsFeed = {
	name: 'Doctor of Credit',
	url: 'https://www.doctorofcredit.com/tag/signup-bonus/feed/'
};
