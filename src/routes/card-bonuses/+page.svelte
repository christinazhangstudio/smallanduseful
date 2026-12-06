<script lang="ts">
	import { onDestroy } from 'svelte';
	import type { BonusState, CardResult, Offer } from '$lib/card-bonuses';
	import { pointsCheckedOn, pointsPrograms, type Cell } from '$lib/points-programs';

	let { data } = $props();

	// svelte-ignore state_referenced_locally
	let bonusState = $state<BonusState | null>(data.state);
	let sort = $state<'size' | 'spend' | 'issuer'>('size');
	let starting = $state(false);
	let message = $state('');
	let now = $state(Date.now());
	let poll: ReturnType<typeof setTimeout> | undefined;

	const clock = setInterval(() => (now = Date.now()), 30_000);
	onDestroy(() => {
		clearInterval(clock);
		clearTimeout(poll);
	});

	const latest = $derived(bonusState?.latest ?? null);
	const running = $derived(bonusState?.running ?? false);
	const waitMinutes = $derived(
		bonusState?.availableAt ? Math.max(0, Math.ceil((Date.parse(bonusState.availableAt) - now) / 60_000)) : 0
	);

	// Points and miles are counted at 1¢ each purely to put cash and points offers in one order.
	const size = (offer: Offer) => (offer.unit === 'cash' ? offer.amount : offer.amount / 100);
	const found = $derived(
		(latest?.cards ?? [])
			.filter((card): card is CardResult & { offer: Offer } => card.status === 'ok' && card.offer !== null)
			.toSorted((a, b) =>
				sort === 'spend'
					? (a.offer.spend ?? Infinity) - (b.offer.spend ?? Infinity) || size(b.offer) - size(a.offer)
					: sort === 'issuer'
						? a.issuer.localeCompare(b.issuer) || size(b.offer) - size(a.offer)
						: size(b.offer) - size(a.offer)
			)
	);
	const missed = $derived((latest?.cards ?? []).filter((card) => card.status !== 'ok' || !card.offer));
	const manualByIssuer = $derived(
		Object.entries(
			Object.groupBy(bonusState?.manual ?? [], (card) => card.issuer) as Record<string, BonusState['manual']>
		)
	);

	const timeFormat = new Intl.DateTimeFormat('en-US', {
		timeZone: 'America/Chicago',
		month: 'short',
		day: 'numeric',
		hour: 'numeric',
		minute: '2-digit',
		timeZoneName: 'short'
	});
	const dayFormat = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric' });
	const checkedLabel = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' }).format(
		new Date(pointsCheckedOn + 'T12:00:00Z')
	);

	// Bank icons from each bank's own site, kept in static/banks.
	const logos: Record<string, string> = {
		Chase: '/banks/chase.jpg',
		'Capital One': '/banks/capital-one.png',
		Discover: '/banks/discover.png',
		'Wells Fargo': '/banks/wells-fargo.png',
		'U.S. Bank': '/banks/us-bank.png'
	};

	function amount(offer: { amount: number | null; unit: Offer['unit'] | null }) {
		if (offer.amount === null || offer.unit === null) return '';
		return offer.unit === 'cash' ? `$${offer.amount.toLocaleString('en-US')}` : `${offer.amount.toLocaleString('en-US')} ${offer.unit}`;
	}

	function requirement(offer: Offer) {
		if (offer.spend === null) return 'Spending requirement not stated on the page';
		const window = offer.window ? ` in ${offer.window.count} ${offer.window.count === 1 ? offer.window.unit.slice(0, -1) : offer.window.unit}` : '';
		return `Spend $${offer.spend.toLocaleString('en-US')}${window}`;
	}

	const reasons: Record<CardResult['status'], string> = {
		ok: '',
		'not-found': 'Offer not found on the page',
		blocked: 'The bank asked not to be read automatically',
		error: 'The page could not be loaded'
	};

	async function refresh() {
		const response = await fetch('/api/card-bonuses', { cache: 'no-store' });
		if (!response.ok) throw new Error('Could not load results');
		bonusState = await response.json();
	}

	function watch() {
		clearTimeout(poll);
		poll = setTimeout(async () => {
			try {
				await refresh();
			} catch {
				// Keep showing the last known results; try again on the next tick.
			}
			if (bonusState?.running) watch();
		}, 4000);
	}

	$effect(() => {
		if (running) watch();
	});

	async function checkNow() {
		starting = true;
		message = '';
		try {
			const response = await fetch('/api/card-bonuses/check', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
			const body = await response.json().catch(() => null);
			if (body?.state) bonusState = body.state;
			if (response.status === 429) message = 'A check ran recently, so this one was skipped.';
			else if (!response.ok) message = 'Could not start a check. Please try again.';
		} catch {
			message = 'Could not start a check. Please try again.';
		} finally {
			starting = false;
		}
	}
</script>

<svelte:head>
	<title>Card bonuses · 开卡奖励 — Small Useful Page 小万事页</title>
	<meta
		name="description"
		content="Weekly check of public credit card sign-up bonuses, read directly from bank websites. 每周检查银行官网公开的信用卡开卡奖励。"
	/>
</svelte:head>

<div class="site-shell">
	<main>
		<section class="intro">
			<p class="eyebrow"><span>03 / card bonuses</span><span lang="zh-Hans">信用卡</span></p>
			<h1><span>Card bonuses</span><span lang="zh-Hans">开卡奖励</span></h1>
			<p class="lede">
				<span>Public sign-up offers, read straight from bank websites every week.</span>
				<span lang="zh-Hans">每周直接从银行官网读取公开的开卡奖励。</span>
			</p>
		</section>

		<section class="status" aria-live="polite">
			<div class="status-copy">
				{#if running}
					<strong><span>Checking bank pages…</span><span lang="zh-Hans">正在检查…</span></strong>
					<span class="muted">This takes about a minute. Results appear here when it finishes.</span>
				{:else if latest}
					<strong><span>Last checked {timeFormat.format(new Date(latest.finishedAt))}</span></strong>
					<span class="muted">
						{latest.trigger === 'scheduled' ? 'Weekly check' : 'On-demand check'} · runs every Monday at 9 AM CT
					</span>
				{:else if bonusState}
					<strong><span>No checks yet</span><span lang="zh-Hans">尚未检查</span></strong>
					<span class="muted">Runs every Monday at 9 AM CT, or start one now.</span>
				{:else}
					<strong><span>Results are unavailable right now</span><span lang="zh-Hans">暂时无法加载</span></strong>
					<span class="muted">The results database could not be reached. Try reloading in a moment.</span>
				{/if}
				{#if message}<span class="note">{message}</span>{/if}
			</div>
			<button
				class="check"
				type="button"
				onclick={checkNow}
				disabled={!bonusState || running || starting || waitMinutes > 0}
			>
				{#if running || starting}
					<span>Checking</span><span lang="zh-Hans">检查中</span>
				{:else if waitMinutes > 0}
					<span>Available in {waitMinutes} min</span>
				{:else}
					<span>Check now</span><span lang="zh-Hans">立即检查</span>
				{/if}
			</button>
		</section>

		{#if latest}
			<section class="panel" aria-labelledby="offers-heading">
				<header class="panel-head">
					<h2 id="offers-heading"><span>From bank websites</span><span lang="zh-Hans">银行官网</span></h2>
					<label class="sort">
						<span>Sort</span>
						<select bind:value={sort}>
							<option value="size">Biggest bonus</option>
							<option value="spend">Lowest spend</option>
							<option value="issuer">Bank</option>
						</select>
					</label>
				</header>
				{#if found.length}
					<ul class="offers">
						{#each found as card (card.id)}
							<li>
								{#if logos[card.issuer]}
									<img class="logo" src={logos[card.issuer]} alt="{card.issuer} logo" width="36" height="36" loading="lazy" />
								{:else}
									<span class="logo fallback" aria-hidden="true">{card.issuer.charAt(0)}</span>
								{/if}
								<div class="bonus">
									<strong>{amount(card.offer)}</strong>
									<span>{requirement(card.offer)}</span>
								</div>
								<div class="card-copy">
									<a class="card-name" href={card.url} target="_blank" rel="external noopener">
										{card.name}
										<svg class="external" viewBox="0 0 16 16" aria-hidden="true">
											<path d="M6 3.5H3.5v9h9V10M8.5 3.5H12.5V7.5M12.2 3.8 7 9" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
										</svg>
									</a>
									<span class="issuer">{card.issuer}</span>
									<q>{card.offer.text}</q>
								</div>
							</li>
						{/each}
					</ul>
				{/if}
				{#if missed.length}
					<div class="missed">
						<h3><span>Couldn't read this time</span><span lang="zh-Hans">本次未能读取</span></h3>
						<ul>
							{#each missed as card (card.id)}
								<li>
									<a href={card.url} target="_blank" rel="external noopener">{card.name}</a>
									<span class="muted" title={card.detail}>{reasons[card.status]}</span>
								</li>
							{/each}
						</ul>
					</div>
				{/if}
				<p class="fineprint">
					“Biggest bonus” counts points and miles at 1¢ each, only to compare them with cash offers.
				</p>
			</section>

			<section class="panel" aria-labelledby="points-heading">
				<header class="panel-head">
					<h2 id="points-heading"><span>How points convert</span><span lang="zh-Hans">点数换算</span></h2>
					<span class="muted small">Value of one point or mile, as set by each bank</span>
				</header>
				<div class="table-wrap">
					<table class="points">
						<thead>
							<tr>
								<th scope="col">Currency</th>
								<th scope="col">As cash</th>
								<th scope="col">Bank travel site</th>
								<th scope="col">Transfers to airlines and hotels</th>
							</tr>
						</thead>
						<tbody>
							{#each pointsPrograms as program (program.currency)}
								<tr>
									<th scope="row">
										<span class="currency">{program.currency}</span>
										<span class="cards-here">{program.cards}</span>
										<a class="source" href={program.source.url} target="_blank" rel="external noopener">{program.source.label}</a>
									</th>
									<td data-label="As cash">{@render cell(program.cash)}</td>
									<td data-label="Bank travel site">{@render cell(program.travel)}</td>
									<td data-label="Transfers">
										{@render cell(program.transfers)}
										{#if program.note}<span class="cell-note">{@render cell(program.note)}</span>{/if}
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
				<p class="fineprint">
					Fixed redemption rates only, not estimates of what transfers could be worth. Checked on the linked bank pages on {checkedLabel}; values marked
					<span class="reported">reported</span> come from credit card news coverage because the bank's card page doesn't state them.
				</p>
			</section>

			<section class="panel" aria-labelledby="news-heading">
				<header class="panel-head">
					<h2 id="news-heading"><span>Spotted in the news</span><span lang="zh-Hans">新闻里的优惠</span></h2>
					<span class="muted small">Last 90 days · {latest.feed.source}</span>
				</header>
				{#if latest.feed.roundup}
					<a class="roundup" href={latest.feed.roundup.link} target="_blank" rel="external noopener">
						{latest.feed.roundup.title}
					</a>
				{/if}
				{#if latest.feed.items.length}
					<ul class="news">
						{#each latest.feed.items as item (item.link)}
							<li>
								<time datetime={item.published}>{dayFormat.format(new Date(item.published))}</time>
								<a href={item.link} target="_blank" rel="external noopener">{item.title}</a>
								{#each item.labels as label (label)}<span class="label">{label}</span>{/each}
							</li>
						{/each}
					</ul>
				{:else}
					<p class="empty muted">
						{latest.feed.status === 'ok' ? 'No new sign-up bonus posts in the last 90 days.' : `The news feed could not be read: ${latest.feed.detail ?? 'unknown error'}.`}
					</p>
				{/if}
			</section>
		{/if}

		{#if bonusState?.manual.length}
			<section class="panel" aria-labelledby="manual-heading">
				<header class="panel-head">
					<h2 id="manual-heading"><span>Check by hand</span><span lang="zh-Hans">需手动查看</span></h2>
				</header>
				<p class="manual-note muted">
					These banks load or personalise offers in the browser, so they can't be read reliably without a model or browser automation.
				</p>
				<dl class="manual">
					{#each manualByIssuer as [issuer, cards] (issuer)}
						<dt>{issuer}</dt>
						<dd>
							{#each cards as card, index (card.id)}{#if index}{' · '}{/if}<a href={card.url} target="_blank" rel="external noopener">{card.name}</a>{/each}
						</dd>
					{/each}
				</dl>
			</section>
		{/if}
	</main>
</div>

{#snippet cell(value: Cell)}
	{value.text}{#if value.reported}{' '}<span class="reported">reported</span>{/if}
{/snippet}

<style>
	.site-shell {
		width: min(100%, 960px);
		min-height: 100%;
		margin: 0 auto;
		padding-inline: clamp(16px, 3vw, 40px);
	}

	main {
		width: 100%;
		min-width: 0;
		padding: clamp(28px, 5vw, 56px) 0 clamp(40px, 7vw, 72px);
	}

	.intro {
		margin-bottom: 26px;
	}

	.eyebrow,
	.lede,
	h2,
	h3,
	.check,
	.status-copy strong {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 6px;
	}

	.eyebrow {
		margin: 0 0 9px;
		color: var(--accent-dark);
		font-size: 12px;
		font-weight: 600;
		letter-spacing: 0.08em;
		text-transform: uppercase;
	}

	h1 {
		margin: 0;
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 10px;
		font-size: clamp(34px, 4.6vw + 1rem, 72px);
		font-weight: 500;
		letter-spacing: -0.065em;
		line-height: 0.95;
	}

	h1 [lang='zh-Hans'] {
		font-size: 0.28em;
	}

	.lede {
		margin: 14px 0 0;
		color: var(--muted);
		font-size: 15px;
	}

	.muted {
		color: var(--muted);
	}

	.small {
		font-size: 12px;
	}

	.status {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 14px 20px;
		padding: 18px 20px;
		border: 1px solid var(--line);
		border-radius: 18px;
		background: var(--paper);
	}

	.status-copy {
		display: grid;
		gap: 4px;
		min-width: 0;
		font-size: 13px;
	}

	.status-copy strong {
		font-size: 15px;
		font-weight: 600;
	}

	.note {
		color: var(--accent-dark);
	}

	.check {
		padding: 10px 18px;
		border: 0;
		border-radius: 999px;
		background: var(--ink);
		color: var(--on-accent);
		font-size: 14px;
		font-weight: 600;
		cursor: pointer;
		transition: background 160ms ease;
	}

	.check [lang='zh-Hans'] {
		color: inherit;
		opacity: 0.8;
	}

	.check:hover:not(:disabled) {
		background: var(--accent-dark);
	}

	.check:disabled {
		cursor: default;
		opacity: 0.55;
	}

	.panel {
		margin-top: 16px;
		border: 1px solid var(--line);
		border-radius: 18px;
		background: var(--paper);
		overflow: hidden;
	}

	.panel-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		padding: 16px 20px;
		border-bottom: 1px solid var(--line);
	}

	h2 {
		margin: 0;
		font-size: 16px;
		font-weight: 600;
	}

	.sort {
		display: flex;
		align-items: center;
		gap: 8px;
		color: var(--muted);
		font-size: 13px;
	}

	.sort select {
		padding: 5px 8px;
		border: 1px solid var(--line);
		border-radius: 8px;
		background: #f1e7d8;
		color: var(--ink);
		font: inherit;
	}

	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.offers li {
		display: grid;
		grid-template-columns: 36px minmax(150px, 190px) minmax(0, 1fr);
		align-items: center;
		gap: 8px 18px;
		padding: 14px 20px;
		border-bottom: 1px solid var(--line);
	}

	.logo {
		width: 36px;
		height: 36px;
		border: 1px solid var(--line);
		border-radius: 9px;
		background: #fff;
		object-fit: contain;
	}

	.logo.fallback {
		display: grid;
		place-items: center;
		background: #f1e7d8;
		color: var(--muted);
		font-weight: 600;
	}

	.card-copy {
		display: grid;
		gap: 3px;
		min-width: 0;
	}

	.card-name {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		width: fit-content;
		color: var(--ink);
		font-weight: 600;
		text-decoration: none;
	}

	.card-name:hover {
		text-decoration: underline;
	}

	.external {
		width: 12px;
		height: 12px;
		flex: 0 0 auto;
	}

	.issuer {
		color: var(--muted);
		font-size: 12px;
	}

	q {
		color: var(--muted);
		font-size: 12px;
		line-height: 1.45;
	}

	.bonus {
		display: grid;
		gap: 2px;
	}

	.bonus strong {
		font-size: 20px;
		font-weight: 600;
		letter-spacing: -0.02em;
		white-space: nowrap;
	}

	.bonus span {
		color: var(--muted);
		font-size: 12px;
	}

	.missed {
		padding: 14px 20px;
		border-bottom: 1px solid var(--line);
	}

	h3 {
		margin: 0 0 8px;
		font-size: 13px;
		font-weight: 600;
	}

	.missed li,
	.news li {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 4px 10px;
		padding: 4px 0;
		font-size: 13px;
	}

	a {
		color: var(--ink);
	}

	.fineprint {
		margin: 0;
		padding: 12px 20px;
		color: var(--muted);
		font-size: 11px;
	}

	.roundup {
		display: block;
		padding: 12px 20px;
		border-bottom: 1px solid var(--line);
		font-size: 13px;
		font-weight: 600;
	}

	.news {
		padding: 10px 20px 14px;
	}

	.news time {
		min-width: 48px;
		color: var(--muted);
		font-size: 12px;
		font-variant-numeric: tabular-nums;
	}

	.news a {
		flex: 1 1 260px;
		min-width: 0;
	}

	.label {
		padding: 1px 7px;
		border-radius: 999px;
		background: #ead9c4;
		color: var(--accent-dark);
		font-size: 11px;
		font-weight: 600;
	}

	.table-wrap {
		overflow-x: auto;
	}

	.points {
		width: 100%;
		border-collapse: collapse;
		font-size: 13px;
		line-height: 1.45;
	}

	.points th,
	.points td {
		padding: 12px 14px;
		border-bottom: 1px solid var(--line);
		text-align: left;
		vertical-align: top;
	}

	.points th:first-child {
		padding-left: 20px;
	}

	.points th:last-child,
	.points td:last-child {
		padding-right: 20px;
	}

	.points thead th {
		color: var(--muted);
		font-size: 11px;
		font-weight: 600;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		white-space: nowrap;
	}

	.points tbody th {
		width: 30%;
		font-weight: 400;
	}

	.points tbody td {
		width: 23%;
	}

	.currency,
	.cards-here,
	.source,
	.cell-note {
		display: block;
	}

	.currency {
		font-weight: 600;
	}

	.cards-here,
	.cell-note {
		margin-top: 3px;
		color: var(--muted);
		font-size: 12px;
	}

	.source {
		margin-top: 4px;
		width: fit-content;
		font-size: 12px;
	}

	.reported {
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

	.empty,
	.manual-note {
		margin: 0;
		padding: 14px 20px 0;
		font-size: 13px;
	}

	.empty {
		padding-bottom: 14px;
	}

	.manual {
		display: grid;
		grid-template-columns: max-content minmax(0, 1fr);
		gap: 8px 16px;
		margin: 0;
		padding: 14px 20px 18px;
		font-size: 13px;
	}

	.manual dt {
		font-weight: 600;
	}

	.manual dd {
		margin: 0;
	}

	@media (max-width: 640px) {
		/* Stack each table row into a labelled block. */
		.points thead {
			display: none;
		}

		.points,
		.points tbody,
		.points tr,
		.points tbody th,
		.points tbody td {
			display: block;
			width: auto;
		}

		.points tr {
			padding: 12px 20px;
			border-bottom: 1px solid var(--line);
		}

		.points tbody th,
		.points td {
			padding: 0;
			border: 0;
		}

		.points tbody th:first-child {
			padding-left: 0;
		}

		.points td {
			margin-top: 8px;
		}

		.points td::before {
			content: attr(data-label);
			display: block;
			color: var(--muted);
			font-size: 10px;
			font-weight: 600;
			letter-spacing: 0.06em;
			text-transform: uppercase;
		}

		.points td:last-child {
			padding-right: 0;
		}
		.offers li {
			grid-template-columns: 36px minmax(0, 1fr);
			align-items: start;
		}

		.card-copy {
			grid-column: 2;
		}

		.manual {
			grid-template-columns: minmax(0, 1fr);
		}

		.manual dd {
			margin-bottom: 6px;
		}
	}
</style>
