<script lang="ts">
	import { onMount } from 'svelte';
	import { bankLogos } from '$lib/bank-logos';
	import { entryLimits, eventTypes, readEntry, type CalendarEntry, type EventType } from '$lib/card-calendar';

	type CardOption = { name: string; issuer: string };
	let { cards }: { cards: CardOption[] } = $props();

	const pad = (value: number) => String(value).padStart(2, '0');
	const toKey = (year: number, month: number, day: number) => `${year}-${pad(month + 1)}-${pad(day)}`;
	const now = new Date();
	const today = toKey(now.getFullYear(), now.getMonth(), now.getDate());

	let entries = $state<CalendarEntry[]>([]);
	let loading = $state(true);
	let loadError = $state(false);
	let saving = $state(false);
	let message = $state('');
	let viewYear = $state(now.getFullYear());
	let viewMonth = $state(now.getMonth());
	let selected = $state(today);
	let form = $state<{ id: string; date: string; card: string; type: EventType; note: string; suggestion?: boolean } | null>(null);
	let confirmDelete = $state<string | null>(null);

	type Suggestion = { id: string; date: string; card: string; type: EventType; note: string; source: string; subject: string; receivedAt: string };
	type MailState = {
		worker: 'online' | 'offline';
		accounts: Array<{ source: string; connected: boolean; lastRunAt: string | null; lastSuccessAt: string | null; scanned: number; suggested: number; error: string | null }>;
		running: boolean;
		pending: Suggestion[];
	};
	let mail = $state<MailState | null>(null);
	let mailMessage = $state('');
	let mailPoll: ReturnType<typeof setTimeout> | undefined;
	const connectedAccounts = $derived(mail?.accounts.filter((account) => account.connected) ?? []);
	const accountName = (source: string) => (source === 'gmail' ? 'Gmail' : source === 'yahoo' ? 'Yahoo' : source);
	const stamp = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

	const typeOf = (id: EventType) => eventTypes.find((type) => type.id === id)!;
	const issuerByCard = $derived(new Map(cards.map((card) => [card.name.toLowerCase(), card.issuer])));
	const logoFor = (card: string) => {
		const issuer = issuerByCard.get(card.toLowerCase());
		return issuer ? bankLogos[issuer] : undefined;
	};

	// Dates are calendar days (YYYY-MM-DD); format them in UTC so no time zone shifts the day.
	const parts = (key: string) => key.split('-').map(Number) as [number, number, number];
	const asDate = (key: string) => {
		const [year, month, day] = parts(key);
		return new Date(Date.UTC(year, month - 1, day));
	};
	const longDate = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
	const shortDate = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });
	const monthTitle = $derived(
		new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(new Date(Date.UTC(viewYear, viewMonth, 1)))
	);

	const byDate = $derived.by(() => {
		const map = new Map<string, CalendarEntry[]>();
		for (const entry of entries) map.set(entry.date, [...(map.get(entry.date) ?? []), entry]);
		return map;
	});

	const cells = $derived.by(() => {
		const first = new Date(Date.UTC(viewYear, viewMonth, 1));
		const offset = first.getUTCDay();
		const count = Math.ceil((offset + new Date(Date.UTC(viewYear, viewMonth + 1, 0)).getUTCDate()) / 7) * 7;
		return Array.from({ length: count }, (_, index) => {
			const date = new Date(Date.UTC(viewYear, viewMonth, 1 - offset + index));
			const key = toKey(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
			return { key, day: date.getUTCDate(), inMonth: date.getUTCMonth() === viewMonth };
		});
	});

	const dayEntries = $derived(byDate.get(selected) ?? []);
	const upcoming = $derived(entries.filter((entry) => entry.date > today).slice(0, 4));
	const lastTwoYears = $derived.by(() => {
		const start = new Date(now);
		start.setFullYear(start.getFullYear() - 2);
		const from = toKey(start.getFullYear(), start.getMonth(), start.getDate());
		const recent = entries.filter((entry) => entry.date > from && entry.date <= today);
		return { applied: recent.filter((entry) => entry.type === 'applied').length, approved: recent.filter((entry) => entry.type === 'approved').length };
	});

	onMount(() => {
		void load();
		void loadMail();
		return () => clearTimeout(mailPoll);
	});

	async function loadMail() {
		try {
			const response = await fetch('/api/card-calendar/suggestions', { cache: 'no-store' });
			if (!response.ok) throw new Error('load failed');
			mail = await response.json();
			clearTimeout(mailPoll);
			if (mail?.running) mailPoll = setTimeout(loadMail, 4000);
		} catch {
			// Leave the email box hidden if its state can't be read; the calendar itself still works.
		}
	}

	async function checkEmail() {
		mailMessage = '';
		const response = await fetch('/api/card-calendar/import', { method: 'POST' });
		if (response.status === 429) mailMessage = 'Email was checked in the last 10 minutes.';
		else if (!response.ok) mailMessage = await errorText(response, 'Could not check email.');
		else mailMessage = '';
		await loadMail();
	}

	async function resolve(suggestion: Suggestion, action: 'accept' | 'dismiss', entry?: Omit<Suggestion, 'id' | 'source' | 'subject' | 'receivedAt'>) {
		if (saving) return false;
		saving = true;
		mailMessage = '';
		try {
			const response = await fetch(`/api/card-calendar/suggestions/${encodeURIComponent(suggestion.id)}`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ action, entry })
			});
			if (!response.ok) throw new Error(await errorText(response, 'Could not update the suggestion.'));
			const { entry: saved } = (await response.json()) as { entry: CalendarEntry | null };
			if (saved) {
				entries = [...entries.filter((item) => item.id !== saved.id), saved].toSorted((a, b) => a.date.localeCompare(b.date));
				select(saved.date);
			}
			if (mail) mail = { ...mail, pending: mail.pending.filter((item) => item.id !== suggestion.id) };
			return true;
		} catch (cause) {
			mailMessage = cause instanceof Error ? cause.message : 'Could not update the suggestion.';
			return false;
		} finally {
			saving = false;
		}
	}

	function editSuggestion(suggestion: Suggestion) {
		message = '';
		select(suggestion.date);
		form = { id: suggestion.id, date: suggestion.date, card: suggestion.card, type: suggestion.type, note: suggestion.note, suggestion: true };
	}

	async function load() {
		loading = true;
		loadError = false;
		try {
			const response = await fetch('/api/card-calendar', { cache: 'no-store' });
			if (!response.ok) throw new Error('load failed');
			entries = await response.json();
		} catch {
			loadError = true;
		} finally {
			loading = false;
		}
	}

	function moveMonth(step: number) {
		const next = new Date(Date.UTC(viewYear, viewMonth + step, 1));
		viewYear = next.getUTCFullYear();
		viewMonth = next.getUTCMonth();
	}

	function select(key: string) {
		selected = key;
		const [year, month] = parts(key);
		if (year !== viewYear || month - 1 !== viewMonth) {
			viewYear = year;
			viewMonth = month - 1;
		}
		confirmDelete = null;
	}

	function goToday() {
		select(today);
	}

	function startAdd() {
		message = '';
		form = { id: crypto.randomUUID(), date: selected, card: '', type: 'applied', note: '' };
	}

	function startEdit(entry: CalendarEntry) {
		message = '';
		confirmDelete = null;
		form = { ...entry };
	}

	async function errorText(response: Response, fallback: string) {
		const body = await response.json().catch(() => null);
		return typeof body?.message === 'string' ? body.message : fallback;
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		if (!form || saving) return;
		const checked = readEntry(form);
		if (typeof checked === 'string') {
			message = checked;
			return;
		}
		if (form.suggestion) {
			const suggestion = mail?.pending.find((item) => item.id === form?.id);
			if (suggestion && (await resolve(suggestion, 'accept', checked))) form = null;
			else if (!suggestion) form = null;
			return;
		}
		saving = true;
		message = '';
		try {
			const response = await fetch(`/api/card-calendar/${encodeURIComponent(form.id)}`, {
				method: 'PUT',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(checked)
			});
			if (!response.ok) throw new Error(await errorText(response, 'Could not save the entry. Please try again.'));
			const saved: CalendarEntry = await response.json();
			const others = entries.filter((entry) => entry.id !== saved.id);
			entries = [...others, saved].toSorted((a, b) => a.date.localeCompare(b.date));
			form = null;
			select(saved.date);
		} catch (cause) {
			message = cause instanceof Error ? cause.message : 'Could not save the entry.';
		} finally {
			saving = false;
		}
	}

	async function remove(id: string) {
		if (saving) return;
		saving = true;
		message = '';
		try {
			const response = await fetch(`/api/card-calendar/${encodeURIComponent(id)}`, { method: 'DELETE' });
			if (!response.ok) throw new Error(await errorText(response, 'Could not delete the entry.'));
			entries = entries.filter((entry) => entry.id !== id);
			confirmDelete = null;
		} catch (cause) {
			message = cause instanceof Error ? cause.message : 'Could not delete the entry.';
		} finally {
			saving = false;
		}
	}
</script>

<div class="calendar-wrap">
<div class="calendar-panel">
	<p class="public-note">
		<span>Private: only you can see these entries once signed in. Still, don't add account numbers or other sensitive details.</span>
	</p>

	{#if loadError}
		<div class="load-error">
			<span>The calendar couldn't be loaded.</span>
			<button type="button" onclick={load}>Try again</button>
		</div>
	{/if}

	<section class="month" aria-label="Calendar">
		<header class="month-head">
			<button class="nav" type="button" aria-label="Previous month" onclick={() => moveMonth(-1)}>
				<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3.5 5.5 8l4.5 4.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg>
			</button>
			<h3 aria-live="polite">{monthTitle}</h3>
			<button class="nav" type="button" aria-label="Next month" onclick={() => moveMonth(1)}>
				<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.5 10.5 8 6 12.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg>
			</button>
			<button class="today" type="button" onclick={goToday}>Today</button>
		</header>
		<div class="weekdays" aria-hidden="true">
			{#each ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as weekday (weekday)}<span>{weekday}</span>{/each}
		</div>
		<div class="grid">
			{#each cells as cell (cell.key)}
				{@const items = byDate.get(cell.key) ?? []}
				<button
					type="button"
					class="day"
					class:outside={!cell.inMonth}
					class:is-today={cell.key === today}
					aria-pressed={cell.key === selected}
					aria-label="{longDate.format(asDate(cell.key))}{items.length ? `, ${items.length} ${items.length === 1 ? 'entry' : 'entries'}` : ''}"
					onclick={() => select(cell.key)}
				>
					<span class="number">{cell.day}</span>
					{#if items.length}
						<span class="dots" aria-hidden="true">
							{#each items.slice(0, 3) as item (item.id)}<i style:background={typeOf(item.type).color}></i>{/each}
							{#if items.length > 3}<b>+{items.length - 3}</b>{/if}
						</span>
					{/if}
				</button>
			{/each}
		</div>
		<ul class="legend" aria-label="Event types">
			{#each eventTypes as type (type.id)}<li><i style:background={type.color}></i>{type.label}</li>{/each}
		</ul>
	</section>

	{#if mail && (connectedAccounts.length || mail.pending.length || mail.accounts.some((account) => account.lastRunAt))}
		<section class="inbox" aria-labelledby="inbox-title">
			<header class="inbox-head">
				<h3 id="inbox-title">From your email{#if mail.pending.length}<span class="count">{mail.pending.length}</span>{/if}</h3>
				<button class="check" type="button" onclick={checkEmail} disabled={mail.running || !connectedAccounts.length}>
					{mail.running ? 'Checking…' : 'Check email now'}
				</button>
			</header>
			<ul class="accounts">
				{#if mail.worker === 'offline'}
					<li class="bad"><strong>Email reader</strong> offline — it restarts automatically; try again in a minute.</li>
				{/if}
				{#each mail.accounts as account (account.source)}
					<li class:off={!account.connected} class:bad={!!account.error}>
						<strong>{accountName(account.source)}</strong>
						{#if !account.connected}
							not connected
						{:else if account.error}
							{account.error}
						{:else if account.lastSuccessAt}
							checked {stamp.format(new Date(account.lastSuccessAt))} · {account.scanned} bank emails, {account.suggested} new
						{:else}
							connected, not checked yet
						{/if}
					</li>
				{/each}
			</ul>
			{#if mail.pending.length}
				<ul class="suggestions">
					{#each mail.pending as suggestion (suggestion.id)}
						{@const type = typeOf(suggestion.type)}
						<li style:--type-color={type.color}>
							<div class="suggestion-main">
								<span class="type"><i></i>{type.label} · {shortDate.format(asDate(suggestion.date))}</span>
								<strong class="card">
									{#if logoFor(suggestion.card)}<img src={logoFor(suggestion.card)} alt="" width="18" height="18" />{/if}
									{suggestion.card}
								</strong>
								<span class="subject">{accountName(suggestion.source)}: “{suggestion.subject}”</span>
							</div>
							<div class="suggestion-actions">
								<button class="accept" type="button" onclick={() => resolve(suggestion, 'accept')} disabled={saving || !!form}>Add</button>
								<button type="button" onclick={() => editSuggestion(suggestion)} disabled={saving || !!form}>Edit</button>
								<button type="button" onclick={() => resolve(suggestion, 'dismiss')} disabled={saving || !!form}>Dismiss</button>
							</div>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="muted">No new card emails to review.</p>
			{/if}
			{#if mailMessage}<p class="form-error" role="alert">{mailMessage}</p>{/if}
		</section>
	{/if}

	<section class="day-panel" aria-labelledby="selected-day">
		<header class="day-head">
			<h3 id="selected-day">{longDate.format(asDate(selected))}</h3>
			{#if !form}
				<button class="add" type="button" onclick={startAdd} disabled={loading || loadError}>
					<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3.5v9M3.5 8h9" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" /></svg>
					Add entry
				</button>
			{/if}
		</header>

		{#if form}
			<form class="entry-form" onsubmit={save}>
				<label>
					<span>Date</span>
					<input type="date" bind:value={form.date} required min="2000-01-01" max="2100-12-31" />
				</label>
				<label>
					<span>Event</span>
					<select bind:value={form.type}>
						{#each eventTypes as type (type.id)}<option value={type.id}>{type.label} · {type.zh}</option>{/each}
					</select>
				</label>
				<label class="wide">
					<span>Card</span>
					<input bind:value={form.card} list="calendar-cards" maxlength={entryLimits.card} placeholder="Pick a card or type any name" required />
					<datalist id="calendar-cards">
						{#each cards as card (card.name)}<option value={card.name}>{card.issuer}</option>{/each}
					</datalist>
				</label>
				<label class="wide">
					<span>Note</span>
					<textarea bind:value={form.note} rows="3" maxlength={entryLimits.note} placeholder="e.g. applied online, instant approval, bonus spend due by March"></textarea>
				</label>
				{#if message}<p class="form-error" role="alert">{message}</p>{/if}
				<div class="form-actions">
					{#if form.suggestion}<span class="from-email">From an email suggestion</span>{/if}
					<button class="secondary" type="button" onclick={() => ((form = null), (message = ''))} disabled={saving}>Cancel</button>
					<button class="primary" type="submit" disabled={saving}>{saving ? 'Saving…' : form.suggestion ? 'Add to calendar' : 'Save'}</button>
				</div>
			</form>
		{/if}

		{#if loading}
			<p class="muted">Loading…</p>
		{:else if dayEntries.length}
			<ul class="entries">
				{#each dayEntries as entry (entry.id)}
					{@const type = typeOf(entry.type)}
					<li>
						<span class="type" style:--type-color={type.color}><i></i>{type.label}{#if entry.source && entry.source !== 'manual'}<em class="via">via {entry.source}</em>{/if}</span>
						<div class="entry-main">
							<strong class="card">
								{#if logoFor(entry.card)}<img src={logoFor(entry.card)} alt="" width="18" height="18" />{/if}
								{entry.card}
							</strong>
							{#if entry.note}<p class="note">{entry.note}</p>{/if}
						</div>
						<div class="entry-actions">
							{#if confirmDelete === entry.id}
								<button class="danger" type="button" onclick={() => remove(entry.id)} disabled={saving}>Delete</button>
								<button type="button" onclick={() => (confirmDelete = null)}>Keep</button>
							{:else}
								<button type="button" onclick={() => startEdit(entry)} disabled={saving || !!form}>Edit</button>
								<button type="button" onclick={() => (confirmDelete = entry.id)} disabled={saving || !!form}>Delete</button>
							{/if}
						</div>
					</li>
				{/each}
			</ul>
		{:else if !form}
			<p class="muted">No entries on this day.</p>
		{/if}
		{#if message && !form}<p class="form-error" role="alert">{message}</p>{/if}
	</section>

	{#if !loading && entries.length}
		<section class="summary" aria-label="Summary">
			<p>
				<strong>Last 24 months:</strong>
				{lastTwoYears.applied} applied · {lastTwoYears.approved} approved
			</p>
			{#if upcoming.length}
				<h3>Coming up</h3>
				<ul>
					{#each upcoming as entry (entry.id)}
						<li>
							<button type="button" onclick={() => select(entry.date)}>
								<i style:background={typeOf(entry.type).color}></i>
								<span class="when">{shortDate.format(asDate(entry.date))}</span>
								<span>{typeOf(entry.type).label}: {entry.card}</span>
							</button>
						</li>
					{/each}
				</ul>
			{/if}
		</section>
	{/if}
</div>
</div>

<style>
	.calendar-wrap {
		container-type: inline-size;
	}

	.calendar-panel {
		display: grid;
		gap: 14px;
		font-size: 13px;
	}

	.month,
	.inbox,
	.day-panel,
	.summary {
		padding: 16px 18px;
		border: 1px solid var(--line);
		border-radius: 18px;
		background: var(--paper);
	}

	/* Wide: month grid on the left, selected day and summary on the right. */
	@container (min-width: 760px) {
		.calendar-panel {
			grid-template-columns: minmax(0, 1.4fr) minmax(280px, 1fr);
			/* note | (load error) | email | day panel | summary | filler: the month spans the rows beside them,
			   so the right-hand boxes stack tightly instead of stretching to the calendar's height. */
			grid-template-rows: auto auto auto auto auto 1fr;
			align-items: start;
		}

		.public-note {
			grid-row: 1;
			grid-column: 1 / -1;
		}

		.load-error {
			grid-row: 2;
			grid-column: 1 / -1;
		}

		.month {
			grid-row: 3 / 7;
			grid-column: 1;
		}

		.inbox {
			grid-row: 3;
			grid-column: 2;
		}

		.day-panel {
			grid-row: 4;
			grid-column: 2;
		}

		.summary {
			grid-row: 5;
			grid-column: 2;
		}

		.day {
			min-height: 56px;
		}
	}

	.via {
		margin-left: 4px;
		font-style: normal;
		font-weight: 500;
		text-transform: none;
		letter-spacing: 0;
	}

	.inbox {
		display: grid;
		gap: 10px;
		min-width: 0;
	}

	.inbox-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
	}

	.inbox-head h3 {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}

	.count {
		min-width: 18px;
		padding: 0 6px;
		border-radius: 999px;
		background: var(--ink);
		color: var(--on-accent);
		font-size: 11px;
		line-height: 18px;
		text-align: center;
	}

	.check {
		padding: 5px 11px;
		border: 1px solid var(--line);
		border-radius: 999px;
		background: transparent;
		font-size: 12px;
	}

	.accounts {
		display: grid;
		gap: 2px;
		margin: 0;
		padding: 0;
		color: var(--muted);
		font-size: 11.5px;
		list-style: none;
	}

	.accounts strong {
		margin-right: 4px;
		color: var(--ink);
	}

	.accounts .off {
		opacity: 0.7;
	}

	.accounts .bad {
		color: #9b3d36;
	}

	.suggestions {
		display: grid;
		gap: 8px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.suggestions li {
		display: grid;
		gap: 8px;
		padding: 10px 12px;
		border: 1px dashed var(--line);
		border-left: 3px solid var(--type-color);
		border-radius: 10px;
		background: color-mix(in srgb, var(--paper), #fff 20%);
	}

	.suggestion-main {
		display: grid;
		gap: 3px;
		min-width: 0;
	}

	.subject {
		color: var(--muted);
		font-size: 12px;
		overflow-wrap: anywhere;
	}

	.suggestion-actions {
		display: flex;
		gap: 6px;
		font-size: 12px;
	}

	.suggestion-actions button {
		padding: 4px 10px;
		border: 1px solid var(--line);
		border-radius: 999px;
		background: transparent;
	}

	.suggestion-actions .accept {
		border-color: var(--ink);
		background: var(--ink);
		color: var(--on-accent);
		font-weight: 600;
	}

	.from-email {
		margin-right: auto;
		color: var(--muted);
		font-size: 12px;
		align-self: center;
	}

	.public-note {
		margin: 0;
		padding: 10px 14px;
		border-radius: 12px;
		background: #ead9c4;
		color: var(--accent-dark);
		font-size: 11.5px;
		line-height: 1.45;
	}

	.load-error {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		color: #9b3d36;
	}

	button {
		font: inherit;
		color: inherit;
		cursor: pointer;
	}

	button:disabled {
		cursor: default;
		opacity: 0.5;
	}

	.month-head {
		display: flex;
		align-items: center;
		gap: 6px;
		margin-bottom: 8px;
	}

	h3 {
		margin: 0;
		font-size: 14px;
		font-weight: 600;
	}

	.month-head h3 {
		min-width: 128px;
		text-align: center;
	}

	.nav {
		display: grid;
		place-items: center;
		width: 28px;
		height: 28px;
		padding: 0;
		border: 1px solid var(--line);
		border-radius: 50%;
		background: transparent;
	}

	.nav svg {
		width: 14px;
		height: 14px;
	}

	.today {
		margin-left: auto;
		padding: 4px 10px;
		border: 1px solid var(--line);
		border-radius: 999px;
		background: transparent;
		font-size: 12px;
	}

	.nav:hover,
	.today:hover {
		background: color-mix(in srgb, var(--paper), var(--ink) 6%);
	}

	.weekdays,
	.grid {
		display: grid;
		grid-template-columns: repeat(7, minmax(0, 1fr));
		gap: 3px;
	}

	.weekdays span {
		padding-bottom: 4px;
		color: var(--muted);
		font-size: 10.5px;
		font-weight: 600;
		text-align: center;
		text-transform: uppercase;
	}

	.day {
		position: relative;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: flex-start;
		gap: 3px;
		aspect-ratio: 1 / 0.9;
		min-height: 38px;
		padding: 5px 2px;
		border: 1px solid transparent;
		border-radius: 8px;
		background: color-mix(in srgb, var(--paper), #fff 35%);
		font-variant-numeric: tabular-nums;
	}

	.day:hover {
		border-color: var(--line);
	}

	.day.outside {
		background: transparent;
		color: color-mix(in srgb, var(--muted), transparent 35%);
	}

	.day.is-today .number {
		display: grid;
		place-items: center;
		width: 22px;
		height: 22px;
		border-radius: 50%;
		background: var(--ink);
		color: var(--on-accent);
		font-weight: 600;
	}

	.day[aria-pressed='true'] {
		border-color: var(--ink);
		box-shadow: inset 0 0 0 1px var(--ink);
	}

	.number {
		line-height: 22px;
	}

	.dots {
		display: flex;
		align-items: center;
		gap: 2px;
	}

	.dots i,
	.legend i,
	.summary i {
		display: inline-block;
		width: 7px;
		height: 7px;
		border-radius: 50%;
	}

	.dots b {
		font-size: 9px;
		font-weight: 600;
		line-height: 1;
	}

	.legend {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 12px;
		margin: 10px 0 0;
		padding: 0;
		color: var(--muted);
		font-size: 11px;
		list-style: none;
	}

	.legend li {
		display: inline-flex;
		align-items: center;
		gap: 5px;
	}

	.day-panel {
		min-width: 0;
	}

	.day-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		margin-bottom: 10px;
	}

	.add,
	.primary {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		padding: 6px 12px;
		border: 0;
		border-radius: 999px;
		background: var(--ink);
		color: var(--on-accent);
		font-weight: 600;
	}

	.add svg {
		width: 13px;
		height: 13px;
	}

	.add:hover:not(:disabled),
	.primary:hover:not(:disabled) {
		background: var(--accent-dark);
	}

	.entry-form {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 10px;
		margin-bottom: 12px;
		padding: 12px;
		border: 1px solid var(--line);
		border-radius: 10px;
		background: color-mix(in srgb, var(--paper), #fff 30%);
	}

	.entry-form label {
		display: grid;
		gap: 4px;
	}

	.entry-form label.wide,
	.form-error,
	.form-actions {
		grid-column: 1 / -1;
	}

	.entry-form label span {
		color: var(--muted);
		font-size: 11px;
		font-weight: 600;
		letter-spacing: 0.04em;
		text-transform: uppercase;
	}

	.entry-form input,
	.entry-form select,
	.entry-form textarea {
		width: 100%;
		min-width: 0;
		padding: 7px 9px;
		border: 1px solid var(--line);
		border-radius: 8px;
		background: #fbf6ee;
		color: var(--ink);
		font: inherit;
	}

	.entry-form textarea {
		resize: vertical;
	}

	.form-actions {
		display: flex;
		justify-content: flex-end;
		gap: 8px;
	}

	.secondary,
	.entry-actions button {
		padding: 5px 11px;
		border: 1px solid var(--line);
		border-radius: 999px;
		background: transparent;
	}

	.secondary:hover:not(:disabled),
	.entry-actions button:hover:not(:disabled) {
		background: color-mix(in srgb, var(--paper), var(--ink) 6%);
	}

	.entry-actions .danger {
		border-color: #c0605a;
		color: #9b3d36;
	}

	.form-error {
		margin: 0;
		color: #9b3d36;
	}

	.muted {
		margin: 0;
		color: var(--muted);
	}

	.entries {
		display: grid;
		gap: 8px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.entries li {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: 6px 10px;
		padding: 10px 12px;
		border: 1px solid var(--line);
		border-left: 3px solid var(--type-color, var(--line));
		border-radius: 10px;
		background: color-mix(in srgb, var(--paper), #fff 30%);
	}

	.type {
		grid-column: 1 / -1;
		display: inline-flex;
		align-items: center;
		gap: 5px;
		color: var(--muted);
		font-size: 11px;
		font-weight: 600;
		letter-spacing: 0.04em;
		text-transform: uppercase;
	}

	.type i {
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: var(--type-color);
	}

	.entry-main {
		min-width: 0;
	}

	.card {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font-weight: 600;
	}

	.card img {
		border: 1px solid var(--line);
		border-radius: 4px;
		background: #fff;
		object-fit: contain;
	}

	.note {
		margin: 4px 0 0;
		color: var(--muted);
		line-height: 1.45;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}

	.entry-actions {
		display: flex;
		align-items: flex-start;
		gap: 6px;
		font-size: 12px;
	}

	.summary {
		display: grid;
		gap: 8px;
	}

	.summary p {
		margin: 0;
	}

	.summary ul {
		display: grid;
		gap: 2px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.summary li button {
		display: flex;
		align-items: center;
		gap: 8px;
		width: 100%;
		padding: 5px 6px;
		border: 0;
		border-radius: 6px;
		background: transparent;
		text-align: left;
	}

	.summary li button:hover {
		background: color-mix(in srgb, var(--paper), var(--ink) 6%);
	}

	.when {
		min-width: 92px;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}

	@media (max-width: 420px) {
		.entry-form {
			grid-template-columns: minmax(0, 1fr);
		}

		.month-head h3 {
			min-width: 0;
			flex: 1;
		}
	}
</style>
