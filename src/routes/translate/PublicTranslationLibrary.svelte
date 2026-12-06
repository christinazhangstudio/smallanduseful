<script lang="ts">
	import { onMount } from 'svelte';

	type Session = {
		id: string;
		title: string;
		chinese: string;
		english: string;
		recordedAt: string;
		publishedAt: string;
		transcriptionEngine: 'sherpa-ncnn-zipformer-zh-14m';
		translationEngine: 'ml-kit';
	};
	type Analysis = {
		id: string;
		mode: 'retranslate' | 'rephrase';
		instruction: string;
		text: string;
		createdAt: string;
		sourceAnalysisId?: string;
	};
	type ActionMode = 'retranslate' | 'rephrase';
	type InstructionTemplate = { id: string; name: string; instruction: string };
	const starterTemplates: InstructionTemplate[] = [
		{ id: 'clear-natural', name: 'Clear and natural', instruction: 'Rephrase the saved English in clear, natural English. Preserve all meaning and details; do not add information.' },
		{ id: 'concise', name: 'Concise', instruction: 'Rephrase the saved English concisely. Remove repetition while preserving the meaning, important details, and qualifications. Do not add information.' },
		{ id: 'professional', name: 'Professional', instruction: 'Rephrase the saved English in a professional, respectful tone. Preserve the meaning and all factual details; do not add information.' }
	];

	let sessions = $state<Session[]>([]);
	let listReady = $state(false);
	let listLoading = $state(false);
	let listError = $state('');
	let retryRefresh = true;
	let page = -1;
	let hasMore = $state(false);
	let selectedId = $state('');
	let session = $state<Session | null>(null);
	let analyses = $state<Analysis[]>([]);
	const retranslation = $derived(analyses.find((item) => item.mode === 'retranslate' && !item.sourceAnalysisId));
	const rephrasing = $derived(analyses.find((item) => item.mode === 'rephrase'));
	const rephrasedRetranslation = $derived(rephrasing
		? analyses.find((item) => item.mode === 'retranslate' && item.sourceAnalysisId === rephrasing.id)
		: undefined);
	const earlierResults = $derived(analyses.filter((item) =>
		item.id !== retranslation?.id && item.id !== rephrasing?.id && item.id !== rephrasedRetranslation?.id));
	let detailLoading = $state(false);
	let detailError = $state('');
	let instruction = $state(starterTemplates[0].instruction);
	let templates = $state<InstructionTemplate[]>(starterTemplates);
	let selectedTemplateId = $state(starterTemplates[0].id);
	let templateName = $state(starterTemplates[0].name);
	let templateError = $state('');
	let templateNotice = $state('');
	let analysisLoading = $state<ActionMode | 'retranslate-rephrase' | null>(null);
	let analysisError = $state('');
	let analysisNotice = $state('');
	let listController: AbortController | null = null;
	let detailController: AbortController | null = null;
	let analysisController: AbortController | null = null;
	let disposed = false;

	onMount(() => {
		void loadSessions(true);
		return () => {
			disposed = true;
			listController?.abort();
			detailController?.abort();
			analysisController?.abort();
		};
	});

	function isObject(value: unknown): value is Record<string, unknown> {
		return value !== null && typeof value === 'object';
	}

	function isDate(value: unknown): value is string {
		return typeof value === 'string' && Number.isFinite(Date.parse(value));
	}

	function isSession(value: unknown): value is Session {
		return isObject(value) && typeof value.id === 'string' && !!value.id
			&& typeof value.title === 'string' && !!value.title.trim()
			&& typeof value.chinese === 'string' && typeof value.english === 'string'
			&& isDate(value.recordedAt) && isDate(value.publishedAt)
			&& value.transcriptionEngine === 'sherpa-ncnn-zipformer-zh-14m' && value.translationEngine === 'ml-kit';
	}

	function isAnalysis(value: unknown): value is Analysis {
		return isObject(value) && typeof value.id === 'string' && !!value.id
			&& (value.mode === 'retranslate' || value.mode === 'rephrase')
			&& typeof value.instruction === 'string' && typeof value.text === 'string'
			&& !!value.text.trim() && isDate(value.createdAt)
			&& (value.sourceAnalysisId === undefined || (value.mode === 'retranslate'
				&& typeof value.sourceAnalysisId === 'string' && !!value.sourceAnalysisId));
	}


	function selectTemplate(id: string) {
		const template = templates.find((item) => item.id === id);
		selectedTemplateId = template?.id ?? '';
		instruction = template?.instruction ?? '';
		templateName = template?.name ?? '';
		templateNotice = '';
	}

	function updateTemplates(next: InstructionTemplate[], selectedId: string, notice: string) {
		templates = next;
		selectedTemplateId = selectedId;
		templateError = '';
		templateNotice = notice;
	}

	function saveTemplate(asNew: boolean) {
		templateNotice = '';
		if (!templateName.trim() || templateName.length > 80 || !instruction.trim() || instruction.length > 2000) {
			templateError = 'Enter a template name of 1–80 characters and an instruction of 1–2,000 characters.';
			return;
		}
		const existing = templates.find((item) => item.id === selectedTemplateId);
		if (!asNew && !existing) return;
		const id = asNew ? `template-${Date.now()}-${Math.random().toString(36).slice(2)}` : existing!.id;
		const saved = { id, name: templateName.trim(), instruction };
		const next = asNew ? [...templates, saved] : templates.map((item) => item.id === id ? saved : item);
		updateTemplates(next, id, 'Template saved for this page.');
	}

	function deleteTemplate() {
		if (!templates.some((item) => item.id === selectedTemplateId)) return;
		const next = templates.filter((item) => item.id !== selectedTemplateId);
		updateTemplates(next, next[0]?.id ?? '', '');
		selectTemplate(next[0]?.id ?? '');
		templateNotice = 'Template deleted.';
	}

	function resultLabel(result: Analysis) {
		switch (result.mode) {
			case 'retranslate': return result.sourceAnalysisId
				? 'Retranslated rephrasing · 改写后的中文翻译' : 'Retranslated Chinese · 重新翻译的中文';
			case 'rephrase': return 'Rephrased English · 改写的英文';
		}
	}

	async function request(path: string, controller: AbortController, body?: object): Promise<unknown> {
		const response = await fetch(path, {
			method: body ? 'POST' : 'GET',
			cache: 'no-store',
			headers: body ? { 'content-type': 'application/json' } : undefined,
			body: body ? JSON.stringify(body) : undefined,
			signal: controller.signal
		});
		let value: unknown;
		try {
			value = await response.json();
		} catch {
			throw new Error('The server returned an unreadable response. Please try again.');
		}
		if (!response.ok) {
			throw new Error(isObject(value) && typeof value.message === 'string'
				? value.message : 'The request failed. Please try again.');
		}
		return value;
	}

	function dateLabel(value: string) {
		return new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
	}

	async function loadSessions(refresh: boolean) {
		if (disposed || (!refresh && (!hasMore || listLoading))) return;
		listController?.abort();
		const controller = new AbortController();
		listController = controller;
		const nextPage = refresh ? 0 : page + 1;
		listLoading = true;
		listError = '';
		retryRefresh = refresh;
		if (refresh && selectedId) void selectSession(selectedId, true);
		try {
			const value = await request(`/api/translation-sessions?page=${nextPage}`, controller);
			if (!isObject(value) || !Array.isArray(value.sessions) || !value.sessions.every(isSession)
				|| typeof value.hasMore !== 'boolean') {
				throw new Error('The server did not return a valid saved translation list. Please try again.');
			}
			if (disposed || controller.signal.aborted || listController !== controller) return;
			const incoming: Session[] = value.sessions;
			const seen = new Set(refresh ? [] : sessions.map((item) => item.id));
			const unique = incoming.filter((item) => {
				if (seen.has(item.id)) return false;
				seen.add(item.id);
				return true;
			});
			sessions = refresh ? unique : [...sessions, ...unique];
			page = nextPage;
			hasMore = value.hasMore;
			listReady = true;
		} catch (error) {
			if (disposed || controller.signal.aborted || listController !== controller) return;
			listError = error instanceof Error ? error.message : 'Could not load saved translations. Please try again.';
		} finally {
			if (!disposed && listController === controller) {
				listLoading = false;
				listController = null;
			}
		}
	}

	async function selectSession(id: string, preserve = false) {
		if (disposed) return;
		detailController?.abort();
		const interruptedAnalysis = !!analysisController;
		analysisController?.abort();
		analysisController = null;
		analysisLoading = null;
		analysisError = '';
		analysisNotice = preserve && interruptedAnalysis
			? 'Request interrupted. Refresh history before rerunning; it may already be saved.' : '';
		const keepDetail = preserve && selectedId === id;
		selectedId = id;
		if (!keepDetail) {
			session = null;
			analyses = [];
		}
		const controller = new AbortController();
		detailController = controller;
		detailLoading = true;
		detailError = '';
		try {
			const value = await request(`/api/translation-sessions/${encodeURIComponent(id)}`, controller);
			if (!isObject(value) || !isSession(value.session) || value.session.id !== id
				|| !Array.isArray(value.analyses) || !value.analyses.every(isAnalysis)) {
				throw new Error('The server did not return a valid saved translation. Please try again.');
			}
			if (disposed || controller.signal.aborted || detailController !== controller || selectedId !== id) return;
			session = value.session;
			analyses = value.analyses;
		} catch (error) {
			if (disposed || controller.signal.aborted || detailController !== controller || selectedId !== id) return;
			detailError = error instanceof Error ? error.message : 'Could not load this saved translation. Please try again.';
		} finally {
			if (!disposed && detailController === controller) {
				detailLoading = false;
				detailController = null;
			}
		}
	}

	async function runAnalysis(mode: ActionMode, prompt = instruction, sourceAnalysisId?: string) {
		if (disposed || !session || detailLoading || analysisLoading) return;
		if (mode === 'rephrase' && (!prompt.trim() || prompt.length > 2000)) {
			analysisError = 'Enter an instruction of 1–2,000 characters before rephrasing the saved English.';
			return;
		}
		const id = session.id;
		const controller = new AbortController();
		analysisController = controller;
		analysisLoading = sourceAnalysisId ? 'retranslate-rephrase' : mode;
		analysisError = '';
		analysisNotice = '';
		try {
			const value = await request(`/api/translation-sessions/${encodeURIComponent(id)}/analysis`, controller,
				mode === 'retranslate' ? { mode, ...(sourceAnalysisId ? { sourceAnalysisId } : {}) } : { mode, instruction: prompt });
			if (!isObject(value) || !isAnalysis(value.analysis) || value.analysis.mode !== mode
				|| value.analysis.sourceAnalysisId !== sourceAnalysisId) {
				throw new Error('The server did not return a saved Qwen result. Refresh history before trying again.');
			}
			if (disposed || controller.signal.aborted || analysisController !== controller || selectedId !== id) return;
			const saved = value.analysis;
			analyses = [saved, ...analyses.filter((item) => item.id !== saved.id)].slice(0, 50);
			analysisNotice = `${mode === 'retranslate' ? 'Chinese translation' : 'Rephrased English'} saved.`;
		} catch (error) {
			if (disposed || controller.signal.aborted || analysisController !== controller || selectedId !== id) return;
			analysisError = error instanceof Error ? error.message : 'The Qwen request failed. Please try again.';
		} finally {
			if (!disposed && analysisController === controller) {
				analysisLoading = null;
				analysisController = null;
			}
		}
	}
</script>

<section id="public-conversations" class="library" aria-labelledby="library-heading">
	<div class="section-heading">
		<h1 id="library-heading">Saved translations <span lang="zh-Hans">保存的翻译</span></h1>
		<button type="button" onclick={() => void loadSessions(true)} disabled={listLoading}>Refresh translations <span lang="zh-Hans">刷新翻译</span></button>
	</div>
	<p class="public-warning">Temporary public data · cleared on server restart · 临时公开数据，服务器重启后清空</p>
	<div class="library-layout">
		<div class="session-list" aria-label="Saved translations" aria-busy={listLoading}>
			{#if listLoading}<p class="status" role="status">Loading… 加载中…</p>{:else if listReady && sessions.length === 0}<p class="status">No saved translations · 暂无翻译</p>{/if}
			{#if listError}
				<div class="notice error" role="alert"><p>{listError}</p><button type="button" onclick={() => void loadSessions(retryRefresh)} disabled={listLoading}>Retry loading <span lang="zh-Hans">重试加载</span></button></div>
			{/if}
			{#if sessions.length > 0}
				<ul class="sessions">
					{#each sessions as item (item.id)}
						<li><button type="button" class="session-choice" class:selected={selectedId === item.id} aria-pressed={selectedId === item.id} onclick={() => void selectSession(item.id, selectedId === item.id)}>
							<span class="session-title">{item.title}</span>
							<span class="metadata">Published · 发布 <time datetime={item.publishedAt}>{dateLabel(item.publishedAt)}</time></span>
						</button></li>
					{/each}
				</ul>
			{/if}
			{#if hasMore}<button class="load-more" type="button" onclick={() => void loadSessions(false)} disabled={listLoading}>Load more <span lang="zh-Hans">加载更多</span></button>{/if}
		</div>
		<div class="session-detail" aria-busy={detailLoading}>
			{#if !selectedId}
				<p class="detail-placeholder">Select a translation · 选择翻译</p>
			{:else}
				{#if detailLoading}<p class="status" role="status">Loading… 加载中…</p>{/if}
				{#if detailError}<div class="notice error" role="alert"><p>{detailError}</p><button type="button" onclick={() => void selectSession(selectedId, true)} disabled={detailLoading}>Retry saved translation <span lang="zh-Hans">重试加载翻译</span></button></div>{/if}
				{#if session}
					<article aria-labelledby="saved-session-heading">
						<h3 id="saved-session-heading">{session.title}</h3>
						<p class="metadata">Published · 发布 <time datetime={session.publishedAt}>{dateLabel(session.publishedAt)}</time></p>
						<div class="saved-text chinese"><h4>Saved Chinese <span lang="zh-Hans">已保存中文</span></h4><div class="preserved" lang="zh-Hans">{session.chinese}</div></div>
						<div class="saved-text english"><h4>Saved English <span lang="zh-Hans">已保存英文</span></h4><div class="preserved" lang="en">{session.english}</div></div>
					</article>
					<section class="analysis-tools" aria-label="Qwen">
						<div class="section-heading"><h3>Qwen</h3><button type="button" onclick={() => void selectSession(selectedId, true)} disabled={detailLoading || !!analysisLoading}>Refresh history <span lang="zh-Hans">刷新历史</span></button></div>
						<div class="action-panels">
							<section class="action-panel" aria-labelledby="retranslate-heading" aria-busy={analysisLoading === 'retranslate'}>
								<h3 id="retranslate-heading">Retranslate <span lang="zh-Hans">重译</span></h3>
								<button class="primary" type="button" onclick={() => void runAnalysis('retranslate')} disabled={detailLoading || !!analysisLoading}>Retranslate to Chinese <span lang="zh-Hans">重译为中文</span></button>
								<div class="output-box" role="region" aria-label="Retranslate output" aria-live="polite">
									{#if analysisLoading === 'retranslate'}<p class="status" role="status">Translating… 翻译中…</p>{/if}
									{#if retranslation}
										<time class="metadata" datetime={retranslation.createdAt}>{dateLabel(retranslation.createdAt)}</time>
										<div class="preserved result-text" lang="zh-Hans">{retranslation.text}</div>
									{:else}<p class="status">Chinese output · 中文结果</p>{/if}
								</div>
							</section>
							<section class="action-panel" aria-labelledby="rephrase-heading" aria-busy={analysisLoading === 'rephrase' || analysisLoading === 'retranslate-rephrase'}>
								<h3 id="rephrase-heading">Rephrase <span lang="zh-Hans">改写</span></h3>
								<div class="template-tools">
									<p class="field-heading" id="templates-heading">Templates <span lang="zh-Hans">模板</span> <span class="metadata">· This page only</span></p>
									<div class="template-manager">
										<ul class="template-list" aria-labelledby="templates-heading">
											{#each templates as template (template.id)}
												<li><button type="button" class="template-choice" class:selected={selectedTemplateId === template.id} aria-pressed={selectedTemplateId === template.id} onclick={() => selectTemplate(template.id)}>{template.name}</button></li>
											{:else}<li class="metadata">No templates · 暂无模板</li>{/each}
										</ul>
										<div class="template-actions">
											<button type="button" onclick={() => saveTemplate(false)} disabled={!selectedTemplateId || !templateName.trim() || templateName.length > 80 || !instruction.trim() || instruction.length > 2000}>Save changes</button>
											<button type="button" onclick={() => saveTemplate(true)} disabled={!templateName.trim() || templateName.length > 80 || !instruction.trim() || instruction.length > 2000}>Save as new</button>
											<button type="button" onclick={deleteTemplate} disabled={!selectedTemplateId}>Delete</button>
										</div>
									</div>
									<label for="template-name">Template name <span lang="zh-Hans">模板名称</span></label>
									<input id="template-name" type="text" bind:value={templateName} maxlength="80" />
									<label for="analysis-instruction">Instruction to Qwen <span lang="zh-Hans">给 Qwen 的指令</span></label>
									<textarea id="analysis-instruction" bind:value={instruction} rows="4" maxlength="2000" aria-describedby="instruction-count"></textarea>
									<p id="instruction-count" class="metadata">{instruction.length.toLocaleString()} / 2,000</p>
									{#if templateNotice}<p class="status" role="status">{templateNotice}</p>{/if}
									{#if templateError}<p class="notice error" role="alert">{templateError}</p>{/if}
								</div>
								<button class="primary" type="button" onclick={() => void runAnalysis('rephrase')} disabled={detailLoading || !!analysisLoading || !instruction.trim() || instruction.length > 2000}>Rephrase English <span lang="zh-Hans">改写英文</span></button>
								<div class="output-box" role="region" aria-label="Rephrase output" aria-live="polite">
									{#if analysisLoading === 'rephrase'}<p class="status" role="status">Rephrasing… 改写中…</p>{/if}
									{#if rephrasing}
										<time class="metadata" datetime={rephrasing.createdAt}>{dateLabel(rephrasing.createdAt)}</time>
										<div class="preserved result-text" lang="en">{rephrasing.text}</div>
									{:else}<p class="status">English output · 英文结果</p>{/if}
								</div>
								<button class="primary" type="button" onclick={() => rephrasing && void runAnalysis('retranslate', '', rephrasing.id)} disabled={detailLoading || !!analysisLoading || !rephrasing}>Retranslate to Chinese <span lang="zh-Hans">重译为中文</span></button>
								<div class="output-box" role="region" aria-label="Rephrased Chinese output" aria-live="polite">
									{#if analysisLoading === 'retranslate-rephrase'}<p class="status" role="status">Translating… 翻译中…</p>{/if}
									{#if rephrasedRetranslation}
										<time class="metadata" datetime={rephrasedRetranslation.createdAt}>{dateLabel(rephrasedRetranslation.createdAt)}</time>
										<div class="preserved result-text" lang="zh-Hans">{rephrasedRetranslation.text}</div>
									{:else}<p class="status">Rephrased Chinese · 改写后的中文</p>{/if}
								</div>
							</section>
						</div>
						{#if analysisNotice}<p class="status" role="status">{analysisNotice}</p>{/if}
						{#if analysisError}<p class="notice error" role="alert">{analysisError} Refresh history before retrying.</p>{/if}
					</section>
					{#if earlierResults.length > 0}
						<details class="analysis-history">
							<summary>Earlier results · 以往结果 ({earlierResults.length})</summary>
							<ol class="analyses">
								{#each earlierResults as result (result.id)}
									<li><article>
										<div class="section-heading"><h4>{resultLabel(result)}</h4><time class="metadata" datetime={result.createdAt}>{dateLabel(result.createdAt)}</time></div>
										{#if result.mode === 'rephrase'}<p class="instruction preserved"><strong>Instruction:</strong> {result.instruction}</p>{/if}
										<div class="preserved result-text" lang={result.mode === 'retranslate' ? 'zh-Hans' : 'en'}>{result.text}</div>
										<button type="button" onclick={() => void runAnalysis(result.mode, result.instruction, result.sourceAnalysisId)} disabled={detailLoading || !!analysisLoading}>Run again · 再次运行</button>
									</article></li>
								{/each}
							</ol>
						</details>
					{/if}
				{/if}
			{/if}
		</div>
	</div>
</section>

<style>
	.library { scroll-margin-top: 24px; }
	.section-heading { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
	h1, h3, h4 { margin: 0; line-height: 1.5; overflow-wrap: anywhere; }
	h1 { display: flex; flex-wrap: wrap; align-items: baseline; gap: 8px; font-size: 28px; font-weight: 500; letter-spacing: -0.03em; }
	h1 [lang='zh-Hans'] { font-size: 18px; }
	h3 { font-size: 17px; font-weight: 600; }
	h4 { font-size: 13px; font-weight: 600; }
	button { display: inline-flex; flex-wrap: wrap; align-items: baseline; justify-content: center; gap: 6px; min-height: 42px; padding: 10px 14px; border: 1px solid var(--line); border-radius: 10px; background: var(--paper); color: var(--ink); font-size: 12px; font-weight: 600; cursor: pointer; }
	button:hover:not(:disabled) { border-color: var(--accent-dark); background: color-mix(in srgb, var(--paper), white 12%); }
	button:disabled { opacity: 0.5; cursor: not-allowed; }
	button:focus-visible, textarea:focus-visible, input:focus-visible, summary:focus-visible { outline: 2px solid var(--accent-dark); outline-offset: 3px; }
	button.primary { border-color: var(--ink); background: var(--ink); color: var(--on-accent); }
	button.primary:hover:not(:disabled) { background: var(--accent-dark); }
	.public-warning { margin: 14px 0; color: var(--muted); font-size: 11px; }
	.library-layout { display: grid; grid-template-columns: minmax(170px, 0.55fr) minmax(0, 2fr); border: 1px solid var(--line); border-radius: 16px; overflow: hidden; background: var(--paper); }
	.session-list, .session-detail { min-width: 0; padding: clamp(16px, 2.5vw, 24px); }
	.session-list { background: #e8e5d6; }
	.session-detail { border-left: 1px solid var(--line); }
	.status, .metadata, .detail-placeholder { color: var(--muted); font-size: 12px; line-height: 1.8; overflow-wrap: anywhere; }
	.status { margin: 0 0 12px; }
	.status:empty { display: none; }
	.metadata { font-size: 11px; font-weight: 400; }
	.detail-placeholder { margin: 0; padding: 24px 0; }
	.sessions, .analyses { display: grid; gap: 10px; margin: 0; padding: 0; list-style: none; }
	.sessions { max-height: min(640px, 70vh); overflow-y: auto; padding: 3px; }
	.session-choice { display: flex; flex-direction: column; gap: 5px; width: 100%; align-items: stretch; text-align: left; overflow-wrap: anywhere; }
	.session-choice.selected, .template-choice.selected { border-color: var(--accent-dark); background: #dde2ce; box-shadow: inset 3px 0 0 var(--accent-dark); }
	.session-title { font-size: 14px; }
	.load-more { width: 100%; margin-top: 14px; }
	.saved-text { margin-top: 18px; padding: 16px; border: 1px solid var(--line); border-radius: 10px; }
	.saved-text h4 { margin-bottom: 10px; }
	.chinese { background: #f2e8d9; }
	.english { background: #ede1ce; }
	.preserved { white-space: pre-wrap; overflow-wrap: anywhere; }
	.saved-text .preserved { font-size: 16px; line-height: 1.9; }
	.analysis-tools { margin-top: 28px; padding-top: 22px; border-top: 1px solid var(--line); }
	.action-panels { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; margin-top: 16px; }
	.action-panel { display: flex; flex-direction: column; min-width: 0; padding: 16px; border: 1px solid var(--line); border-radius: 12px; }
	.action-panel > h3 { margin-bottom: 16px; }
	.action-panel > button { align-self: flex-start; }
	.output-box { flex: 1; min-height: 180px; margin-top: 16px; padding: 14px; border: 1px solid var(--line); border-radius: 10px; background: #f2e8d9; overflow-wrap: anywhere; }
	.output-box .result-text { margin-bottom: 0; }
	.output-box + button { margin-top: 16px; }
	label, .field-heading { display: block; margin: 16px 0 8px; font-size: 12px; font-weight: 600; }
	textarea, input { display: block; box-sizing: border-box; width: 100%; min-width: 0; padding: 12px; border: 1px solid var(--line); border-radius: 10px; background: #f2e8d9; color: var(--ink); font: inherit; font-size: 14px; line-height: 1.7; }
	textarea { resize: vertical; }
	.template-tools { margin-bottom: 16px; }
	.template-tools .field-heading { margin-top: 0; }
	.template-manager { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; align-items: start; }
	.template-list { display: grid; gap: 6px; min-width: 0; margin: 0; padding: 0; list-style: none; }
	.template-choice { width: 100%; justify-content: flex-start; text-align: left; overflow-wrap: anywhere; }
	.template-actions { display: grid; gap: 6px; }
	.template-actions button { padding-inline: 10px; }
	.analysis-tools > .status { margin-top: 14px; }
	.notice { margin: 12px 0; padding: 12px 14px; border: 1px solid var(--line); border-radius: 10px; font-size: 12px; line-height: 1.8; overflow-wrap: anywhere; }
	.notice p { margin: 0 0 8px; }
	.notice p:last-child { margin-bottom: 0; }
	.error { border-color: #b68d78; background: #ecd9cc; color: #743e30; }
	.analysis-history { margin-top: 28px; }
	.analysis-history summary { margin-bottom: 16px; font-size: 13px; font-weight: 600; cursor: pointer; }
	.analyses { gap: 16px; }
	.analyses > li { padding: 16px; border: 1px solid var(--line); border-radius: 10px; background: #f2e8d9; }
	.instruction { margin: 12px 0; color: var(--muted); font-size: 12px; line-height: 1.8; }
	.result-text { margin: 12px 0 16px; font-size: 14px; line-height: 1.9; }
	@media (max-width: 760px) {
		.action-panels { grid-template-columns: minmax(0, 1fr); }
		.library-layout { grid-template-columns: minmax(0, 1fr); }
		.session-detail { border-left: 0; border-top: 1px solid var(--line); }
		.sessions { max-height: 420px; overflow-y: auto; padding: 3px; }
		.saved-text { padding: 12px; }
		.section-heading > button { flex: 0 1 auto; }
	}
</style>
