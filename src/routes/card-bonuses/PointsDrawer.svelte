<script lang="ts">
	import { tick } from 'svelte';
	import { fade, fly } from 'svelte/transition';
	import { bankLogos } from '$lib/bank-logos';
	import { pointsCheckedOn, pointsPrograms, type Line } from '$lib/points-programs';

	let open = $state(false);
	let reduceMotion = $state(false);
	let toggle = $state<HTMLButtonElement>();
	let panel = $state<HTMLElement>();

	$effect(() => {
		const motion = matchMedia('(prefers-reduced-motion: reduce)');
		const sync = () => (reduceMotion = motion.matches);
		sync();
		motion.addEventListener('change', sync);
		return () => motion.removeEventListener('change', sync);
	});

	const duration = $derived(reduceMotion ? 0 : 260);
	const checkedLabel = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' }).format(
		new Date(pointsCheckedOn + 'T12:00:00Z')
	);

	const lines = [
		{ key: 'cashBack', label: 'Cash back' },
		{ key: 'airlines', label: 'Airlines' },
		{ key: 'hotels', label: 'Hotels' },
		{ key: 'misc', label: 'Misc' }
	] as const;

	async function show() {
		open = true;
		await tick();
		panel?.focus();
	}

	async function hide() {
		open = false;
		await tick();
		toggle?.focus();
	}

	function keydown(event: KeyboardEvent) {
		if (open && event.key === 'Escape') void hide();
	}

	// Render the drawer directly under <body>: the page content sits in its own stacking context
	// (z-index 1), which would otherwise put the sidebar, top bar, and mascot above the drawer.
	function portal(node: HTMLElement) {
		document.body.appendChild(node);
		return { destroy: () => node.remove() };
	}
</script>

<svelte:window onkeydown={keydown} />

<button
	bind:this={toggle}
	class="drawer-tab"
	class:hidden={open}
	type="button"
	aria-expanded={open}
	aria-controls="points-drawer"
	onclick={show}
>
	<svg viewBox="0 0 20 20" aria-hidden="true">
		<ellipse cx="10" cy="5.5" rx="6" ry="2.5" fill="none" stroke="currentColor" stroke-width="1.4" />
		<path d="M4 5.5v4c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5v-4M4 9.5v4c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5v-4" fill="none" stroke="currentColor" stroke-width="1.4" />
	</svg>
	<span>Points</span>
	<span lang="zh-Hans">点数换算</span>
</button>

{#if open}
	<div class="layer" use:portal>
	<div class="scrim" role="presentation" onclick={hide} transition:fade={{ duration }}></div>
	<aside
		bind:this={panel}
		id="points-drawer"
		class="drawer"
		tabindex="-1"
		aria-labelledby="points-drawer-title"
		transition:fly={{ x: 480, duration, opacity: 1 }}
	>
		<header class="drawer-head">
			<div>
				<h2 id="points-drawer-title"><span>How points convert</span><span lang="zh-Hans">点数换算</span></h2>
				<p>Value of one point or mile, as set by each bank</p>
			</div>
			<button class="close" type="button" aria-label="Close points table" onclick={hide}>
				<svg viewBox="0 0 16 16" aria-hidden="true">
					<path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
				</svg>
			</button>
		</header>

		<div class="drawer-body">
			<ul class="programs">
				{#each pointsPrograms as program, programIndex (program.currency)}
					<li>
						<div class="program-head">
							<span class="logos" class:stack={program.issuers.length > 1}>
								{#each program.issuers as issuer (issuer)}
									{#if bankLogos[issuer]}
										<img src={bankLogos[issuer]} alt="{issuer} logo" title={issuer} width="30" height="30" />
									{/if}
								{:else}
									<span class="travel-icon" aria-hidden="true">
										<svg viewBox="0 0 20 20">
											<path
												d="M2.5 11.5l15-5.2c.8-.3 1.5.6 1 1.3L15 12l-1 5-2.2-3.4-3.3 1.7.3-2.6-6.3-1.2z"
												fill="none"
												stroke="currentColor"
												stroke-width="1.3"
												stroke-linejoin="round"
											/>
										</svg>
									</span>
								{/each}
							</span>
							<div class="program-name">
								<strong>{program.currency}</strong>
								<span>{program.cards}</span>
							</div>
						</div>
						<dl class="uses">
							{#each lines as { key, label } (key)}
								{@const use = program[key]}
								<div class:na={use.na}>
									<dt>{@render icon(key)}<span>{label}</span></dt>
									<dd>{@render describe(use, programIndex)}</dd>
								</div>
							{/each}
						</dl>
						<ol class="sources" aria-label="Sources for {program.currency}">
							{#each program.sources as source, sourceIndex (source.url)}
								<li id="points-source-{programIndex}-{sourceIndex + 1}">
									<span class="source-number">{sourceIndex + 1}</span>
									<a href={source.url} target="_blank" rel="external noopener">{source.label}</a>
								</li>
							{/each}
						</ol>
					</li>
				{/each}
			</ul>
			<p class="fineprint">
				Fixed redemption rates only, not estimates of what transfers could be worth. Each numbered note links to the bank’s own
				rewards agreement, terms, transfer-partner page, or points-value tool, checked on {checkedLabel}.
				<span class="unconfirmed">unconfirmed</span> marks rules the bank only shows after sign-in or with the card, so they couldn’t be checked.
			</p>
		</div>
	</aside>
	</div>
{/if}

{#snippet describe(use: Line, programIndex: number)}
	{#each use.parts as part, index (index)}{#if index}{' '}{/if}{part.text}{#if part.cite?.length}<sup class="cite">{#each part.cite as number, citeIndex (number)}{#if citeIndex},{/if}<a href="#points-source-{programIndex}-{number}" aria-label="Source {number}">{number}</a>{/each}</sup>{/if}{#if part.unconfirmed}{' '}<span class="unconfirmed">unconfirmed</span>{/if}{/each}
{/snippet}

{#snippet icon(key: (typeof lines)[number]['key'])}
	<svg viewBox="0 0 16 16" aria-hidden="true">
		{#if key === 'cashBack'}
			<rect x="1.75" y="4" width="12.5" height="8" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.3" />
			<circle cx="8" cy="8" r="1.8" fill="none" stroke="currentColor" stroke-width="1.3" />
		{:else if key === 'airlines'}
			<path d="M1.8 9.2l12-4.2c.7-.2 1.2.5.8 1L12 9.6l-.8 4-1.8-2.7-2.6 1.4.2-2.1-5.2-1z" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round" />
		{:else if key === 'hotels'}
			<path d="M1.75 12.5V4M1.75 9.5h12.5v3M14.25 9.5V8a1.75 1.75 0 0 0-1.75-1.75H7.5v3.25" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" />
			<circle cx="4.4" cy="7.6" r="1.2" fill="none" stroke="currentColor" stroke-width="1.2" />
		{:else}
			<circle cx="3.5" cy="8" r="1.1" fill="currentColor" />
			<circle cx="8" cy="8" r="1.1" fill="currentColor" />
			<circle cx="12.5" cy="8" r="1.1" fill="currentColor" />
		{/if}
	</svg>
{/snippet}

<style>
	.drawer-tab {
		position: fixed;
		z-index: 6;
		top: 50%;
		right: 0;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 8px;
		padding: 14px 9px;
		border: 1px solid var(--line);
		border-right: 0;
		border-radius: 12px 0 0 12px;
		background: #d9dcef;
		color: var(--ink);
		font-size: 13px;
		font-weight: 600;
		box-shadow: -4px 6px 16px color-mix(in srgb, var(--ink) 12%, transparent);
		cursor: pointer;
		transform: translateY(-50%);
		transition:
			padding 160ms ease,
			background 160ms ease;
	}

	.drawer-tab:hover {
		padding-right: 13px;
		background: color-mix(in srgb, #d9dcef, var(--ink) 6%);
	}

	.drawer-tab.hidden {
		visibility: hidden;
	}

	.drawer-tab svg {
		width: 18px;
		height: 18px;
	}

	.drawer-tab span {
		writing-mode: vertical-rl;
		letter-spacing: 0.04em;
	}

	.drawer-tab [lang='zh-Hans'] {
		font-size: 11px;
	}

	.scrim {
		position: fixed;
		z-index: 19;
		inset: 0;
		background: color-mix(in srgb, var(--ink) 22%, transparent);
	}

	.drawer {
		position: fixed;
		z-index: 20;
		top: 0;
		right: 0;
		bottom: 0;
		display: flex;
		flex-direction: column;
		width: min(480px, 100vw - 28px);
		border-left: 1px solid var(--line);
		background: var(--paper);
		box-shadow: -12px 0 32px color-mix(in srgb, var(--ink) 18%, transparent);
		outline: none;
	}

	.drawer-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 12px;
		padding: 20px 20px 16px;
		border-bottom: 1px solid var(--line);
	}

	h2 {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 6px;
		margin: 0;
		font-size: 18px;
		font-weight: 600;
	}

	.drawer-head p {
		margin: 4px 0 0;
		color: var(--muted);
		font-size: 12px;
	}

	.close {
		display: grid;
		place-items: center;
		flex: 0 0 auto;
		width: 32px;
		height: 32px;
		border: 1px solid var(--line);
		border-radius: 50%;
		background: transparent;
		color: var(--ink);
		cursor: pointer;
	}

	.close:hover {
		background: color-mix(in srgb, var(--paper), var(--ink) 8%);
	}

	.close svg {
		width: 14px;
		height: 14px;
	}

	.drawer-body {
		flex: 1;
		overflow-y: auto;
		overscroll-behavior: contain;
	}

	.programs {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.programs li {
		padding: 16px 20px;
		border-bottom: 1px solid var(--line);
	}

	.program-head {
		display: flex;
		align-items: center;
		gap: 12px;
	}

	.logos {
		display: flex;
		flex: 0 0 auto;
	}

	.logos img,
	.travel-icon {
		width: 30px;
		height: 30px;
		border: 1px solid var(--line);
		border-radius: 8px;
		background: #fff;
		object-fit: contain;
	}

	.logos.stack img {
		width: 24px;
		height: 24px;
		border-radius: 50%;
		box-shadow: 0 0 0 2px var(--paper);
	}

	.logos.stack img + img {
		margin-left: -7px;
	}

	.travel-icon {
		display: grid;
		place-items: center;
		background: #f1e7d8;
		color: var(--accent-dark);
	}

	.travel-icon svg {
		width: 18px;
		height: 18px;
	}

	.program-name {
		display: grid;
		gap: 2px;
		min-width: 0;
		font-size: 13px;
	}

	.program-name span {
		color: var(--muted);
		font-size: 12px;
		line-height: 1.4;
	}

	.uses {
		display: grid;
		gap: 8px;
		margin: 12px 0 0;
		font-size: 13px;
		line-height: 1.45;
	}

	.uses div {
		display: grid;
		grid-template-columns: 96px minmax(0, 1fr);
		gap: 10px;
		align-items: baseline;
	}

	dt {
		display: flex;
		align-items: center;
		gap: 6px;
		color: var(--muted);
		font-size: 11px;
		font-weight: 600;
		letter-spacing: 0.04em;
		text-transform: uppercase;
	}

	dt svg {
		width: 14px;
		height: 14px;
		flex: 0 0 auto;
		transform: translateY(2px);
	}

	dd {
		margin: 0;
	}

	.uses .na dd {
		color: var(--muted);
		font-style: italic;
	}

	.sources {
		display: grid;
		gap: 3px;
		margin: 12px 0 0;
		padding: 10px 0 0;
		border-top: 1px dashed var(--line);
		list-style: none;
		font-size: 11.5px;
		line-height: 1.4;
	}

	.sources li {
		display: flex;
		gap: 6px;
		padding: 0;
		border: 0;
		scroll-margin: 90px;
	}

	.sources li:target {
		background: color-mix(in srgb, #d9dcef, transparent 30%);
		border-radius: 4px;
	}

	.source-number {
		flex: 0 0 auto;
		min-width: 14px;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
		text-align: right;
	}

	.sources a {
		color: var(--ink);
	}

	.cite {
		margin-left: 1px;
		color: var(--muted);
		font-size: 9px;
		line-height: 0;
	}

	.cite a {
		color: var(--accent-dark);
		font-weight: 600;
		text-decoration: none;
	}

	.cite a:hover {
		text-decoration: underline;
	}

	.unconfirmed {
		display: inline-block;
		padding: 0 6px;
		border-radius: 999px;
		background: #ead9c4;
		color: var(--accent-dark);
		font-size: 10px;
		font-weight: 600;
		letter-spacing: 0.02em;
		line-height: 1.6;
		vertical-align: 1px;
	}

	.fineprint {
		margin: 0;
		padding: 14px 20px 20px;
		color: var(--muted);
		font-size: 11px;
		line-height: 1.5;
	}

	@media (max-width: 420px) {
		.uses div {
			grid-template-columns: minmax(0, 1fr);
			gap: 2px;
		}
	}
</style>
