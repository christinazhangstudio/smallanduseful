// Runs and stores card bonus checks. One check at a time across all server instances, at most one
// every COOLDOWN (which also keeps feed requests well inside the news site's robots.txt crawl delay).

import { error } from '@sveltejs/kit';
import type { BonusCheck, BonusState } from '$lib/card-bonuses';
import { database } from '../db';
import { manualCards } from './cards';
import { scanAll } from './scan';

const COOLDOWN_MS = 15 * 60 * 1000;
const MAX_RUN_MS = 10 * 60 * 1000;
const KEEP_CHECKS = 12;

type Lock = { _id: 'check'; startedAt: Date; finishedAt: Date | null; trigger: BonusCheck['trigger'] };
type StoredCheck = Omit<BonusCheck, 'startedAt' | 'finishedAt'> & { startedAt: Date; finishedAt: Date };

async function collections() {
	const db = await database();
	return { locks: db.collection<Lock>('cardBonusLocks'), checks: db.collection<StoredCheck>('cardBonusChecks') };
}

async function storage<T>(operation: () => Promise<T>): Promise<T> {
	try {
		return await operation();
	} catch (cause) {
		console.error('Card bonus storage operation failed:', cause);
		error(503, 'Card bonus storage is unavailable. Please try again.');
	}
}

async function run(startedAt: Date, trigger: BonusCheck['trigger']) {
	const { locks, checks } = await collections();
	try {
		const { cards, feed } = await scanAll();
		await checks.insertOne({ startedAt, finishedAt: new Date(), trigger, cards, feed });
		const stale = await checks.find({}, { projection: { _id: 1 } }).sort({ startedAt: -1 }).skip(KEEP_CHECKS).toArray();
		if (stale.length) await checks.deleteMany({ _id: { $in: stale.map((check) => check._id) } });
	} catch (cause) {
		console.error('Card bonus check failed:', cause);
	} finally {
		await locks.updateOne({ _id: 'check', startedAt }, { $set: { finishedAt: new Date() } }).catch(() => {});
	}
}

export function getState(): Promise<BonusState> {
	return storage(async () => {
		const { locks, checks } = await collections();
		const [lock, latest] = await Promise.all([
			locks.findOne({ _id: 'check' }),
			checks.findOne({}, { sort: { startedAt: -1 }, projection: { _id: 0 } })
		]);
		const now = Date.now();
		const started = lock?.startedAt.getTime() ?? 0;
		return {
			latest: latest
				? { ...latest, startedAt: latest.startedAt.toISOString(), finishedAt: latest.finishedAt.toISOString() }
				: null,
			running: !!lock && !lock.finishedAt && now - started < MAX_RUN_MS,
			availableAt: started + COOLDOWN_MS > now ? new Date(started + COOLDOWN_MS).toISOString() : null,
			manual: manualCards
		};
	});
}

/** Starts a check in the background unless one ran within the cooldown. Returns whether it started. */
export function startCheck(trigger: BonusCheck['trigger']): Promise<boolean> {
	return storage(async () => {
		const { locks } = await collections();
		const startedAt = new Date();
		try {
			// Atomic across instances: matches only if the last check is older than the cooldown; otherwise the
			// upsert collides with the existing lock document and fails with a duplicate key error.
			await locks.updateOne(
				{ _id: 'check', startedAt: { $lt: new Date(startedAt.getTime() - COOLDOWN_MS) } },
				{ $set: { startedAt, finishedAt: null, trigger } },
				{ upsert: true }
			);
		} catch (cause) {
			if ((cause as { code?: number }).code === 11000) return false;
			throw cause;
		}
		void run(startedAt, trigger);
		return true;
	});
}
