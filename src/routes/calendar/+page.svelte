<script lang="ts">
	import CalendarPanel from './CalendarPanel.svelte';

	let { data } = $props();
</script>

<svelte:head>
	<title>Calendar · 日历 — Small Useful Page 小万事页</title>
	<meta name="description" content="Track credit card applications, approvals, bonuses, and annual fees. 记录信用卡申请、批准、奖励和年费日期。" />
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

		<CalendarPanel cards={data.cards} />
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
	.lede {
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
</style>
