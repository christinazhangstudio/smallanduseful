// Card application calendar: shared by the API (server) and the calendar panel (browser).

export const eventTypes = [
	{ id: 'applied', label: 'Applied', zh: '已申请', color: '#6f86c6' },
	{ id: 'approved', label: 'Approved', zh: '已批准', color: '#5f9862' },
	{ id: 'denied', label: 'Denied', zh: '被拒', color: '#c0605a' },
	{ id: 'bonus', label: 'Bonus earned', zh: '奖励到账', color: '#c4943a' },
	{ id: 'fee', label: 'Annual fee due', zh: '年费到期', color: '#9a6fb0' },
	{ id: 'other', label: 'Other', zh: '其他', color: '#8a7f73' }
] as const;

export type EventType = (typeof eventTypes)[number]['id'];

export type CalendarEntry = {
	id: string;
	/** Calendar day as YYYY-MM-DD (no time zone). */
	date: string;
	card: string;
	type: EventType;
	note: string;
	/**
	 * Who created the entry: 'manual' for the calendar page. Future connectors (e.g. an email or bank import)
	 * should write their own source name and a stable id, so re-running an import updates instead of duplicating.
	 */
	source: string;
};

/** The fields a person (or connector) supplies; `id` and `source` are set by whoever writes the entry. */
export type EntryInput = Omit<CalendarEntry, 'id' | 'source'>;

export const manualSource = 'manual';

export const entryLimits = { card: 80, note: 1000, entries: 2000 };

const typeIds = new Set<string>(eventTypes.map((type) => type.id));

export function isEntryId(value: unknown): value is string {
	return typeof value === 'string' && /^[A-Za-z0-9-]{8,64}$/.test(value);
}

export function isCalendarDate(value: unknown): value is string {
	if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
	const [year, month, day] = value.split('-').map(Number);
	const date = new Date(Date.UTC(year, month - 1, day));
	return year >= 2000 && year <= 2100 && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/** Validates an entry body (without id or source). Returns the cleaned entry, or an error message. */
export function readEntry(value: unknown): EntryInput | string {
	if (!value || typeof value !== 'object') return 'Expected a JSON entry.';
	const { date, card, type, note } = value as Record<string, unknown>;
	if (!isCalendarDate(date)) return 'A date (YYYY-MM-DD) is required.';
	if (typeof card !== 'string' || !card.trim() || card.trim().length > entryLimits.card) {
		return `A card name (up to ${entryLimits.card} characters) is required.`;
	}
	if (typeof type !== 'string' || !typeIds.has(type)) return 'Unknown event type.';
	if (note !== undefined && (typeof note !== 'string' || note.length > entryLimits.note)) {
		return `Notes can be up to ${entryLimits.note} characters.`;
	}
	return { date, card: card.trim(), type: type as EventType, note: typeof note === 'string' ? note.trim() : '' };
}
