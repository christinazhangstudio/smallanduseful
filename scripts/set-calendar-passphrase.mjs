#!/usr/bin/env node
// Sets the private Calendar's passphrase. Run in your own terminal:
//   npm run calendar:passphrase           -> stores the hash in the cluster Secret and restarts the site
//   npm run calendar:passphrase -- --local -> prints a CALENDAR_PASSPHRASE_HASH line for .env.local
// The passphrase itself is never stored or printed; only a salted scrypt hash leaves this script.

import { randomBytes, scrypt } from 'node:crypto';
import { promisify } from 'node:util';
import { applySecret, ask, closePrompts, restartDeployment } from './setup-helpers.mjs';

const MIN_LENGTH = 14;
const cost = { N: 2 ** 15, r: 8, p: 1 };

const first = await ask(`New calendar passphrase (at least ${MIN_LENGTH} characters; a few random words works well): `, { hidden: true });
if (first.length < MIN_LENGTH) {
	console.error(`Too short: use at least ${MIN_LENGTH} characters.`);
	process.exit(1);
}
const second = await ask('Repeat passphrase: ', { hidden: true });
closePrompts();
if (first !== second) {
	console.error('The passphrases did not match. Nothing was changed.');
	process.exit(1);
}

const salt = randomBytes(16);
const derived = await promisify(scrypt)(first.normalize('NFKC'), salt, 64, { ...cost, maxmem: 128 * cost.N * cost.r * 2 });
const hash = ['scrypt', cost.N, cost.r, cost.p, salt.toString('base64'), derived.toString('base64')].join(':');

if (process.argv.includes('--local')) {
	console.log('\nAdd this line to .env.local (keep the file private):\n');
	console.log(`CALENDAR_PASSPHRASE_HASH=${hash}`);
} else {
	applySecret('smallanduseful-calendar', { 'passphrase-hash': hash });
	restartDeployment();
	console.log('\nPassphrase set. The site is restarting; sign in at /calendar in a minute.');
	console.log('Changing it later signs out every browser.');
}
