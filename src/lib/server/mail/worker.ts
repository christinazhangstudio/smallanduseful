// The mail worker: a separate process (its own pod, no network ports) that holds the email app passwords,
// reads bank emails, and stores parsed results as suggestions in MongoDB. The public web app never sees the
// credentials; it only reads suggestions and leaves "check now" requests for this worker.
//
// Run: node src/lib/server/mail/worker.ts   (env: MONGODB_URI, MONGODB_DATABASE, GMAIL_*, YAHOO_*)

import { createHash } from 'node:crypto';
import { MongoClient, type Db } from 'mongodb';
import { autoCards, manualCards } from '../card-bonuses/cards.ts';
import { accountsFromEnv, fetchBankEmails, type MailAccount } from './imap.ts';
import { parseBankEmail, type CardOption } from './rules.ts';
import { collections, type AccountStatus, type ImportRequest, type StoredSuggestion, type WorkerStatus } from './shared.ts';

const TICK_MS = 15_000;
const SCHEDULE_MS = 60 * 60 * 1000;
const FIRST_RUN_DAYS = 180;
const OVERLAP_DAYS = 2;

const cardOptions: CardOption[] = [...autoCards, ...manualCards].map((card) => ({
	name: card.name.replace(/ \(free-night bonus\)$/, ''),
	issuer: card.issuer
}));

const log = (...parts: unknown[]) => console.log(new Date().toISOString(), ...parts);

/** Stable per-email id, so re-reading the same email never creates a second suggestion or entry. */
const suggestionId = (source: string, messageId: string) => `${source}-${createHash('sha256').update(messageId).digest('hex').slice(0, 24)}`;

function describe(cause: unknown): string {
	const message = cause instanceof Error ? cause.message : String(cause);
	const response = (cause as { responseText?: string })?.responseText ?? '';
	if (/auth|login|credentials|invalid/i.test(message + ' ' + response)) return 'Sign-in failed: check the address and app password.';
	return message.slice(0, 200);
}

async function importAccount(db: Db, account: MailAccount) {
	const suggestions = db.collection<StoredSuggestion>(collections.suggestions);
	const statuses = db.collection<AccountStatus>(collections.accountStatus);
	const entries = db.collection<{ id: string }>('cardCalendar');
	const previous = await statuses.findOne({ _id: account.source });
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
			const id = suggestionId(account.source, email.messageId);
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
						source: account.source,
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
			{ _id: account.source },
			{ $set: { lastRunAt: startedAt, lastSuccessAt: startedAt, scanned: emails.length, suggested }, $unset: { error: '' } },
			{ upsert: true }
		);
		log(`${account.source}: read ${emails.length} bank emails, ${suggested} new suggestions`);
	} catch (cause) {
		const error = describe(cause);
		await statuses.updateOne({ _id: account.source }, { $set: { lastRunAt: startedAt, error, scanned: 0, suggested: 0 } }, { upsert: true });
		log(`${account.source}: failed: ${error}`);
	}
}

async function main() {
	const accounts = accountsFromEnv(process.env);
	const client = new MongoClient(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017', { serverSelectionTimeoutMS: 10_000 });
	await client.connect();
	const db = client.db(process.env.MONGODB_DATABASE || 'smallanduseful');
	await db.collection(collections.suggestions).createIndex({ id: 1 }, { unique: true });
	await db.collection(collections.suggestions).createIndex({ status: 1, receivedAt: -1 });
	const worker = db.collection<WorkerStatus>(collections.worker);
	const requests = db.collection<ImportRequest>(collections.requests);
	log(`mail worker started; accounts: ${accounts.map((account) => account.source).join(', ') || 'none'}`);

	let stopping = false;
	let lastRunAt = (await worker.findOne({ _id: 'worker' }))?.lastRunAt ?? new Date(0);
	let handledRequest = (await requests.findOne({ _id: 'request' }))?.requestedAt ?? new Date(0);
	const beat = (running: boolean) =>
		worker.updateOne(
			{ _id: 'worker' },
			{ $set: { accounts: accounts.map((account) => account.source), heartbeatAt: new Date(), running, lastRunAt } },
			{ upsert: true }
		);

	for (const signal of ['SIGTERM', 'SIGINT'] as const) {
		process.on(signal, () => {
			stopping = true;
			log(`${signal}: stopping after the current step`);
		});
	}

	while (!stopping) {
		try {
			const request = await requests.findOne({ _id: 'request' });
			const requested = request && request.requestedAt > handledRequest;
			const due = Date.now() - lastRunAt.getTime() >= SCHEDULE_MS;
			if (accounts.length && (requested || due)) {
				if (request) handledRequest = request.requestedAt;
				lastRunAt = new Date();
				await beat(true);
				log(requested ? 'checking email (requested)' : 'checking email (hourly)');
				for (const account of accounts) {
					if (stopping) break;
					await importAccount(db, account);
				}
			}
			await beat(false);
		} catch (cause) {
			log('worker loop error:', cause instanceof Error ? cause.message : cause);
		}
		await new Promise((resolve) => setTimeout(resolve, TICK_MS));
	}
	await worker.updateOne({ _id: 'worker' }, { $set: { running: false, heartbeatAt: new Date(0) } }).catch(() => {});
	await client.close();
	log('mail worker stopped');
}

main().catch((cause) => {
	console.error('mail worker crashed:', cause);
	process.exit(1);
});
