import { error, isHttpError } from '@sveltejs/kit';
import type { Collection } from 'mongodb';
import { entryLimits, type CalendarEntry, type EntryInput } from '$lib/card-calendar';
import { database } from './db';

type StoredEntry = CalendarEntry & { createdAt: Date; updatedAt: Date };

const publicFields = { _id: 0, createdAt: 0, updatedAt: 0 } as const;

let collection: Promise<Collection<StoredEntry>> | undefined;

async function withEntries<T>(operation: (entries: Collection<StoredEntry>) => Promise<T>): Promise<T> {
	collection ??= (async () => {
		const entries = (await database()).collection<StoredEntry>('cardCalendar');
		await entries.createIndex({ id: 1 }, { unique: true });
		await entries.createIndex({ date: 1 });
		return entries;
	})().catch((cause) => {
		collection = undefined;
		throw cause;
	});
	try {
		return await operation(await collection);
	} catch (cause) {
		if (isHttpError(cause)) throw cause;
		console.error('Card calendar storage operation failed:', cause);
		error(503, 'Calendar storage is unavailable. Please try again.');
	}
}

export function listEntries(): Promise<CalendarEntry[]> {
	return withEntries((entries) => entries.find({}, { projection: publicFields }).sort({ date: 1, createdAt: 1 }).toArray());
}

/**
 * Creates or updates an entry by id. `source` is only recorded when the entry is created, so editing an
 * entry a connector added keeps its origin. New entries are refused once the (public) board is full.
 */
export async function saveEntry(id: string, input: EntryInput, source: string): Promise<CalendarEntry> {
	return withEntries(async (entries) => {
		const exists = await entries.countDocuments({ id }, { limit: 1 });
		if (!exists && (await entries.estimatedDocumentCount()) >= entryLimits.entries) {
			error(409, `The calendar is full (${entryLimits.entries} entries). Delete some old entries first.`);
		}
		const now = new Date();
		const saved = await entries.findOneAndUpdate(
			{ id },
			{ $set: { ...input, updatedAt: now }, $setOnInsert: { source, createdAt: now } },
			{ upsert: true, returnDocument: 'after', projection: publicFields }
		);
		if (!saved) error(503, 'Calendar storage is unavailable. Please try again.');
		return saved;
	});
}

export async function deleteEntry(id: string): Promise<void> {
	await withEntries((entries) => entries.deleteOne({ id }));
}
