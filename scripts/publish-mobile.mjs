#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { access, open, readFile, realpath, rename, stat, unlink } from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import {
	MAX_APK_BYTES,
	PACKAGE_NAME,
	publishRelease,
	readLatest
} from '../src/lib/server/mobile-release-store.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const android = path.join(root, 'mobile/fan-yi-xia');
const counterPath = path.join(root, '.fan-yi-xia-build.json');
const maxVersionCode = 2_100_000_000;
const fingerprintPattern = /^[a-f0-9]{64}$/;
const token = process.env.FAN_YI_XIA_UPDATE_TOKEN ?? '';
// Build tools do not need the publishing credential, including Gradle's daemon.
const buildEnv = { ...process.env };
delete buildEnv.FAN_YI_XIA_UPDATE_TOKEN;

function versionCode(value, label) {
	if (!Number.isSafeInteger(value) || value < 1 || value > maxVersionCode) {
		throw new Error(`${label} must be an integer between 1 and ${maxVersionCode}`);
	}
	return value;
}

function versionName(value, label) {
	if (typeof value !== 'string' || !value.trim() || value.length > 64) {
		throw new Error(`${label} must be nonblank and at most 64 characters`);
	}
	return value;
}

function parseArgs() {
	const options = {};
	const args = process.argv.slice(2);
	for (let i = 0; i < args.length; i += 1) {
		const flag = args[i];
		if (flag === '--help') {
			console.log('Usage: npm run mobile:publish -- [--server URL] [--version-code INTEGER] [--version-name NAME]');
			console.log('Default: build and publish locally to FAN_YI_XIA_UPDATES_DIR or .fan-yi-xia-updates.');
			return null;
		}
		if (!['--server', '--version-code', '--version-name'].includes(flag)) {
			throw new Error(`Unknown argument: ${flag.slice(0, 80)}`);
		}
		if (Object.hasOwn(options, flag) || i + 1 >= args.length || args[i + 1].startsWith('--')) {
			throw new Error(`${flag} requires exactly one value`);
		}
		options[flag] = args[++i];
	}
	if (options['--version-code'] !== undefined) {
		if (!/^\d+$/.test(options['--version-code'])) throw new Error('--version-code must be an integer');
		options.code = versionCode(Number(options['--version-code']), '--version-code');
	}
	if (options['--version-name'] !== undefined) {
		options.name = versionName(options['--version-name'], '--version-name');
	}
	if (options['--server'] !== undefined) {
		let url;
		try { url = new URL(options['--server']); }
		catch { throw new Error('--server must be an absolute HTTP(S) URL'); }
		const loopback = url.hostname === 'localhost' || url.hostname === '[::1]' || /^127\./.test(url.hostname);
		if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) {
			throw new Error('--server requires HTTPS (HTTP is permitted only on loopback for development)');
		}
		if (url.username || url.password || url.search || url.hash) {
			throw new Error('--server must not contain credentials, query parameters, or a fragment');
		}
		if (token.length < 32 || /[\s\x00-\x1f\x7f-\uffff]/.test(token)) {
			throw new Error('Set FAN_YI_XIA_UPDATE_TOKEN to the server publishing token (at least 32 printable non-whitespace ASCII characters)');
		}
		url.pathname = url.pathname.replace(/\/+$/, '') + '/';
		options.server = url;
	}
	return options;
}

function manifest(value) {
	if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid release manifest');
	versionCode(value.versionCode, 'Release versionCode');
	versionName(value.versionName, 'Release versionName');
	if (value.packageName !== PACKAGE_NAME || !fingerprintPattern.test(value.sha256) ||
		!fingerprintPattern.test(value.certificateSha256) || !Number.isSafeInteger(value.size) ||
		value.size < 1 || value.size > MAX_APK_BYTES ||
		value.downloadPath !== `api/fan-yi-xia/apk/${value.versionCode}` ||
		typeof value.publishedAt !== 'string' ||
		!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value.publishedAt) ||
		!Number.isFinite(Date.parse(value.publishedAt))) {
		throw new Error('Invalid release manifest; refusing to guess release metadata');
	}
	return value;
}

async function responseJson(response) {
	let size = 0;
	const chunks = [];
	for await (const chunk of response.body) {
		size += chunk.length;
		if (size > 16_384) throw new Error('Server JSON response exceeds 16 KiB');
		chunks.push(chunk);
	}
	try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
	catch { throw new Error('Server returned malformed JSON'); }
}

async function remoteLatest(server) {
	const response = await fetch(new URL('api/fan-yi-xia/update', server), {
		redirect: 'error', signal: AbortSignal.timeout(30_000), headers: { Accept: 'application/json' }
	});
	if (response.status === 404) {
		const body = await responseJson(response);
		if (!body || typeof body.message !== 'string') throw new Error('Malformed no-release response');
		return null;
	}
	if (response.status !== 200) {
		await response.body?.cancel();
		throw new Error(`Reading current server release failed (HTTP ${response.status})`);
	}
	return manifest(await responseJson(response));
}

async function authenticate(server, code) {
	const response = await fetch(new URL(`api/fan-yi-xia/releases/${code}`, server), {
		method: 'HEAD', redirect: 'error', signal: AbortSignal.timeout(30_000),
		headers: { Authorization: `Bearer ${token}` }
	});
	await response.body?.cancel();
	if (response.status !== 204) {
		throw new Error(`Publishing authentication preflight failed (HTTP ${response.status}); check the token and server update configuration`);
	}
}

async function run(command, args, { inherit = false } = {}) {
	return new Promise((resolve, reject) => {
		const child = spawn(command, args, {
			cwd: android, env: buildEnv, stdio: inherit ? 'inherit' : ['ignore', 'pipe', 'pipe']
		});
		let output = '';
		let excessive = false;
		if (!inherit) {
			const collect = (chunk) => {
				if (output.length + chunk.length > 1_048_576) { excessive = true; child.kill(); return; }
				output += chunk.toString('utf8');
			};
			child.stdout.on('data', collect);
			child.stderr.on('data', collect);
		}
		child.once('error', () => reject(new Error(`Cannot execute ${path.basename(command)}; check Android SDK and JDK 17 prerequisites`)));
		child.once('close', (code, signal) => {
			if (excessive) reject(new Error(`${path.basename(command)} produced excessive output`));
			else if (code !== 0) reject(new Error(`${path.basename(command)} failed (${signal ?? `exit ${code}`})${inherit ? '' : `: ${output.trim().slice(-1500)}`}`));
			else resolve(output);
		});
	});
}

async function prerequisites() {
	const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
	if (!sdk) throw new Error('Set ANDROID_HOME or ANDROID_SDK_ROOT to an Android SDK with build-tools 35.0.0');
	const tools = path.resolve(sdk, 'build-tools/35.0.0');
	const suffix = process.platform === 'win32' ? '.exe' : '';
	const aapt = path.join(tools, `aapt${suffix}`);
	const apksigner = path.join(tools, process.platform === 'win32' ? 'apksigner.bat' : 'apksigner');
	const wrapper = path.join(android, process.platform === 'win32' ? 'gradlew.bat' : 'gradlew');
	for (const file of [aapt, apksigner, wrapper]) {
		try { await access(file, process.platform === 'win32' ? constants.F_OK : constants.X_OK); }
		catch { throw new Error(`Missing executable ${file}; install Android build-tools 35.0.0 and use the repository Gradle wrapper`); }
	}
	const java = process.env.JAVA_HOME ? path.join(process.env.JAVA_HOME, 'bin', `java${suffix}`) : 'java';
	const javaVersion = await run(java, ['-version']);
	if (!/\bversion\s+"17(?:[.\-"])/.test(javaVersion)) {
		throw new Error('JDK 17 is required; set JAVA_HOME and PATH to a JDK 17 installation');
	}
	return { aapt, apksigner, wrapper };
}

async function counter() {
	try {
		if ((await stat(counterPath)).size > 4096) throw new Error('Build counter is too large');
		const value = JSON.parse(await readFile(counterPath, 'utf8'));
		return versionCode(value.versionCode, 'Saved build counter');
	} catch (error) {
		if (error.code === 'ENOENT') return 1;
		throw new Error('Cannot read .fan-yi-xia-build.json; restore the last reserved version before publishing');
	}
}

async function reserve(code) {
	const temporary = `${counterPath}.${randomUUID()}.tmp`;
	try {
		const file = await open(temporary, 'wx', 0o600);
		try { await file.writeFile(`${JSON.stringify({ versionCode: code })}\n`); await file.sync(); }
		finally { await file.close(); }
		await rename(temporary, counterPath);
		const directory = await open(root, 'r');
		try { await directory.sync(); } finally { await directory.close(); }
	} finally {
		await unlink(temporary).catch((error) => { if (error.code !== 'ENOENT') throw error; });
	}
}

async function inspectApk(tools, code, name) {
	const output = path.join(android, 'app/build/outputs/apk/debug');
	const metadataPath = path.join(output, 'output-metadata.json');
	if ((await stat(metadataPath)).size > 65_536) throw new Error('APK output metadata is too large');
	const metadata = JSON.parse(await readFile(metadataPath, 'utf8'));
	const element = metadata?.elements?.[0];
	if (metadata?.applicationId !== PACKAGE_NAME || metadata?.variantName !== 'debug' ||
		!Array.isArray(metadata.elements) || metadata.elements.length !== 1 || !element || element.versionCode !== code ||
		element.versionName !== name || !Array.isArray(element.filters) || element.filters.length !== 0 ||
		typeof element.outputFile !== 'string' || path.basename(element.outputFile) !== element.outputFile ||
		/[\\/]/.test(element.outputFile)) {
		throw new Error('Gradle APK metadata does not match the requested single debug package/version');
	}
	const apk = await realpath(path.join(output, element.outputFile));
	if (path.dirname(apk) !== await realpath(output)) throw new Error('APK path escapes the Gradle output directory');
	const info = await stat(apk);
	if (!info.isFile() || info.size < 1 || info.size > MAX_APK_BYTES) throw new Error('APK must be a regular file between 1 byte and 100 MiB');
	const badging = await run(tools.aapt, ['dump', 'badging', apk]);
	const actual = /^package: name='([^']*)' versionCode='(\d+)' versionName='(.*?)'(?:\s+\w+='|\s*$)/m.exec(badging);
	if (!actual || actual[1] !== PACKAGE_NAME || Number(actual[2]) !== code || actual[3] !== name) {
		throw new Error('Actual APK package/version differs from Gradle metadata or the requested release');
	}
	const verification = await run(tools.apksigner, ['verify', '--verbose', '--print-certs', apk]);
	const certificates = [...verification.matchAll(/^Signer #\d+ certificate SHA-256 digest: ([a-fA-F0-9]{64})\s*$/gm)];
	if (certificates.length !== 1) throw new Error('APK must have exactly one verified signing certificate');
	return { apk, size: info.size, certificateSha256: certificates[0][1].toLowerCase() };
}

async function upload(server, details, artifact) {
	const hash = createHash('sha256');
	let bytes = 0;
	const file = createReadStream(artifact.apk);
	const body = Readable.from((async function* () {
		for await (const chunk of file) { bytes += chunk.length; hash.update(chunk); yield chunk; }
	})());
	try {
		const response = await fetch(new URL(`api/fan-yi-xia/releases/${details.versionCode}`, server), {
			method: 'PUT', redirect: 'error', signal: AbortSignal.timeout(600_000), duplex: 'half', body,
			headers: {
				Authorization: `Bearer ${token}`,
				'Content-Type': 'application/vnd.android.package-archive',
				'Content-Length': String(artifact.size),
				'X-App-Version-Name': encodeURIComponent(details.versionName),
				'X-App-Certificate-Sha256': details.certificateSha256
			}
		});
		if (!response.ok) {
			await response.body?.cancel();
			throw new Error(`APK publication failed (HTTP ${response.status}); the reserved build number will not be reused`);
		}
		const release = manifest((await responseJson(response)).release);
		if (bytes !== artifact.size || release.sha256 !== hash.digest('hex')) throw new Error('Server release hash/size does not match the streamed APK');
		return release;
	} finally { body.destroy(); file.destroy(); }
}

async function main() {
	const options = parseArgs();
	if (!options) return;
	const directory = path.resolve(root, process.env.FAN_YI_XIA_UPDATES_DIR || '.fan-yi-xia-updates');
	const latest = options.server ? await remoteLatest(options.server) : await readLatest(directory);
	if (latest) manifest(latest);
	const previous = Math.max(1, await counter(), latest?.versionCode ?? 1);
	const code = options.code ?? versionCode(previous + 1, 'Next versionCode');
	if (code <= previous) throw new Error(`versionCode must exceed installed baseline, last reserved build, and current release (${previous})`);
	const name = options.name ?? versionName(`1.0.${code}`, 'Generated versionName');
	if (options.server) await authenticate(options.server, code);
	const tools = await prerequisites();
	await reserve(code);
	console.log(`Building ${PACKAGE_NAME} ${name} (${code}); this versionCode is now reserved.`);
	await run(tools.wrapper, [':app:assembleDebug', `-PfanYiXiaVersionCode=${code}`, `-PfanYiXiaVersionName=${name}`], { inherit: true });
	const artifact = await inspectApk(tools, code, name);
	if (latest && artifact.certificateSha256 !== latest.certificateSha256) {
		throw new Error('APK signing certificate differs from the existing release; keep the original local debug keystore for current phones');
	}
	const details = { versionCode: code, versionName: name, certificateSha256: artifact.certificateSha256 };
	const release = options.server ? await upload(options.server, details, artifact) :
		await publishRelease(directory, details, createReadStream(artifact.apk));
	manifest(release);
	if (release.versionCode !== code || release.versionName !== name || release.size !== artifact.size ||
		release.certificateSha256 !== artifact.certificateSha256) {
		throw new Error('Published release metadata does not match the verified APK');
	}
	console.log(`Published ${release.versionName} (${release.versionCode}), ${release.size} bytes, SHA-256 ${release.sha256}`);
	console.log(options.server ? new URL(release.downloadPath, options.server).href : `Local release directory: ${directory}`);
}

main().catch((error) => {
	let message = error instanceof Error ? error.message : 'Unknown publishing error';
	if (token) message = message.split(token).join('[redacted]');
	console.error(`mobile:publish: ${message.slice(0, 2000)}`);
	process.exitCode = 1;
});
