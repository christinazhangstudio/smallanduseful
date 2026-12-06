// Types shared by the card bonus checker (server) and the Card bonuses page (browser).

export type Unit = 'points' | 'miles' | 'cash';

export type Offer = {
	amount: number;
	unit: Unit;
	spend: number | null;
	window: { count: number; unit: 'months' | 'days' } | null;
	/** The offer sentence as the bank wrote it. */
	text: string;
};

export type CardResult = {
	id: string;
	name: string;
	issuer: string;
	url: string;
	status: 'ok' | 'not-found' | 'blocked' | 'error';
	offer: Offer | null;
	detail?: string;
};

export type NewsItem = {
	title: string;
	link: string;
	published: string;
	amount: number | null;
	unit: Unit | null;
	labels: string[];
};

export type FeedResult = { items: NewsItem[]; roundup: { title: string; link: string } | null };

export type FeedScan = FeedResult & { status: 'ok' | 'blocked' | 'error'; source: string; detail?: string };

export type ManualCard = { id: string; name: string; issuer: string; url: string };

export type BonusCheck = {
	startedAt: string;
	finishedAt: string;
	trigger: 'scheduled' | 'manual';
	cards: CardResult[];
	feed: FeedScan;
};

export type BonusState = {
	latest: BonusCheck | null;
	running: boolean;
	/** When the next on-demand check may start (ISO time), or null if one can start now. */
	availableAt: string | null;
	manual: ManualCard[];
};
