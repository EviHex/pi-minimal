import { readFileSync } from "node:fs";
import { join } from "node:path";

export type SessionMode = "tui" | "rpc" | "json" | "print";
export type ThinkingLevel = "off" | "minimal" | "low" | "medium" | "high" | "xhigh" | "max";

// What a rule's `when` receives.
export type RuleContext = {
	readonly session: {
		readonly cwd: string;
		readonly mode: SessionMode;
		readonly hasUI: boolean;
		readonly projectTrusted: boolean;
	};
	readonly agent: {
		readonly extensions: readonly string[];
		readonly mcpServers: readonly string[];
		readonly tools: readonly string[];
		readonly skills: readonly string[];
		readonly slashCommands: readonly string[];
	};
	readonly model?: {
		readonly id: string;
		readonly provider: string;
		readonly reasoning: boolean;
		readonly contextWindow: number;
		/** Effective thinking level for the active model (clamped). */
		readonly thinkingLevel: ThinkingLevel;
	};
	readonly system: {
		readonly platform: NodeJS.Platform;
		readonly hostname: string;
		readonly env: Readonly<NodeJS.ProcessEnv>;
	};
};
// One entry of the array that rules.ts exports. The prompt is a markdown file or an inline text (static or derived from context).
export type Rule = { when: (context: RuleContext) => boolean } & (
	| { file: string }
	| { name: string; text: string | ((context: RuleContext) => string) }
);

// Names of enabled MCP servers: extension-registered ones merged with user and trusted project mcp.json.
export function enabledMcpServers(
	agentDir: string,
	cwd: string,
	projectTrusted: boolean,
	registered: readonly { name: string; config: { enabled?: boolean } }[] = [],
): string[] {
	const read = (file: string): Record<string, { enabled?: boolean }> => {
		try {
			return JSON.parse(readFileSync(file, "utf8")).mcpServers ?? {};
		} catch {
			return {}; // Missing file. pi itself reports an invalid mcp.json.
		}
	};
	const servers: Record<string, { enabled?: boolean }> = {};
	for (const { name, config } of registered) servers[name] = { enabled: config.enabled };
	for (const [name, config] of Object.entries(read(join(agentDir, "mcp.json")))) servers[name] = { ...servers[name], ...config };
	if (projectTrusted) {
		for (const [name, config] of Object.entries(read(join(cwd, ".pi", "mcp.json")))) servers[name] = { ...servers[name], ...config };
	}
	return Object.keys(servers).filter((name) => servers[name].enabled !== false);
}

// Section name -> prompt text of the matching rules. A broken rule is reported and skipped; the others still apply.
export function evaluateRules(
	rules: unknown,
	context: RuleContext,
	promptsDir: string,
	fileCache?: Map<string, string>,
): { sections: Record<string, string>; errors: string[] } {
	const sections: Record<string, string> = {};
	const errors: string[] = [];
	if (!Array.isArray(rules)) return { sections, errors: ["default export must be an array"] };
	const readPrompt = (file: string): string => {
		const cached = fileCache?.get(file);
		if (cached !== undefined) return cached;
		const content = readFileSync(join(promptsDir, file), "utf8");
		fileCache?.set(file, content);
		return content;
	};
	for (const rule of rules as Rule[]) {
		const label = "file" in rule ? rule.file : rule.name;
		try {
			if (!rule.when(context)) continue;
			const [name, text] =
				"file" in rule
					? [rule.file.replace(/\.md$/, ""), readPrompt(rule.file)]
					: [rule.name, typeof rule.text === "function" ? rule.text(context) : rule.text];
			if (!text.trim()) continue;
			const key = `dynamic_prompt_${name}`;
			if (key in sections) errors.push(`${label}: duplicate section ${key}; the last one wins`);
			sections[key] = text.trim();
		} catch (error) {
			errors.push(`${label}: ${(error as Error).message}`);
		}
	}
	return { sections, errors };
}
