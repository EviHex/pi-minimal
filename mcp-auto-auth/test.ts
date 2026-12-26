import assert from "node:assert/strict";
import { test } from "node:test";
import { buildLoginArgs, parseNeedsAuth, runAutoAuth, type AutoAuthUI, type RunPi } from "./auth.ts";

test("parseNeedsAuth filters OAuth servers in needs-auth state and rejects invalid reports", () => {
	const input = JSON.stringify({
		servers: [
			null,
			{ name: "", scope: "global", state: "needs-auth" },
			{ name: "github", scope: "global", state: "connected" },
			{ name: "sentry", scope: "global", state: "needs-auth" },
			{ name: "local-docs", scope: "project", state: "needs-auth" },
			{ name: "provider-one", scope: "global", state: "needs-auth", authProvider: "acme" },
		],
	});

	assert.deepEqual(parseNeedsAuth(input), [
		{ name: "sentry", scope: "global" },
		{ name: "local-docs", scope: "project" },
	]);
	assert.equal(parseNeedsAuth("not json"), null);
	assert.equal(parseNeedsAuth("null"), null);
	assert.equal(parseNeedsAuth("{}"), null);
});

test("buildLoginArgs adds --local only for project scope", () => {
	assert.deepEqual(buildLoginArgs({ name: "sentry", scope: "global" }), [
		"mcp",
		"login",
		"sentry",
		"--timeout",
		"120",
	]);
	assert.deepEqual(buildLoginArgs({ name: "local-docs", scope: "project" }), [
		"mcp",
		"login",
		"local-docs",
		"--timeout",
		"120",
		"--local",
	]);
});

test("runAutoAuth signs in sequentially, updates status, and reports failure reasons", async () => {
	const calls: string[][] = [];
	const statuses: Array<string | undefined> = [];
	const notices: Array<{ msg: string; level?: string }> = [];

	const runPi: RunPi = async (args) => {
		calls.push(args);
		if (args[1] === "list") {
			return {
				code: 1,
				stdout: JSON.stringify({
					servers: [
						{ name: "sentry", scope: "global", state: "needs-auth" },
						{ name: "linear", scope: "global", state: "needs-auth" },
					],
				}),
				stderr: "",
			};
		}
		return args[2] === "sentry"
			? { code: 0, stdout: "", stderr: "" }
			: { code: 1, stdout: "", stderr: "Sign-in cancelled\nmore detail" };
	};

	const ui: AutoAuthUI = {
		setStatus: (_key, text) => statuses.push(text),
		notify: (msg, level) => notices.push({ msg, level }),
	};

	await runAutoAuth("/tmp", ui, new AbortController().signal, { mode: "startup", runPi });

	assert.deepEqual(calls, [
		["mcp", "list", "--json"],
		["mcp", "login", "sentry", "--timeout", "120"],
		["mcp", "login", "linear", "--timeout", "120"],
	]);
	assert.deepEqual(statuses, ["mcp auth 1/2: sentry", "mcp auth 2/2: linear", undefined]);
	assert.equal(notices.length, 2);
	assert.match(notices[1].msg, /signed in: sentry/);
	assert.match(notices[1].msg, /failed: linear \(Sign-in cancelled\)/);
	assert.equal(notices[1].level, "warning");
});

test("runAutoAuth handles all-authenticated state quietly on startup and verbosely when manual", async () => {
	const notices: Array<{ msg: string; level?: string }> = [];
	const statuses: Array<string | undefined> = [];
	const ui: AutoAuthUI = {
		setStatus: (_key, text) => statuses.push(text),
		notify: (msg, level) => notices.push({ msg, level }),
	};

	const allConnected: RunPi = async () => ({
		code: 0,
		stdout: JSON.stringify({ servers: [{ name: "github", scope: "global", state: "connected" }] }),
		stderr: "",
	});

	await runAutoAuth("/tmp", ui, new AbortController().signal, { mode: "startup", runPi: allConnected });
	assert.equal(notices.length, 0);

	await runAutoAuth("/tmp", ui, new AbortController().signal, { mode: "manual", runPi: allConnected });
	assert.equal(notices.length, 1);
	assert.match(notices[0].msg, /no mcp server needs oauth sign-in/);
	assert.deepEqual(statuses.slice(-2), ["mcp auth: checking...", undefined]);
});

test("runAutoAuth reports list failures only when manual", async () => {
	const notices: Array<{ msg: string; level?: string }> = [];
	const ui: AutoAuthUI = {
		setStatus: () => {},
		notify: (msg, level) => notices.push({ msg, level }),
	};
	const brokenList: RunPi = async () => ({ code: 127, stdout: "", stderr: "pi: command not found\n" });

	await runAutoAuth("/tmp", ui, new AbortController().signal, { mode: "startup", runPi: brokenList });
	assert.equal(notices.length, 0);

	await runAutoAuth("/tmp", ui, new AbortController().signal, { mode: "manual", runPi: brokenList });
	assert.equal(notices.length, 1);
	assert.equal(notices[0].level, "error");
	assert.match(notices[0].msg, /failed to list mcp servers \(pi: command not found\)/);
});

test("runAutoAuth stops immediately and clears status when aborted mid-flow", async () => {
	const ac = new AbortController();
	const calls: string[][] = [];
	const statuses: Array<string | undefined> = [];
	const notices: string[] = [];

	const runPi: RunPi = async (args) => {
		calls.push(args);
		if (args[1] === "list") {
			return {
				code: 1,
				stdout: JSON.stringify({
					servers: [
						{ name: "sentry", scope: "global", state: "needs-auth" },
						{ name: "linear", scope: "global", state: "needs-auth" },
					],
				}),
				stderr: "",
			};
		}
		ac.abort();
		return { code: 143, stdout: "", stderr: "" };
	};

	const ui: AutoAuthUI = {
		setStatus: (_key, text) => statuses.push(text),
		notify: (msg) => notices.push(msg),
	};

	await runAutoAuth("/tmp", ui, ac.signal, { mode: "startup", runPi });

	assert.deepEqual(calls, [
		["mcp", "list", "--json"],
		["mcp", "login", "sentry", "--timeout", "120"],
	]);
	assert.deepEqual(statuses, ["mcp auth 1/2: sentry", undefined]);
	assert.equal(notices.length, 1); // only the initial "signing in" notice, no summary
});
