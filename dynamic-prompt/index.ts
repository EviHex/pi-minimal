import { existsSync } from "node:fs";
import { hostname } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { enabledMcpServers, evaluateRules, type RuleContext, type ThinkingLevel } from "./evaluate.ts";
import { DefaultPackageManager, SettingsManager, getAgentDir, type ExtensionAPI, type ExtensionContext } from "@earendil-works/pi-coding-agent";

// Identity of an extension. Auto-discovered ones all have the source "auto", so use their path.
const extensionId = (source: string, path: string) => (source === "auto" ? path : source);
const toModel = (
	model: { id: string; provider: string; reasoning: boolean; contextWindow: number } | undefined,
	thinkingLevel: ThinkingLevel,
): RuleContext["model"] =>
	model
		? { id: model.id, provider: model.provider, reasoning: model.reasoning, contextWindow: model.contextWindow, thinkingLevel }
		: undefined;
const sameModel = (a: RuleContext["model"], b: RuleContext["model"]) =>
	a?.provider === b?.provider && a?.id === b?.id && a?.thinkingLevel === b?.thinkingLevel;

export default function (pi: ExtensionAPI) {
	const agentDir = getAgentDir();
	const promptsDir = join(agentDir, "dynamic-prompt");
	const rulesFile = join(promptsDir, "rules.ts");
	// Session state, reset on every session_start (new, resume, fork, reload).
	let loadedRules: unknown = [];
	let baseContext: Omit<RuleContext, "model"> | undefined;
	let matchedSections: Record<string, string> = {};
	let reportedErrors = new Set<string>();
	let fileCache = new Map<string, string>();
	let currentModel: RuleContext["model"];
	// Always on, so the agent can find and edit the rules. Not "dynamic_prompt_*": that would clash with a rule name.
	const readme = join(dirname(fileURLToPath(import.meta.url)), "README.md");
	const intro = `dynamic_prompt_* sections are conditional prompts from ${rulesFile}. To edit them, read ${readme} first.`;

	const applyModel = (model: RuleContext["model"], ctx: ExtensionContext) => {
		currentModel = model;
		if (!baseContext) return;
		const result = evaluateRules(loadedRules, { ...baseContext, model }, promptsDir, fileCache);
		matchedSections = result.sections;
		for (const error of result.errors) {
			if (reportedErrors.has(error)) continue;
			reportedErrors.add(error);
			ctx.ui.notify(`dynamic-prompt: ${error}`, "error");
		}
	};

	// Static context is read once at session_start; model and thinking level changes re-evaluate cached rules.
	pi.on("session_start", async (_event, ctx) => {
		loadedRules = [];
		baseContext = undefined;
		matchedSections = {};
		reportedErrors = new Set();
		fileCache = new Map();
		currentModel = undefined;
		if (!existsSync(rulesFile)) return;

		// Extensions enabled in the pi config (same logic as `pi config`), including hook-only ones.
		let enabledIds: string[] = [];
		try {
			const packageManager = new DefaultPackageManager({ cwd: ctx.cwd, agentDir, settingsManager: SettingsManager.create(ctx.cwd, agentDir) });
			const { extensions } = await packageManager.resolve(async () => "skip");
			enabledIds = extensions.filter((ext) => ext.enabled).map((ext) => extensionId(ext.metadata.source, ext.path));
		} catch (error) {
			// Rules on cwd and on registered extensions still work.
			ctx.ui.notify(`dynamic-prompt: cannot read the pi config, c.agent.extensions is incomplete: ${(error as Error).message}`, "error");
		}
		const allTools = pi.getAllTools();
		const allCommands = pi.getCommands();
		// Extensions that registered a tool or command. This also covers `-e <path>`, which the config does not list.
		const registeredIds = [...allTools, ...allCommands].map(({ sourceInfo }) => extensionId(sourceInfo.source, sourceInfo.path));
		const nextBaseContext: Omit<RuleContext, "model"> = {
			session: {
				cwd: ctx.cwd,
				mode: ctx.mode,
				hasUI: ctx.hasUI,
				projectTrusted: ctx.isProjectTrusted(),
			},
			agent: {
				extensions: [...new Set([...enabledIds, ...registeredIds])],
				mcpServers: enabledMcpServers(agentDir, ctx.cwd, ctx.isProjectTrusted(), pi.getMcpServers()),
				// shortcut: session_start snapshot only (excludes async MCP tools); re-evaluating on tool changes would break prompt cache.
				tools: allTools.filter((t) => t.exposure !== "hidden").map((t) => t.name),
				skills: allCommands.filter((cmd) => cmd.source === "skill").map((cmd) => cmd.name.replace(/^skill:/, "")),
				slashCommands: allCommands.filter((cmd) => cmd.source !== "skill").map((cmd) => cmd.name),
			},
			system: {
				platform: process.platform,
				hostname: hostname(),
				env: process.env,
			},
		};

		try {
			// The query string skips the module cache, so edits to rules.ts are picked up.
			loadedRules = (await import(`${pathToFileURL(rulesFile).href}?t=${Date.now()}`)).default;
		} catch (error) {
			ctx.ui.notify(`dynamic-prompt: ${rulesFile}: ${(error as Error).message}`, "error");
			return;
		}

		baseContext = nextBaseContext;
		applyModel(toModel(ctx.model, pi.getThinkingLevel()), ctx);
	});

	pi.on("model_select", (event, ctx) => {
		const next = toModel(event.model, pi.getThinkingLevel());
		if (sameModel(next, currentModel)) return;
		applyModel(next, ctx);
	});

	pi.on("thinking_level_select", (event, ctx) => {
		const next = toModel(ctx.model, event.level);
		if (sameModel(next, currentModel)) return;
		applyModel(next, ctx);
	});

	// Add the cached sections to the system prompt of every run.
	pi.on("before_agent_start", (event) => {
		Object.assign(event.systemPromptOptions.sections, { "dynamic-prompt": intro }, matchedSections);
	});
}
