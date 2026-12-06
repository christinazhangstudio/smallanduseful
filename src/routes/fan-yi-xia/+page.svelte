<script lang="ts">
	import type { PageData } from './$types';
	let { data }: { data: PageData } = $props();
</script>

<svelte:head>
	<title>Fan yi Xia · 翻译一下 — Android download</title>
	<meta name="description" content="Download and update the native Fan yi Xia Android app from this self-hosted server." />
</svelte:head>

<div class="site-shell">
	<main>
		<p class="eyebrow">Android · 安卓</p>
		<h1>Fan yi Xia <span lang="zh-Hans">翻译一下</span></h1>
		<p class="intro">Download the native Android translation app directly from this server.</p>

		<section class="release" aria-labelledby="release-heading">
			<h2 id="release-heading">Latest release</h2>
			{#if data.release}
				<p class="version">Version {data.release.versionName} <span>(build {data.release.versionCode})</span></p>
				<p>{(data.release.size / 1048576).toFixed(1)} MiB · Published {data.release.publishedAt.slice(0, 10)} UTC</p>
				<a class="download" href={`/${data.release.downloadPath}`} download>Download APK</a>
				<details>
					<summary>Release integrity details</summary>
					<dl>
						<dt>Package</dt><dd><code>{data.release.packageName}</code></dd>
						<dt>APK SHA-256</dt><dd><code>{data.release.sha256}</code></dd>
						<dt>Signing certificate SHA-256</dt><dd><code>{data.release.certificateSha256}</code></dd>
					</dl>
				</details>
			{:else if data.unavailable}
				<p role="status">Release information is temporarily unavailable. Please try again later.</p>
			{:else}
				<p role="status">No Android release has been published yet. A download will appear here when one is available.</p>
			{/if}
		</section>

		<section aria-labelledby="installation-heading">
			<h2 id="installation-heading">Install or update on your phone</h2>
			<ol>
				<li>Open this page on your Android phone and choose <strong>Download APK</strong>.</li>
				<li>Open the completed download. Android may ask you to allow <strong>Install unknown apps</strong> for your browser or file manager. Enable it only if you trust this server and the app publisher.</li>
				<li>Return to the downloaded file and choose <strong>Install</strong> or <strong>Update</strong>. Android checks that an update has the same package and signing certificate as your installed app.</li>
				<li>You can turn off that browser/file manager's <strong>Allow from this source</strong> permission afterward in Android Settings.</li>
			</ol>
			<p>This is a self-hosted APK, not a Google Play download. Do not bypass Android security warnings or install a file from an untrusted source. If Android reports a conflicting signature or an older version, use a newer build signed by the original publisher.</p>
			<p>Already installed? Use the app's update screen to download a newer release from your configured server. This page is also available for first-time installation.</p>
		</section>
	</main>
</div>

<style>
	.site-shell { width: min(100%, 960px); margin: 0 auto; padding-inline: clamp(16px, 3vw, 40px); }
	main { padding: clamp(28px, 5vw, 56px) 0 64px; }
	.eyebrow { color: var(--accent-dark); font-size: 12px; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; }
	h1 { margin: 0; font-size: clamp(34px, 5vw, 64px); font-weight: 500; letter-spacing: -0.05em; }
	h1 span { display: inline-block; font-size: 0.45em; }
	h2 { font-size: 22px; font-weight: 600; }
	p, li { line-height: 1.7; }
	.intro { margin-bottom: 32px; }
	section { margin-block: 28px; }
	.release { padding: 20px 24px; border: 1px solid var(--line); border-radius: 18px; background: var(--paper); }
	.release h2 { margin-top: 0; }
	.version { font-size: 20px; font-weight: 600; }
	.version span { font-size: 14px; font-weight: 400; }
	.download { display: inline-block; margin: 8px 0 18px; padding: 12px 20px; color: var(--paper); background: var(--accent-dark); border-radius: 10px; font-weight: 600; text-decoration: none; }
	.download:focus-visible { outline: 3px solid currentColor; outline-offset: 4px; }
	summary { cursor: pointer; }
	dt { margin-top: 14px; font-weight: 600; }
	dd { margin: 4px 0; overflow-wrap: anywhere; }
	code { font-size: 12px; }
	li { padding-left: 4px; margin-bottom: 12px; }
</style>
