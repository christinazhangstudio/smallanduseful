import { createHash, randomUUID } from 'node:crypto';
import { mkdir, open, opendir, rename, rm } from 'node:fs/promises';
import { hostname } from 'node:os';
import { join } from 'node:path';

export const PACKAGE_NAME = 'dev.lystic.fanyixia';
export const MAX_APK_BYTES = 104857600;
const MAX_VERSION_CODE = 2100000000;
const HASH = /^[a-f0-9]{64}$/;

/**
 * @typedef {object} ReleaseManifest
 * @property {string} packageName
 * @property {number} versionCode
 * @property {string} versionName
 * @property {string} sha256
 * @property {number} size
 * @property {string} certificateSha256
 * @property {string} publishedAt
 * @property {string} downloadPath
 */

export class ReleaseStoreError extends Error {
	/** @param {number} status @param {string} code @param {string} message */
	constructor(status, code, message) {
		super(message);
		this.name = 'ReleaseStoreError';
		this.status = status;
		this.code = code;
	}
}

/** @param {unknown} error @param {string} code */
function hasCode(error, code) {
	return error instanceof Error && 'code' in error && error.code === code;
}

/** @param {number} versionCode */
function validateVersion(versionCode) {
	if (!Number.isInteger(versionCode) || versionCode < 1 || versionCode > MAX_VERSION_CODE) {
		throw new ReleaseStoreError(400, 'invalid_version', 'Version code must be an integer from 1 to 2100000000.');
	}
}

/** @param {unknown} value @returns {ReleaseManifest} */
function validateManifest(value) {
	if (!value || typeof value !== 'object') throw new Error('Invalid stored release manifest.');
	const m = /** @type {Record<string, unknown>} */ (value);
	if (
		m.packageName !== PACKAGE_NAME ||
		typeof m.versionCode !== 'number' || !Number.isInteger(m.versionCode) ||
		m.versionCode < 1 || m.versionCode > MAX_VERSION_CODE ||
		typeof m.versionName !== 'string' || !m.versionName.trim() || m.versionName.length > 64 ||
		typeof m.sha256 !== 'string' || !HASH.test(m.sha256) ||
		typeof m.certificateSha256 !== 'string' || !HASH.test(m.certificateSha256) ||
		typeof m.size !== 'number' || !Number.isInteger(m.size) || m.size < 1 || m.size > MAX_APK_BYTES ||
		typeof m.publishedAt !== 'string' || !Number.isFinite(Date.parse(m.publishedAt)) ||
		m.downloadPath !== `api/fan-yi-xia/apk/${m.versionCode}`
	) throw new Error('Invalid stored release manifest.');
	return /** @type {ReleaseManifest} */ (value);
}

/** @param {string} path @returns {Promise<ReleaseManifest|null>} */
async function readManifest(path) {
	let file;
	try {
		file = await open(path, 'r');
		// Metadata is small and bounded even when the store has been damaged.
		const bytes = Buffer.alloc(8193);
		let bytesRead = 0;
		while (bytesRead < bytes.length) {
			const result = await file.read(bytes, bytesRead, bytes.length - bytesRead, bytesRead);
			if (!result.bytesRead) break;
			bytesRead += result.bytesRead;
		}
		if (bytesRead > 8192) throw new Error('Stored release manifest is too large.');
		return validateManifest(JSON.parse(bytes.toString('utf8', 0, bytesRead)));
	} catch (error) {
		if (hasCode(error, 'ENOENT')) return null;
		throw error;
	} finally {
		await file?.close();
	}
}

/** @param {string} directory @returns {Promise<ReleaseManifest|null>} */
export function readLatest(directory) {
	return readManifest(join(directory, 'latest.json'));
}

/** @param {string} directory @param {number} versionCode @returns {Promise<ReleaseManifest|null>} */
export async function readRelease(directory, versionCode) {
	validateVersion(versionCode);
	const manifest = await readManifest(join(directory, 'releases', String(versionCode), 'manifest.json'));
	if (manifest && manifest.versionCode !== versionCode) throw new Error('Stored release version mismatch.');
	return manifest;
}

/**
 * Opens a bounded, immutable APK; the caller must close the handle or consume its auto-closing stream.
 * @param {string} directory @param {number} versionCode
 */
export async function openRelease(directory, versionCode) {
	const manifest = await readRelease(directory, versionCode);
	if (!manifest) return null;
	const file = await open(join(directory, 'releases', String(versionCode), 'app.apk'), 'r');
	try {
		const stat = await file.stat();
		if (!stat.isFile() || stat.size !== manifest.size) throw new Error('Stored APK size mismatch.');
		return { manifest, file };
	} catch (error) {
		await file.close();
		throw error;
	}
}

/** @param {string} directory */
async function syncDirectory(directory) {
	const file = await open(directory, 'r');
	try { await file.sync(); } finally { await file.close(); }
}

/** @param {string} path @param {string} contents */
async function writeDurable(path, contents) {
	const file = await open(path, 'wx', 0o640);
	try {
		await file.writeFile(contents);
		await file.sync();
	} finally {
		await file.close();
	}
}

/**
 * Include completed-but-not-latest releases after an interrupted commit, so a retry cannot
 * reuse a version or change signer. Never promote these during a read of the live latest.
 * @param {string} directory
 */
async function highestStoredRelease(directory) {
	let highest = 0;
	const entries = await opendir(join(directory, 'releases'));
	for await (const entry of entries) {
		if (entry.isDirectory() && /^[1-9]\d{0,9}$/.test(entry.name)) {
			const version = Number(entry.name);
			if (version <= MAX_VERSION_CODE && version > highest) highest = version;
		}
	}
	if (!highest) return null;
	const manifest = await readRelease(directory, highest);
	if (!manifest) throw new Error('Stored release metadata is missing.');
	return manifest;
}

/**
 * Atomically publishes a streamed APK. The directory must be on one filesystem with
 * POSIX atomic rename and fsync semantics. An exclusive directory lock deliberately
 * fails closed after a process crash: an operator may remove .publish.lock only after
 * stopping all publishers. This avoids unsafe stale-lock stealing across hosts.
 * @param {string} directory
 * @param {{versionCode: number, versionName: string, certificateSha256: string}} metadata
 * @param {AsyncIterable<Uint8Array>} chunks
 * @returns {Promise<ReleaseManifest>}
 */
export async function publishRelease(directory, metadata, chunks) {
	const { versionCode, versionName, certificateSha256 } = metadata;
	validateVersion(versionCode);
	if (typeof versionName !== 'string' || !versionName.trim() || versionName.length > 64) {
		throw new ReleaseStoreError(400, 'invalid_name', 'Version name must contain 1 to 64 characters.');
	}
	if (typeof certificateSha256 !== 'string' || !HASH.test(certificateSha256)) {
		throw new ReleaseStoreError(400, 'invalid_certificate', 'Certificate SHA-256 must be 64 lowercase hexadecimal characters.');
	}
	await mkdir(directory, { recursive: true, mode: 0o750 });
	const lock = join(directory, '.publish.lock');
	try {
		await mkdir(lock, { mode: 0o750 });
	} catch (error) {
		if (hasCode(error, 'EEXIST')) {
			throw new ReleaseStoreError(409, 'publication_locked', 'Another publication holds the release lock. If a publisher crashed, stop all publishers before removing .publish.lock.');
		}
		throw error;
	}
	const id = randomUUID();
	const stage = join(directory, `.upload-${id}`);
	const latestTemp = join(directory, `.latest-${id}.json`);
	try {
		await writeDurable(join(lock, 'owner.json'), JSON.stringify({ pid: process.pid, host: hostname(), startedAt: new Date().toISOString() }));
		await syncDirectory(directory);
		const releases = join(directory, 'releases');
		await mkdir(releases, { recursive: true, mode: 0o750 });
		const latest = await readLatest(directory);
		const highest = await highestStoredRelease(directory);
		const previous = highest && (!latest || highest.versionCode > latest.versionCode) ? highest : latest;
		if (previous && versionCode <= previous.versionCode) {
			throw new ReleaseStoreError(409, 'version_conflict', `Version code must be greater than ${previous.versionCode}. Published versions cannot be replaced.`);
		}
		if ((latest && latest.certificateSha256 !== certificateSha256) || (highest && highest.certificateSha256 !== certificateSha256)) {
			throw new ReleaseStoreError(409, 'certificate_conflict', 'The signing certificate must match the existing app releases.');
		}
		await mkdir(stage, { mode: 0o750 });
		const apk = await open(join(stage, 'app.apk'), 'wx', 0o640);
		const hash = createHash('sha256');
		let size = 0;
		try {
			for await (const chunk of chunks) {
				if (!(chunk instanceof Uint8Array)) throw new ReleaseStoreError(400, 'invalid_body', 'APK body must contain bytes.');
				if (chunk.byteLength > MAX_APK_BYTES - size) throw new ReleaseStoreError(413, 'apk_too_large', 'APK exceeds the 100 MiB limit.');
				if (!chunk.byteLength) continue;
				hash.update(chunk);
				size += chunk.byteLength;
				let offset = 0;
				while (offset < chunk.byteLength) {
					const { bytesWritten } = await apk.write(chunk, offset, chunk.byteLength - offset);
					if (!bytesWritten) throw new Error('Could not write APK bytes.');
					offset += bytesWritten;
				}
			}
			if (!size) throw new ReleaseStoreError(400, 'empty_apk', 'APK body must not be empty.');
			await apk.sync();
		} finally {
			await apk.close();
		}
		const manifest = {
			packageName: PACKAGE_NAME, versionCode, versionName, sha256: hash.digest('hex'), size,
			certificateSha256, publishedAt: new Date().toISOString(),
			downloadPath: `api/fan-yi-xia/apk/${versionCode}`
		};
		const serialized = `${JSON.stringify(manifest)}\n`;
		await writeDurable(join(stage, 'manifest.json'), serialized);
		await syncDirectory(stage);
		await rename(stage, join(releases, String(versionCode)));
		await syncDirectory(releases);
		await writeDurable(latestTemp, serialized);
		await rename(latestTemp, join(directory, 'latest.json'));
		await syncDirectory(directory);
		return manifest;
	} finally {
		await rm(stage, { recursive: true, force: true });
		await rm(latestTemp, { force: true });
		await rm(lock, { recursive: true, force: true });
	}
}
