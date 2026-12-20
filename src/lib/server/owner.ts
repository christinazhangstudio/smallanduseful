// Owner sign-in for private pages (the Calendar). One passphrase, stored only as a scrypt hash in the
// CALENDAR_PASSPHRASE_HASH environment variable; sessions are random tokens kept hashed in MongoDB.

import { env } from '$env/dynamic/private';
import { error, isHttpError, type Cookies, type RequestEvent } from '@sveltejs/kit';
import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { Collection } from 'mongodb';
import { database } from './db';

const scrypt = promisify(scryptCallback) as (password: string, salt: Buffer, keylen: number, options: object) => Promise<Buffer>;

export const SESSION_COOKIE = 'sau_owner';
const SESSION_DAYS = 30;
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES_PER_ADDRESS = 5;
const MAX_FAILURES_TOTAL = 30;

type Session = { tokenHash: string; passphrase: string; createdAt: Date; expiresAt: Date };
type Failure = { address: string; at: Date };

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

let collections: Promise<{ sessions: Collection<Session>; failures: Collection<Failure> }> | undefined;

function stores() {
	collections ??= (async () => {
		const db = await database();
		const sessions = db.collection<Session>('ownerSessions');
		const failures = db.collection<Failure>('ownerLoginFailures');
		await sessions.createIndex({ tokenHash: 1 }, { unique: true });
		await sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
		await failures.createIndex({ at: 1 }, { expireAfterSeconds: WINDOW_MS / 1000 });
		await failures.createIndex({ address: 1, at: 1 });
		return { sessions, failures };
	})().catch((cause) => {
		collections = undefined;
		throw cause;
	});
	return collections;
}

/** Format: scrypt:<N>:<r>:<p>:<salt base64>:<hash base64> (see scripts/set-calendar-passphrase.mjs). Uses ':' rather
 * than '$' so shells and .env loaders never mistake parts of it for variables. */
export async function hashPassphrase(passphrase: string, salt = randomBytes(16), cost = { N: 2 ** 15, r: 8, p: 1 }): Promise<string> {
	const derived = await scrypt(passphrase.normalize('NFKC'), salt, 64, { ...cost, maxmem: 128 * cost.N * cost.r * 2 });
	return ['scrypt', cost.N, cost.r, cost.p, salt.toString('base64'), derived.toString('base64')].join(':');
}

export async function verifyPassphrase(passphrase: string, stored: string): Promise<boolean> {
	const [scheme, N, r, p, salt, hash] = stored.split(':');
	if (scheme !== 'scrypt' || !salt || !hash) return false;
	const expected = Buffer.from(hash, 'base64');
	const actual = await scrypt(passphrase.normalize('NFKC'), Buffer.from(salt, 'base64'), expected.length, {
		N: Number(N),
		r: Number(r),
		p: Number(p),
		maxmem: 128 * Number(N) * Number(r) * 2
	});
	return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export const isConfigured = () => Boolean(env.CALENDAR_PASSPHRASE_HASH?.startsWith('scrypt:'));

// Sessions remember which passphrase they were created under, so setting a new one signs everyone out.
const passphraseVersion = () => sha256(env.CALENDAR_PASSPHRASE_HASH ?? '').slice(0, 16);

async function safely<T>(operation: () => Promise<T>): Promise<T> {
	try {
		return await operation();
	} catch (cause) {
		if (isHttpError(cause)) throw cause;
		console.error('Owner session storage failed:', cause);
		error(503, 'Sign-in is temporarily unavailable. Please try again.');
	}
}

/** True if the request carries a valid, unexpired owner session. */
export async function isOwner(cookies: Cookies): Promise<boolean> {
	const token = cookies.get(SESSION_COOKIE);
	if (!token || !isConfigured() || token.length > 100) return false;
	return safely(async () => {
		const { sessions } = await stores();
		return Boolean(
			await sessions.findOne(
				{ tokenHash: sha256(token), passphrase: passphraseVersion(), expiresAt: { $gt: new Date() } },
				{ projection: { _id: 1 } }
			)
		);
	});
}

/** For API routes: 401 unless signed in. */
export async function requireOwner(event: Pick<RequestEvent, 'cookies'>): Promise<void> {
	if (!(await isOwner(event.cookies))) error(401, 'Sign in to use the calendar.');
}

export type LoginResult = { ok: true } | { ok: false; reason: 'not-configured' | 'locked' | 'wrong' };

export async function login(event: RequestEvent, passphrase: string): Promise<LoginResult> {
	if (!isConfigured()) return { ok: false, reason: 'not-configured' };
	return safely(async () => {
		const { sessions, failures } = await stores();
		let address = 'unknown';
		try {
			// Behind Cloudflare, ADDRESS_HEADER=cf-connecting-ip makes this the visitor's real address.
			address = event.getClientAddress();
		} catch {
			// Header missing (e.g. an in-cluster request): fall back to one shared bucket.
		}
		const since = new Date(Date.now() - WINDOW_MS);
		const [mine, total] = await Promise.all([
			failures.countDocuments({ address, at: { $gt: since } }),
			failures.countDocuments({ at: { $gt: since } })
		]);
		if (mine >= MAX_FAILURES_PER_ADDRESS || total >= MAX_FAILURES_TOTAL) return { ok: false, reason: 'locked' };

		if (!passphrase || passphrase.length > 1024 || !(await verifyPassphrase(passphrase, env.CALENDAR_PASSPHRASE_HASH!))) {
			await failures.insertOne({ address, at: new Date() });
			return { ok: false, reason: 'wrong' };
		}

		const token = randomBytes(32).toString('base64url');
		const now = new Date();
		await sessions.insertOne({
			tokenHash: sha256(token),
			passphrase: passphraseVersion(),
			createdAt: now,
			expiresAt: new Date(now.getTime() + SESSION_DAYS * 86_400_000)
		});
		event.cookies.set(SESSION_COOKIE, token, {
			path: '/',
			httpOnly: true,
			sameSite: 'strict',
			secure: event.url.protocol === 'https:',
			maxAge: SESSION_DAYS * 86_400
		});
		return { ok: true };
	});
}

export async function logout(cookies: Cookies): Promise<void> {
	const token = cookies.get(SESSION_COOKIE);
	cookies.delete(SESSION_COOKIE, { path: '/' });
	if (!token) return;
	await safely(async () => {
		const { sessions } = await stores();
		await sessions.deleteOne({ tokenHash: sha256(token) });
	});
}
