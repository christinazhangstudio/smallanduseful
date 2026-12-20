<script lang="ts">
	import { enhance } from '$app/forms';
	import CalendarPanel from './CalendarPanel.svelte';

	let { data, form } = $props();
	let busy = $state(false);
</script>

<svelte:head>
	<title>Calendar · 日历 — Small Useful Page 小万事页</title>
	<meta name="description" content="Private calendar for credit card applications, approvals, bonuses, and annual fees. 私人信用卡申请日历。" />
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="site-shell">
	<main>
		<section class="intro">
			<p class="eyebrow"><span>04 / calendar</span><span lang="zh-Hans">日历</span></p>
			<h1><span>Calendar</span><span lang="zh-Hans">日历</span></h1>
			<p class="lede">
				<span>Note when you applied for a card, got approved, earned a bonus, or have a fee coming up.</span>
				<span lang="zh-Hans">记录申请、批准、奖励到账和年费日期。</span>
			</p>
		</section>

		{#if data.owner}
			<CalendarPanel cards={data.cards} />
			<form
				class="sign-out"
				method="POST"
				action="?/logout"
				use:enhance={() => async ({ update }) => update({ invalidateAll: true })}
			>
				<span>Private calendar · signed in on this browser</span>
				<button type="submit">Sign out</button>
			</form>
		{:else}
			<section class="lock" aria-labelledby="lock-title">
				<svg viewBox="0 0 24 24" aria-hidden="true">
					<rect x="5" y="10.5" width="14" height="10" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.6" />
					<path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
				</svg>
				<h2 id="lock-title"><span>This calendar is private</span><span lang="zh-Hans">私人日历</span></h2>
				{#if data.configured}
					<form
						method="POST"
						action="?/login"
						use:enhance={() => {
							busy = true;
							return async ({ update }) => {
								await update({ invalidateAll: true });
								busy = false;
							};
						}}
					>
						<label for="passphrase">Passphrase</label>
						<input id="passphrase" name="passphrase" type="password" autocomplete="current-password" required maxlength="1024" />
						<button type="submit" disabled={busy}>{busy ? 'Checking…' : 'Sign in'}</button>
						{#if form?.message}<p class="error" role="alert">{form.message}</p>{/if}
					</form>
				{:else}
					<p class="setup">
						Set a passphrase first: run <code>npm run calendar:passphrase</code> in the project, then reload this page.
					</p>
				{/if}
			</section>
		{/if}
	</main>
</div>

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
	h2 {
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

	.lock {
		display: grid;
		justify-items: center;
		gap: 12px;
		max-width: 420px;
		margin: 24px auto 0;
		padding: 28px 24px;
		border: 1px solid var(--line);
		border-radius: 18px;
		background: var(--paper);
		text-align: center;
	}

	.lock > svg {
		width: 36px;
		height: 36px;
		color: var(--accent-dark);
	}

	h2 {
		justify-content: center;
		margin: 0;
		font-size: 18px;
		font-weight: 600;
	}

	.lock form {
		display: grid;
		gap: 8px;
		width: 100%;
		text-align: left;
	}

	.lock label {
		color: var(--muted);
		font-size: 11px;
		font-weight: 600;
		letter-spacing: 0.04em;
		text-transform: uppercase;
	}

	.lock input {
		padding: 9px 11px;
		border: 1px solid var(--line);
		border-radius: 10px;
		background: #fbf6ee;
		color: var(--ink);
		font: inherit;
	}

	.lock button,
	.sign-out button {
		padding: 9px 16px;
		border: 0;
		border-radius: 999px;
		background: var(--ink);
		color: var(--on-accent);
		font: inherit;
		font-weight: 600;
		cursor: pointer;
	}

	.lock button:disabled {
		opacity: 0.6;
	}

	.error {
		margin: 0;
		color: #9b3d36;
		font-size: 13px;
	}

	.setup {
		margin: 0;
		color: var(--muted);
		font-size: 13px;
		line-height: 1.5;
	}

	.sign-out {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: 12px;
		margin-top: 16px;
		color: var(--muted);
		font-size: 12px;
	}

	.sign-out button {
		padding: 6px 12px;
		border: 1px solid var(--line);
		background: transparent;
		color: var(--ink);
		font-size: 12px;
	}
</style>
