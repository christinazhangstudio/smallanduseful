// Reads bank emails from Gmail / Yahoo over IMAP with app passwords. Mailboxes are opened read-only (nothing
// is marked read or moved) and only messages from known bank sender domains are downloaded.
//
// Runs only in the mail worker (never in the public web app). Framework-free so Node can run it directly.

import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import { htmlToText } from '../card-bonuses/extract.ts';
import { bankSenders, type BankEmail } from './rules.ts';

export type MailSource = 'gmail' | 'yahoo';
export type MailAccount = { source: MailSource; user: string; pass: string; host: string; port?: number; secure?: boolean };
export type FetchedEmail = BankEmail & { messageId: string };

const MAX_MESSAGES = 300;

export function accountsFromEnv(env: Record<string, string | undefined>): MailAccount[] {
	const accounts: MailAccount[] = [];
	if (env.GMAIL_USER && env.GMAIL_APP_PASSWORD) {
		accounts.push({ source: 'gmail', user: env.GMAIL_USER, pass: env.GMAIL_APP_PASSWORD.replace(/\s+/g, ''), host: 'imap.gmail.com' });
	}
	if (env.YAHOO_USER && env.YAHOO_APP_PASSWORD) {
		accounts.push({ source: 'yahoo', user: env.YAHOO_USER, pass: env.YAHOO_APP_PASSWORD.replace(/\s+/g, ''), host: 'imap.mail.yahoo.com' });
	}
	// Development only: point every account at a local test IMAP server, e.g. MAIL_IMAP_OVERRIDE=127.0.0.1:1143.
	const override = env.MAIL_IMAP_OVERRIDE?.match(/^(127\.0\.0\.1|localhost):(\d+)$/);
	if (override) return accounts.map((account) => ({ ...account, host: override[1], port: Number(override[2]), secure: false }));
	return accounts;
}

export async function fetchBankEmails(account: MailAccount, since: Date): Promise<FetchedEmail[]> {
	const client = new ImapFlow({
		host: account.host,
		port: account.port ?? 993,
		secure: account.secure ?? true,
		auth: { user: account.user, pass: account.pass },
		logger: false,
		socketTimeout: 90_000
	});
	await client.connect();
	const emails: FetchedEmail[] = [];
	try {
		const mailboxes = await client.list();
		// Gmail: "All Mail" covers the inbox and archived mail. Yahoo: the inbox plus any archive folder.
		const allMail = mailboxes.find((box) => box.specialUse === '\\All');
		const paths = allMail ? [allMail.path] : ['INBOX', ...mailboxes.filter((box) => box.specialUse === '\\Archive').map((box) => box.path)];

		for (const path of paths) {
			const lock = await client.getMailboxLock(path, { readOnly: true });
			try {
				const uids = new Set<number>();
				// One search per sender domain: simpler for servers than one deeply nested OR query.
				for (const { domain } of bankSenders) {
					const found = await client.search({ since, from: domain }, { uid: true });
					for (const uid of found || []) uids.add(uid);
				}
				const newest = [...uids].toSorted((a, b) => b - a).slice(0, MAX_MESSAGES - emails.length);
				if (!newest.length) continue;
				for await (const message of client.fetch(newest, { source: true, internalDate: true }, { uid: true })) {
					if (!message.source) continue;
					const parsed = await simpleParser(message.source, { skipImageLinks: true, skipTextToHtml: true });
					const internal = message.internalDate instanceof Date ? message.internalDate : new Date(message.internalDate ?? Date.now());
					emails.push({
						messageId: parsed.messageId ?? `${account.source}:${path}:${message.uid}`,
						from: parsed.from?.value?.[0]?.address ?? '',
						subject: parsed.subject ?? '',
						text: parsed.text || (typeof parsed.html === 'string' ? htmlToText(parsed.html, { scripts: false }) : ''),
						date: parsed.date ?? internal
					});
				}
			} finally {
				lock.release();
			}
			if (emails.length >= MAX_MESSAGES) break;
		}
	} finally {
		await client.logout().catch(() => client.close());
	}
	return emails;
}
