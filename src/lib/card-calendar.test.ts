// Run with `npm test`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { entryLimits, isCalendarDate, isEntryId, readEntry } from './card-calendar.ts';

test('accepts real calendar days only', () => {
	assert.ok(isCalendarDate('2026-12-06'));
	assert.ok(isCalendarDate('2028-02-29'));
	assert.ok(!isCalendarDate('2026-02-29'));
	assert.ok(!isCalendarDate('2026-13-01'));
	assert.ok(!isCalendarDate('12/06/2026'));
	assert.ok(!isCalendarDate('1999-12-31'));
});

test('validates and cleans entries', () => {
	assert.deepEqual(readEntry({ date: '2026-12-06', card: '  Chase Sapphire Preferred ', type: 'applied', note: ' instant approval ' }), {
		date: '2026-12-06',
		card: 'Chase Sapphire Preferred',
		type: 'applied',
		note: 'instant approval'
	});
	assert.deepEqual(readEntry({ date: '2026-12-06', card: 'Any card', type: 'fee' }), { date: '2026-12-06', card: 'Any card', type: 'fee', note: '' });
	assert.equal(typeof readEntry({ date: '2026-12-06', card: '', type: 'applied' }), 'string');
	assert.equal(typeof readEntry({ date: '2026-12-06', card: 'x', type: 'stolen' }), 'string');
	assert.equal(typeof readEntry({ date: 'tomorrow', card: 'x', type: 'applied' }), 'string');
	assert.equal(typeof readEntry({ date: '2026-12-06', card: 'x'.repeat(entryLimits.card + 1), type: 'applied' }), 'string');
	assert.equal(typeof readEntry({ date: '2026-12-06', card: 'x', type: 'applied', note: 'x'.repeat(entryLimits.note + 1) }), 'string');
	assert.equal(typeof readEntry(null), 'string');
});

test('entry ids are UUID-like', () => {
	assert.ok(isEntryId(crypto.randomUUID()));
	assert.ok(!isEntryId('../notes'));
	assert.ok(!isEntryId('short'));
});
