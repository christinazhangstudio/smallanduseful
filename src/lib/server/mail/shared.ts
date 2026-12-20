// MongoDB documents shared by the mail worker (writer) and the web app (reader). Framework-free.

import type { EntryInput } from '../../card-calendar.ts';
import type { MailSource } from './imap.ts';

export const collections = {
	suggestions: 'cardCalendarSuggestions',
	accountStatus: 'mailImportStatus',
	worker: 'mailWorker',
	requests: 'mailImportRequests'
} as const;

export type StoredSuggestion = EntryInput & {
	id: string;
	source: MailSource;
	subject: string;
	receivedAt: Date;
	status: 'pending' | 'accepted' | 'dismissed';
	createdAt: Date;
};

export type AccountStatus = { _id: MailSource; lastRunAt: Date; lastSuccessAt?: Date; scanned: number; suggested: number; error?: string };

/** Written by the worker every few seconds: which accounts it holds credentials for, and whether it's busy. */
export type WorkerStatus = { _id: 'worker'; accounts: MailSource[]; heartbeatAt: Date; running: boolean; lastRunAt?: Date };

/** Written by the web app when the owner clicks "Check email now"; the worker picks it up. */
export type ImportRequest = { _id: 'request'; requestedAt: Date };

/** How long the worker's heartbeat counts as "online". */
export const HEARTBEAT_STALE_MS = 2 * 60 * 1000;
