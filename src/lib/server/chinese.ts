import { env } from '$env/dynamic/private';
import { error } from '@sveltejs/kit';

function isObject(value: unknown): value is Record<string, unknown> {
	return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export async function boundedText(body: ReadableStream<Uint8Array> | null, limit: number) {
	if (!body) throw new Error('Missing body');
	const reader = body.getReader();
	const decoder = new TextDecoder('utf-8', { fatal: true });
	let size = 0;
	let text = '';
	try {
		while (true) {
			const { done, value } = await reader.read();
			if (done) break;
			size += value.byteLength;
			if (size > limit) throw new Error('Body too large');
			text += decoder.decode(value, { stream: true });
		}
		return text + decoder.decode();
	} finally {
		await reader.cancel().catch(() => {});
		reader.releaseLock();
	}
}

export async function qwenJSON(
	system: string,
	input: Record<string, unknown>,
	maxTokens: number
): Promise<unknown> {
	const endpoint = env.SELF_HOSTED_AI_CHAT_COMPLETIONS_URL?.trim();
	const model = env.SELF_HOSTED_AI_CHAT_COMPLETIONS_MODEL?.trim();
	if (!endpoint || !model) error(503, 'The local Qwen service is not configured.');
	try {
		const url = new URL(endpoint);
		if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Invalid protocol');
	} catch {
		error(503, 'The local Qwen service is not configured correctly.');
	}
	const controller = new AbortController();
	const timeout = setTimeout(() => controller.abort(), 120_000);
	try {
		const headers: Record<string, string> = { 'content-type': 'application/json' };
		if (env.SELF_HOSTED_AI_API_KEY) headers.authorization = `Bearer ${env.SELF_HOSTED_AI_API_KEY}`;
		const response = await fetch(endpoint, {
			method: 'POST',
			headers,
			signal: controller.signal,
			cache: 'no-store',
			redirect: 'error',
			body: JSON.stringify({
				model,
				messages: [
					{ role: 'system', content: system },
					{ role: 'user', content: JSON.stringify(input) }
				],
				max_tokens: maxTokens,
				temperature: 0.1,
				chat_template_kwargs: { enable_thinking: false }
			})
		});
		if (!response.ok) {
			await response.body?.cancel();
			throw new Error('Upstream failure');
		}
		const envelope: unknown = JSON.parse(await boundedText(response.body, 131_072));
		if (!isObject(envelope) || !Array.isArray(envelope.choices) || !isObject(envelope.choices[0])) {
			throw new Error('Invalid completion');
		}
		const choice = envelope.choices[0];
		if (choice.finish_reason !== 'stop' || !isObject(choice.message) || typeof choice.message.content !== 'string') {
			throw new Error('Incomplete completion');
		}
		let content = choice.message.content.trim();
		if (content.length > 32_000) throw new Error('Completion too large');
		// Some Qwen templates still wrap structured answers despite disabled thinking.
		content = content.replace(/^<think>[\s\S]*?<\/think>\s*/, '');
		const fence = /^```(?:json)?\s*\n?([\s\S]*?)\n?```$/i.exec(content);
		if (fence) content = fence[1].trim();
		return JSON.parse(content);
	} catch {
		error(502, controller.signal.aborted
			? 'The local Qwen service timed out. Please try again; the model may still be loading.'
			: 'The local Qwen service failed or returned an invalid answer. Please try again.');
	} finally {
		clearTimeout(timeout);
	}
}

