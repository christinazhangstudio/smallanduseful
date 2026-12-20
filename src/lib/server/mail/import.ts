// Email import: reads bank emails, parses them with the rules, and stores results as suggestions for the owner
// to add or dismiss. Only the parsed fields and the subject are stored; email bodies are discarded.

import { createHash } from 'node:crypto';
import { error, isHttpError } from '@sveltejs/kit';
import type { Collection } from 'mongodb';
import type { CalendarEntry, EntryInput } from '$lib/card-calendar';
import { autoCards, manualCards } from '../card-bonuses/cards';
import { saveEntry } from '../card-calendar';
import { database } from '../db';
import { configuredAccounts, fetchBankEmails, type MailSource } from './imap';
import { parseBankEmail, type CardOption } from './rules';

export type Suggestion = EntryInput & {
	id: string;
	source: MailSource;
	subject: string;
	receivedAt: string;
	status: 'pending' | 'accepted' | 'dismissed';
};

type StoredSuggestion = Omit<Suggestion, 'receivedAt'> & { receivedAt: Date; createdAt: Date };
type AccountStatus = { _id: MailSource; lastRunAt: Date; lastSuccessAt?: Date; scanned: number; suggested: number; error?: string };
type Lock = { _id: 'mail-import'; startedAt: Date; finishedAt: Date | null };

export type ImportState = {
	accounts: Array<{ source: MailSource; connected: boolean; lastRunAt: string | null; lastSuccessAt: string | null; scanned: number; suggested: number; error: string | null }>;
	running: boolean;
	pending: Suggestion[];
};

const COOLDOWN_MS = 10 * 60 * 1000;
const MAX_RUN_MS = 10 * 60 * 1000;
const FIRST_RUN_DAYS = 180;
const OVERLAP_DAYS = 2;

const cardOptions: CardOption[] = [...autoCards, ...manualCards].map((card) => ({
	name: card.name.replace(/ \(free-night bonus\)$/, ''),
	issuer: card.issuer
}));

let stores: Promise<{ suggestions: Collection<StoredSuggestion>; statuses: Collection<AccountStatus>; locks: Collection<Lock>; entries: Collection<CalendarEntry> }> | undefined;

function collections() {
	stores ??= (async () => {
		const db = await database();
		const suggestions = db.collection<StoredSuggestion>('cardCalendarSuggestions');
		await suggestions.createIndex({ id: 1 }, { unique: true });
		await suggestions.createIndex({ status: 1, receivedAt: -1 });
		return {
			suggestions,
			statuses: db.collection<AccountStatus>('mailImportStatus'),
			locks: db.collection<Lock>('mailImportLocks'),
			entries: db.collection<CalendarEntry>('cardCalendar')
		};
	})().catch((cause) => {
		stores = undefined;
		throw cause;
	});
	return stores;
}

async function safely<T>(operation: () => Promise<T>): Promise<T> {
	try {
		return await operation();
	} catch (cause) {
		if (isHttpError(cause)) throw cause;
		console.error('Mail import storage failed:', cause);
		error(503, 'Email import storage is unavailable. Please try again.');
	}
}

/** Stable per-email id, so re-reading the same email never creates a second suggestion or entry. */
const suggestionId = (source: MailSource, messageId: string) => `${source}-${createHash('sha256').update(messageId).digest('hex').slice(0, 24)}`;

const describe = (cause: unknown) => {
	const message = cause instanceof Error ? cause.message : String(cause);
	if (/auth|login|credentials|invalid/i.test(message)) return 'Sign-in failed: check the address and app password.';
	return message.slice(0, 200);
};

async function importAccount(source: MailSource) {
	const account = configuredAccounts().find((candidate) => candidate.source === source);
	if (!account) return;
	const { suggestions, statuses, entries } = await collections();
	const previous = await statuses.findOne({ _id: source });
	const since = previous?.lastSuccessAt
		? new Date(previous.lastSuccessAt.getTime() - OVERLAP_DAYS * 86_400_000)
		: new Date(Date.now() - FIRST_RUN_DAYS * 86_400_000);
	const startedAt = new Date();
	try {
		const emails = await fetchBankEmails(account, since);
		let suggested = 0;
		for (const email of emails) {
			const parsed = parseBankEmail(email, cardOptions);
			if (!parsed) continue;
			const id = suggestionId(source, email.messageId);
			if (await entries.countDocuments({ id }, { limit: 1 })) continue;
			const result = await suggestions.updateOne(
				{ id },
				{
					$setOnInsert: {
						id,
						date: parsed.date,
						card: parsed.card,
						type: parsed.type,
						note: parsed.note,
						source,
						subject: email.subject.slice(0, 200),
						receivedAt: email.date,
						status: 'pending',
						createdAt: new Date()
					}
				},
				{ upsert: true }
			);
			if (result.upsertedCount) suggested += 1;
		}
		await statuses.updateOne(
			{ _id: source },
			{ $set: { lastRunAt: startedAt, lastSuccessAt: startedAt, scanned: emails.length, suggested }, $unset: { error: '' } },
			{ upsert: true }
		);
	} catch (cause) {
		console.error(`Mail import failed for ${source}:`, cause);
		await statuses.updateOne({ _id: source }, { $set: { lastRunAt: startedAt, error: describe(cause), scanned: 0, suggested: 0 } }, { upsert: true });
	}
}

async function run(startedAt: Date) {
	const { locks } = await collections();
	try {
		for (const account of configuredAccounts()) await importAccount(account.source);
	} finally {
		await locks.updateOne({ _id: 'mail-import', startedAt }, { $set: { finishedAt: new Date() } }).catch(() => {});
	}
}

/** Starts an import in the background unless one ran in the last 10 minutes. Returns whether it started. */
export function startImport(): Promise<boolean> {
	return safely(async () => {
		if (!configuredAccounts().length) error(400, 'No email accounts are connected yet. Run npm run mail:credentials.');
		const { locks } = await collections();
		const startedAt = new Date();
		try {
			await locks.updateOne(
				{ _id: 'mail-import', startedAt: { $lt: new Date(startedAt.getTime() - COOLDOWN_MS) } },
				{ $set: { startedAt, finishedAt: null } },
				{ upsert: true }
			);
		} catch (cause) {
			if ((cause as { code?: number }).code === 11000) return false;
			throw cause;
		}
		void run(startedAt);
		return true;
	});
}

export function getImportState(): Promise<ImportState> {
	return safely(async () => {
		const { suggestions, statuses, locks } = await collections();
		const [pending, saved, lock] = await Promise.all([
			suggestions.find({ status: 'pending' }, { projection: { _id: 0, createdAt: 0 } }).sort({ receivedAt: -1 }).limit(100).toArray(),
			statuses.find({}).toArray(),
			locks.findOne({ _id: 'mail-import' })
		]);
		const connected = new Set(configuredAccounts().map((account) => account.source));
		return {
			accounts: (['gmail', 'yahoo'] as const).map((source) => {
				const status = saved.find((item) => item._id === source);
				return {
					source,
					connected: connected.has(source),
					lastRunAt: status?.lastRunAt?.toISOString() ?? null,
					lastSuccessAt: status?.lastSuccessAt?.toISOString() ?? null,
					scanned: status?.scanned ?? 0,
					suggested: status?.suggested ?? 0,
					error: status?.error ?? null
				};
			}),
			running: !!lock && !lock.finishedAt && Date.now() - lock.startedAt.getTime() < MAX_RUN_MS,
			pending: pending.map((item) => ({ ...item, receivedAt: item.receivedAt.toISOString() }))
		};
	});
}

/** Adds a suggestion to the calendar (optionally with the owner's edits) or dismisses it for good. */
export function resolveSuggestion(id: string, action: 'accept' | 'dismiss', edits?: EntryInput): Promise<CalendarEntry | null> {
	return safely(async () => {
		const { suggestions } = await collections();
		const suggestion = await suggestions.findOne({ id, status: 'pending' });
		if (!suggestion) error(404, 'That suggestion was already handled.');
		if (action === 'dismiss') {
			await suggestions.updateOne({ id }, { $set: { status: 'dismissed' } });
			return null;
		}
		const input: EntryInput = edits ?? { date: suggestion.date, card: suggestion.card, type: suggestion.type, note: suggestion.note };
		const entry = await saveEntry(id, input, suggestion.source);
		await suggestions.updateOne({ id }, { $set: { status: 'accepted' } });
		return entry;
	});
}
