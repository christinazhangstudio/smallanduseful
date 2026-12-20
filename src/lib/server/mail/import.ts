// Web side of the email import. The public web app never holds mail credentials: it reads suggestions and the
// worker's status from MongoDB, and records "check now" requests for the mail worker (see worker.ts).

import { error, isHttpError } from '@sveltejs/kit';
import type { Collection } from 'mongodb';
import type { CalendarEntry, EntryInput } from '$lib/card-calendar';
import { saveEntry } from '../card-calendar';
import { database } from '../db';
import type { MailSource } from './imap';
import {
	collections as names,
	HEARTBEAT_STALE_MS,
	type AccountStatus,
	type ImportRequest,
	type StoredSuggestion,
	type WorkerStatus
} from './shared';

export type Suggestion = Omit<StoredSuggestion, 'receivedAt' | 'createdAt'> & { receivedAt: string };

export type ImportState = {
	worker: 'online' | 'offline';
	accounts: Array<{ source: MailSource; connected: boolean; lastRunAt: string | null; lastSuccessAt: string | null; scanned: number; suggested: number; error: string | null }>;
	running: boolean;
	pending: Suggestion[];
};

const REQUEST_COOLDOWN_MS = 10 * 60 * 1000;

let stores:
	| Promise<{ suggestions: Collection<StoredSuggestion>; statuses: Collection<AccountStatus>; worker: Collection<WorkerStatus>; requests: Collection<ImportRequest> }>
	| undefined;

function collections() {
	stores ??= (async () => {
		const db = await database();
		return {
			suggestions: db.collection<StoredSuggestion>(names.suggestions),
			statuses: db.collection<AccountStatus>(names.accountStatus),
			worker: db.collection<WorkerStatus>(names.worker),
			requests: db.collection<ImportRequest>(names.requests)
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

const online = (worker: WorkerStatus | null) => !!worker && Date.now() - worker.heartbeatAt.getTime() < HEARTBEAT_STALE_MS;

/** Asks the worker to check email now, at most once every 10 minutes. Returns whether a request was recorded. */
export function requestImport(): Promise<boolean> {
	return safely(async () => {
		const { worker, requests } = await collections();
		const status = await worker.findOne({ _id: 'worker' });
		if (!online(status)) error(503, 'The email reader is offline. It should come back within a minute.');
		if (!status!.accounts.length) error(400, 'No email accounts are connected yet. Run npm run mail:credentials.');
		const requestedAt = new Date();
		try {
			// Atomic: matches only if the last request is older than the cooldown; otherwise the upsert collides
			// with the existing document and fails with a duplicate key error.
			await requests.updateOne(
				{ _id: 'request', requestedAt: { $lt: new Date(requestedAt.getTime() - REQUEST_COOLDOWN_MS) } },
				{ $set: { requestedAt } },
				{ upsert: true }
			);
		} catch (cause) {
			if ((cause as { code?: number }).code === 11000) return false;
			throw cause;
		}
		return true;
	});
}

export function getImportState(): Promise<ImportState> {
	return safely(async () => {
		const { suggestions, statuses, worker, requests } = await collections();
		const [pending, saved, status, request] = await Promise.all([
			suggestions.find({ status: 'pending' }, { projection: { _id: 0, createdAt: 0 } }).sort({ receivedAt: -1 }).limit(100).toArray(),
			statuses.find({}).toArray(),
			worker.findOne({ _id: 'worker' }),
			requests.findOne({ _id: 'request' })
		]);
		const isOnline = online(status);
		const connected = new Set(isOnline ? status!.accounts : []);
		// Busy if the worker says so, or a request is waiting to be picked up (newer than its last run).
		const waiting = !!request && isOnline && (!status!.lastRunAt || request.requestedAt > status!.lastRunAt);
		return {
			worker: isOnline ? 'online' : 'offline',
			accounts: (['gmail', 'yahoo'] as const).map((source) => {
				const item = saved.find((entry) => entry._id === source);
				return {
					source,
					connected: connected.has(source),
					lastRunAt: item?.lastRunAt?.toISOString() ?? null,
					lastSuccessAt: item?.lastSuccessAt?.toISOString() ?? null,
					scanned: item?.scanned ?? 0,
					suggested: item?.suggested ?? 0,
					error: item?.error ?? null
				};
			}),
			running: isOnline && (status!.running || waiting),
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
