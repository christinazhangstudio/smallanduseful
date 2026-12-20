// Small helpers for the setup scripts: hidden prompts and writing a Kubernetes Secret via kubectl.
import { spawnSync } from 'node:child_process';
import { stdin, stdout } from 'node:process';
import readline from 'node:readline';

// One shared reader for all prompts (separate readers would drop piped input between questions).
let reader;
let muted = false;
let waiting = null;
const buffered = [];

function prompts() {
	if (!reader) {
		reader = readline.createInterface({ input: stdin, output: stdout, terminal: Boolean(stdin.isTTY) });
		// While muted, typed characters are not echoed back to the terminal.
		reader._writeToOutput = (text) => {
			if (!muted) stdout.write(text);
		};
		reader.on('line', (line) => {
			if (waiting) {
				const resolve = waiting;
				waiting = null;
				resolve(line);
			} else buffered.push(line);
		});
	}
	return reader;
}

/** Asks a question; with `hidden`, typed characters are not echoed. */
export function ask(question, { hidden = false } = {}) {
	prompts();
	return new Promise((resolve) => {
		stdout.write(question);
		muted = hidden && Boolean(stdin.isTTY);
		const finish = (answer) => {
			if (muted) stdout.write('\n');
			muted = false;
			resolve(answer);
		};
		if (buffered.length) finish(buffered.shift());
		else waiting = finish;
	});
}

export function closePrompts() {
	reader?.close();
}

/** Creates or updates a Secret in the default namespace. Values never appear on the command line. */
export function applySecret(name, data) {
	const encoded = Object.fromEntries(Object.entries(data).map(([key, value]) => [key, Buffer.from(value).toString('base64')]));
	const manifest = JSON.stringify({
		apiVersion: 'v1',
		kind: 'Secret',
		type: 'Opaque',
		metadata: { name, namespace: 'default', labels: { 'app.kubernetes.io/part-of': 'smallanduseful' } },
		data: encoded
	});
	const result = spawnSync('kubectl', ['apply', '-f', '-'], { input: manifest, stdio: ['pipe', 'inherit', 'inherit'] });
	if (result.status !== 0) throw new Error(`kubectl apply failed for Secret ${name}`);
}

export function restartDeployment(name = 'smallanduseful') {
	const result = spawnSync('kubectl', ['rollout', 'restart', `deployment/${name}`, '-n', 'default'], { stdio: 'inherit' });
	if (result.status !== 0) throw new Error(`kubectl rollout restart failed for ${name}`);
}
