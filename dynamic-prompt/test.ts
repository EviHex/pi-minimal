import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { enabledMcpServers, evaluateRules, type RuleContext } from "./evaluate.ts";

const tmp = () => mkdtempSync(join(tmpdir(), "dp-"));
const ctx: RuleContext = {
	session: { cwd: "/x", mode: "tui", hasUI: true, projectTrusted: true },
	agent: { extensions: [], mcpServers: [], tools: [], skills: [], slashCommands: [] },
	system: { platform: "linux", hostname: "dev", env: {} },
};

test("mcp: user servers, enabled:false dropped, missing or invalid file ignored", () => {
	const dir = tmp();
	assert.deepEqual(enabledMcpServers(dir, dir, true), []);
	writeFileSync(join(dir, "mcp.json"), "{ not json");
	assert.deepEqual(enabledMcpServers(dir, dir, true), []);
	writeFileSync(join(dir, "mcp.json"), JSON.stringify({ mcpServers: { a: {}, b: { enabled: false } } }));
	assert.deepEqual(enabledMcpServers(dir, dir, true), ["a"]);
});

test("mcp: project file overrides user entry only when trusted", () => {
	const agent = tmp();
	const proj = tmp();
	writeFileSync(join(agent, "mcp.json"), JSON.stringify({ mcpServers: { a: {}, b: { enabled: false } } }));
	mkdirSync(join(proj, ".pi"));
	writeFileSync(join(proj, ".pi", "mcp.json"), JSON.stringify({ mcpServers: { a: { enabled: false }, b: { enabled: true }, c: {} } }));
	assert.deepEqual(enabledMcpServers(agent, proj, true), ["b", "c"]);
	assert.deepEqual(enabledMcpServers(agent, proj, false), ["a"]);
});

test("mcp: registered servers are included and overridden by mcp.json", () => {
	const agent = tmp();
	writeFileSync(join(agent, "mcp.json"), JSON.stringify({ mcpServers: { dynOff: { enabled: false }, fromFile: {} } }));
	const registered = [
		{ name: "dynOn", config: {} },
		{ name: "dynDisabled", config: { enabled: false } },
		{ name: "dynOff", config: { enabled: true } },
	];
	assert.deepEqual(enabledMcpServers(agent, agent, false, registered), ["dynOn", "fromFile"]);
});

test("rules: matching inline and file rules become sections; non-matching skipped", () => {
	const dir = tmp();
	writeFileSync(join(dir, "f.md"), "\nfile text\n");
	const { sections, errors } = evaluateRules(
		[{ file: "f.md", when: () => true }, { name: "n", text: " inline ", when: () => true }, { name: "off", text: "t", when: () => false }],
		ctx,
		dir,
	);
	assert.deepEqual(sections, { dynamic_prompt_f: "file text", dynamic_prompt_n: "inline" });
	assert.deepEqual(errors, []);
});

test("rules: a throwing rule and a missing file are reported; others still apply", () => {
	const { sections, errors } = evaluateRules(
		[{ name: "bad", text: "t", when: () => { throw new Error("boom"); } }, { file: "nope.md", when: () => true }, { name: "ok", text: "t", when: () => true }],
		ctx,
		tmp(),
	);
	assert.deepEqual(Object.keys(sections), ["dynamic_prompt_ok"]);
	assert.equal(errors.length, 2);
	assert.match(errors[0], /^bad: boom$/);
	assert.match(errors[1], /^nope\.md: /);
});

test("rules: duplicate section key is reported; last wins", () => {
	const dir = tmp();
	writeFileSync(join(dir, "x.md"), "from file");
	const { sections, errors } = evaluateRules([{ file: "x.md", when: () => true }, { name: "x", text: "inline", when: () => true }], ctx, dir);
	assert.deepEqual(sections, { dynamic_prompt_x: "inline" });
	assert.equal(errors.length, 1);
	assert.match(errors[0], /duplicate section dynamic_prompt_x/);
});

test("rules: empty text is skipped; non-array export is an error", () => {
	const dir = tmp();
	writeFileSync(join(dir, "e.md"), " \n");
	const r = evaluateRules([{ file: "e.md", when: () => true }, { name: "e2", text: "  ", when: () => true }], ctx, dir);
	assert.deepEqual(r, { sections: {}, errors: [] });
	assert.deepEqual(evaluateRules({ a: 1 }, ctx, dir).errors, ["default export must be an array"]);
});

test("rules: context exposes session, agent, model and system buckets", () => {
	const rules = [
		{ name: "cwd", text: "in work", when: (c: RuleContext) => c.session.cwd === "/work" && c.session.mode === "tui" && c.session.projectTrusted },
		{ name: "tool", text: "use grep", when: (c: RuleContext) => c.agent.tools.includes("grep") && c.agent.skills.includes("jj") && c.agent.slashCommands.includes("plan") },
		{ name: "ui", text: "interactive", when: (c: RuleContext) => c.session.hasUI },
		{
			name: "claude",
			text: "claude tip",
			when: (c: RuleContext) =>
				c.model?.provider === "anthropic" &&
				c.model.id.includes("claude") &&
				c.model.reasoning &&
				c.model.contextWindow >= 200_000 &&
				c.model.thinkingLevel === "high",
		},
		{ name: "sys", text: "mac studio", when: (c: RuleContext) => c.system.platform === "darwin" && c.system.hostname === "mac" && Boolean(c.system.env.STUDIO) },
	];
	const c1: RuleContext = {
		session: { cwd: "/work", mode: "tui", hasUI: false, projectTrusted: true },
		agent: { extensions: [], mcpServers: [], tools: ["grep", "read"], skills: ["jj"], slashCommands: ["plan"] },
		model: { provider: "anthropic", id: "claude-opus-5", reasoning: true, contextWindow: 1_000_000, thinkingLevel: "high" },
		system: { platform: "darwin", hostname: "mac", env: { STUDIO: "1" } },
	};
	assert.deepEqual(evaluateRules(rules, c1, tmp()).sections, {
		dynamic_prompt_cwd: "in work",
		dynamic_prompt_tool: "use grep",
		dynamic_prompt_claude: "claude tip",
		dynamic_prompt_sys: "mac studio",
	});
	const c2: RuleContext = { ...c1, model: { ...c1.model!, thinkingLevel: "off" } };
	assert.deepEqual(evaluateRules(rules, c2, tmp()).sections, {
		dynamic_prompt_cwd: "in work",
		dynamic_prompt_tool: "use grep",
		dynamic_prompt_sys: "mac studio",
	});
});

test("rules: fileCache avoids re-reading prompt files across evaluations", () => {
	const dir = tmp();
	writeFileSync(join(dir, "cached.md"), "v1");
	const cache = new Map<string, string>();
	const rules = [{ file: "cached.md", when: () => true }];
	assert.deepEqual(evaluateRules(rules, ctx, dir, cache).sections, { dynamic_prompt_cached: "v1" });
	writeFileSync(join(dir, "cached.md"), "v2");
	assert.deepEqual(evaluateRules(rules, ctx, dir, cache).sections, { dynamic_prompt_cached: "v1" });
});

test("rules: dynamic text(context) renders from context, skips empty, and reports errors", () => {
	const rules = [
		{ name: "model", text: (c: RuleContext) => `using ${c.model?.provider}/${c.model?.id} (${c.model?.thinkingLevel})`, when: (c: RuleContext) => Boolean(c.model) },
		{ name: "blank", text: () => "   ", when: () => true },
		{ name: "boom", text: () => { throw new Error("bad text"); }, when: () => true },
	];
	const c1: RuleContext = {
		...ctx,
		model: { provider: "anthropic", id: "claude-sonnet", reasoning: true, contextWindow: 200_000, thinkingLevel: "medium" },
	};
	const r1 = evaluateRules(rules, c1, tmp());
	assert.deepEqual(r1.sections, { dynamic_prompt_model: "using anthropic/claude-sonnet (medium)" });
	assert.equal(r1.errors.length, 1);
	assert.match(r1.errors[0], /^boom: bad text$/);

	const c2: RuleContext = { ...c1, model: { ...c1.model!, thinkingLevel: "high" } };
	assert.deepEqual(evaluateRules(rules, c2, tmp()).sections, {
		dynamic_prompt_model: "using anthropic/claude-sonnet (high)",
	});
});
