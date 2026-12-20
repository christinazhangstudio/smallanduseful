#!/usr/bin/env node
// Connects Gmail and/or Yahoo to the Calendar's email import. Run in your own terminal:
//   npm run mail:credentials
// You'll need an *app password* for each account (not your normal password):
//   Gmail: turn on 2-Step Verification, then https://myaccount.google.com/apppasswords
//   Yahoo: Account security -> Generate app password (https://login.yahoo.com/account/security)
// Each sign-in is tested over IMAP before saving. Values go straight into the cluster Secret
// `smallanduseful-mail`, which only the mail worker pod reads; nothing is printed or written to disk.

import { spawnSync } from 'node:child_process';
import { ImapFlow } from 'imapflow';
import { applySecret, ask, closePrompts, restartDeployment } from './setup-helpers.mjs';

function existingSecret() {
	const result = spawnSync('kubectl', ['get', 'secret', 'smallanduseful-mail', '-n', 'default', '-o', 'json'], { encoding: 'utf8' });
	if (result.status !== 0) return {};
	const data = JSON.parse(result.stdout).data ?? {};
	return Object.fromEntries(Object.entries(data).map(([key, value]) => [key, Buffer.from(value, 'base64').toString('utf8')]));
}

async function testLogin(host, user, pass) {
	const client = new ImapFlow({ host, port: 993, secure: true, auth: { user, pass }, logger: false });
	try {
		await client.connect();
		await client.logout();
		return null;
	} catch (cause) {
		return cause?.responseText || cause?.message || 'sign-in failed';
	}
}

const data = existingSecret();
const accounts = [
	{ key: 'gmail', label: 'Gmail', host: 'imap.gmail.com' },
	{ key: 'yahoo', label: 'Yahoo', host: 'imap.mail.yahoo.com' }
];

for (const account of accounts) {
	const current = data[`${account.key}-user`];
	const user = (await ask(`${account.label} address${current ? ` [keep ${current}; type "remove" to disconnect]` : ' (leave blank to skip)'}: `)).trim();
	if (user.toLowerCase() === 'remove') {
		delete data[`${account.key}-user`];
		delete data[`${account.key}-app-password`];
		console.log(`  ${account.label} disconnected.`);
		continue;
	}
	if (!user) continue;
	const pass = (await ask(`${account.label} app password: `, { hidden: true })).replace(/\s+/g, '');
	process.stdout.write(`  Testing ${account.label} sign-in… `);
	const problem = await testLogin(account.host, user, pass);
	if (problem) {
		console.log(`failed (${problem}). ${account.label} was not changed.`);
		continue;
	}
	console.log('OK');
	data[`${account.key}-user`] = user;
	data[`${account.key}-app-password`] = pass;
}
closePrompts();

if (!data['gmail-user'] && !data['yahoo-user']) {
	console.log('\nNo accounts connected; nothing saved.');
	process.exit(0);
}
delete data['import-token']; // no longer used: the web app asks the worker through MongoDB instead
applySecret('smallanduseful-mail', data);
restartDeployment('smallanduseful-mail-worker');
console.log('\nSaved. The mail worker is restarting; use "Check email now" on /calendar in a minute (it also checks hourly).');
