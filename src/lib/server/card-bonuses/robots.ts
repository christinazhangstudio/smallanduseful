// Minimal robots.txt support (RFC 9309): pick the group for our agent (or *), longest matching rule wins.

type Rule = { allow: boolean; pattern: string };

export function parseRobots(text: string, agent: string): Rule[] {
	const groups: Array<{ agents: string[]; rules: Rule[] }> = [];
	let current: { agents: string[]; rules: Rule[] } | null = null;
	for (const raw of text.split(/\r?\n/)) {
		const line = raw.replace(/#.*/, '').trim();
		const match = /^([a-z-]+)\s*:\s*(.*)$/i.exec(line);
		if (!match) continue;
		const field = match[1].toLowerCase();
		const value = match[2].trim();
		if (field === 'user-agent') {
			if (!current || current.rules.length) groups.push((current = { agents: [], rules: [] }));
			current.agents.push(value.toLowerCase());
		} else if ((field === 'allow' || field === 'disallow') && current) {
			if (value) current.rules.push({ allow: field === 'allow', pattern: value });
		}
	}
	const token = agent.toLowerCase();
	const own = groups.filter((group) => group.agents.some((name) => name !== '*' && token.startsWith(name)));
	const chosen = own.length ? own : groups.filter((group) => group.agents.includes('*'));
	return chosen.flatMap((group) => group.rules);
}

function matches(pattern: string, path: string): boolean {
	const anchored = pattern.endsWith('$');
	const body = (anchored ? pattern.slice(0, -1) : pattern)
		.split('*')
		.map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
		.join('.*');
	return new RegExp('^' + body + (anchored ? '$' : '')).test(path);
}

export function isAllowed(rules: Rule[], path: string): boolean {
	let best: Rule | null = null;
	for (const rule of rules) {
		if (!matches(rule.pattern, path)) continue;
		if (!best || rule.pattern.length > best.pattern.length || (rule.pattern.length === best.pattern.length && rule.allow)) {
			best = rule;
		}
	}
	return best ? best.allow : true;
}
