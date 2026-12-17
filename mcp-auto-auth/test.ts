import assert from "node:assert/strict";
import { test } from "node:test";
import { buildLoginArgs, parseNeedsAuth, runAutoAuth, type AutoAuthUI, type RunPi } from "./auth.ts";

test("parseNeedsAuth filters enabled OAuth servers in needs-auth state", () => {
	const input = JSON.stringify({
		servers: [
			{ name: "github", scope: "global", enabled: true, state: "connected" },
			{ name: "sentry", scope: "global", enabled: true, state: "needs-auth" },
			{ name: "local-docs", scope: "project", enabled: true, state: "needs-auth" },
			{ name: "disabled-one", scope: "global", enabled: false, state: "needs-auth" },
			{ name: "provider-one", scope: "global", enabled: true, state: "needs-auth", authProvider: "acme" },
		],
	});

	assert.deepEqual(parseNeedsAuth(input), [
		{ name: "sentry", scope: "global" },
		{ name: "local-docs", scope: "project" },
	]);
	assert.deepEqual(parseNeedsAuth("not json"), []);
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

test("runAutoAuth signs in sequentially, updates status, and summarizes", async () => {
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
						{ name: "sentry", scope: "global", enabled: true, state: "needs-auth" },
						{ name: "linear", scope: "global", enabled: true, state: "needs-auth" },
					],
				}),
				stderr: "",
			};
		}
		return { code: args[2] === "sentry" ? 0 : 1, stdout: "", stderr: "" };
	};

	const ui: AutoAuthUI = {
		setStatus: (_key, text) => statuses.push(text),
		notify: (msg, level) => notices.push({ msg, level }),
	};

	await runAutoAuth("/tmp", ui, new AbortController().signal, { quietIfNone: true, runPi });

	assert.deepEqual(calls, [
		["mcp", "list", "--json"],
		["mcp", "login", "sentry", "--timeout", "120"],
		["mcp", "login", "linear", "--timeout", "120"],
	]);
	assert.deepEqual(statuses, ["mcp auth 1/2: sentry", "mcp auth 2/2: linear", undefined]);
	assert.equal(notices.length, 2);
	assert.match(notices[1].msg, /signed in: sentry/);
	assert.match(notices[1].msg, /failed\/skipped: linear/);
	assert.equal(notices[1].level, "warning");
});

test("runAutoAuth stays silent on startup when nothing needs auth", async () => {
	const notices: string[] = [];
	const runPi: RunPi = async () => ({
		code: 0,
		stdout: JSON.stringify({
			servers: [{ name: "github", scope: "global", enabled: true, state: "connected" }],
		}),
		stderr: "",
	});
	const ui: AutoAuthUI = {
		setStatus: () => {},
		notify: (msg) => notices.push(msg),
	};

	await runAutoAuth("/tmp", ui, new AbortController().signal, { quietIfNone: true, runPi });
	assert.deepEqual(notices, []);

	await runAutoAuth("/tmp", ui, new AbortController().signal, { quietIfNone: false, runPi });
	assert.equal(notices.length, 1);
	assert.match(notices[0], /already authenticated/);
});
