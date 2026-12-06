<script lang="ts">
	import PublicTranslationLibrary from './PublicTranslationLibrary.svelte';
</script>

<svelte:head>
	<title>Saved translations · 保存的翻译 — Small Useful Page 小万事页</title>
	<meta name="description" content="Read saved translations, retranslate English to Chinese, and rephrase English with your own Qwen instructions. 阅读已保存的翻译，将英文重译为中文，并使用自定义 Qwen 指令改写英文。" />
</svelte:head>

<div class="site-shell">
	<main>
		<PublicTranslationLibrary />
	</main>
</div>

<style>
	.site-shell { width: min(100%, 1160px); min-height: 100%; margin: 0 auto; padding-inline: clamp(16px, 3vw, 40px); }
	main { min-width: 0; padding: clamp(28px, 5vw, 56px) 0 40px; }
</style>
