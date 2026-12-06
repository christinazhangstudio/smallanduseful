import { error } from '@sveltejs/kit';
import type { Collection } from 'mongodb';
import { database } from './db';

export type Note = { id: string; text: string; color: number };

let collection: Promise<Collection<Note>> | undefined;

async function withNotes<T>(operation: (notes: Collection<Note>) => Promise<T>): Promise<T> {
	collection ??= (async () => {
		const notes = (await database()).collection<Note>('notes');
		await notes.createIndex({ id: 1 }, { unique: true });
		return notes;
	})().catch((cause) => {
		collection = undefined;
		throw cause;
	});
	try {
		return await operation(await collection);
	} catch (cause) {
		console.error('Notes storage operation failed:', cause);
		error(503, 'Notes storage is unavailable. Please try again.');
	}
}

export function listNotes(): Promise<Note[]> {
	return withNotes((notes) => notes.find({}, { projection: { _id: 0 } }).sort({ _id: -1 }).toArray());
}

export async function saveNote(note: Note): Promise<void> {
	await withNotes((notes) => notes.updateOne({ id: note.id }, { $set: note }, { upsert: true }));
}

export async function deleteNote(id: string): Promise<void> {
	await withNotes((notes) => notes.deleteOne({ id }));
}
