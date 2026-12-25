import assert from "node:assert/strict";
import test from "node:test";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import extension from "./index.ts";
import {
	DEFAULT_SETTINGS,
	DEFAULT_TIMEOUT,
	MAX_TIMEOUT,
	loadSettings,
	resolveTimeout,
	timeoutHint,
} from "./resolve.ts";

test("resolveTimeout applies default for missing or invalid values", () => {
	for (const input of [undefined, null, 0, -5, Number.NaN, Number.POSITIVE_INFINITY, "30"]) {
		assert.deepEqual(resolveTimeout(input), { value: DEFAULT_TIMEOUT, reason: "defaulted" });
	}
});

test("resolveTimeout preserves valid values and clamps over ceiling", () => {
	assert.deepEqual(resolveTimeout(15), { value: 15, reason: "explicit" });
	assert.deepEqual(resolveTimeout(MAX_TIMEOUT), { value: MAX_TIMEOUT, reason: "explicit" });
	assert.deepEqual(resolveTimeout(99999), { value: MAX_TIMEOUT, reason: "clamped" });
});

test("loadSettings merges overrides and clamps defaultTimeout to maxTimeout", () => {
	assert.deepEqual(loadSettings({ getSettings: () => ({}) }), DEFAULT_SETTINGS);
	assert.deepEqual(
		loadSettings({
			getSettings: () => ({ "pi-minimal": { "bash-timeout": { defaultTimeout: 120, maxTimeout: 600 } } }),
		}),
		{ defaultTimeout: 120, maxTimeout: 600 },
	);
	assert.deepEqual(
		loadSettings({
			getSettings: () => ({ "pi-minimal": { "bash-timeout": { defaultTimeout: 900, maxTimeout: 300 } } }),
		}),
		{ defaultTimeout: 300, maxTimeout: 300 },
	);
	assert.deepEqual(
		loadSettings({
			getSettings: () => ({ "pi-minimal": { "bash-timeout": { defaultTimeout: -1, maxTimeout: 0 } } }),
		}),
		DEFAULT_SETTINGS,
	);
});

test("timeoutHint tailors guidance to reason", () => {
	assert.match(timeoutHint("defaulted", DEFAULT_SETTINGS), /defaulted to 60s/);
	assert.match(timeoutHint("clamped", DEFAULT_SETTINGS), /capped at 1800s/);
	assert.match(timeoutHint("explicit", DEFAULT_SETTINGS), /Pass a larger/);
});

test("extension hooks inject timeout and append matching hint on timeout error", () => {
	const handlers = new Map<string, (event: any) => any>();
	const fakePi = {
		getSettings: () => ({ "pi-minimal": { "bash-timeout": { defaultTimeout: 30, maxTimeout: 120 } } }),
		on(event: string, handler: (e: any) => any) {
			handlers.set(event, handler);
		},
	} as unknown as ExtensionAPI;

	extension(fakePi);
	handlers.get("session_start")!({});

	// Missing timeout -> defaulted to 30s
	const call1 = { toolName: "bash", toolCallId: "c1", input: { command: "sleep 60" } as Record<string, unknown> };
	handlers.get("tool_call")!(call1);
	assert.equal(call1.input.timeout, 30);

	const res1 = handlers.get("tool_result")!({
		toolName: "bash",
		toolCallId: "c1",
		isError: true,
		content: [{ type: "text", text: "Command timed out after 30 seconds" }],
	});
	assert.equal(res1.content.length, 2);
	assert.match(res1.content[1].text, /defaulted to 30s/);

	// Explicit timeout -> preserved, gets explicit hint on timeout
	const call2 = { toolName: "bash", toolCallId: "c2", input: { command: "sleep 10", timeout: 2 } as Record<string, unknown> };
	handlers.get("tool_call")!(call2);
	assert.equal(call2.input.timeout, 2);

	const res2 = handlers.get("tool_result")!({
		toolName: "bash",
		toolCallId: "c2",
		isError: true,
		content: [{ type: "text", text: "Command timed out after 2 seconds" }],
	});
	assert.match(res2.content[1].text, /Pass a larger/);

	// Non-timeout error -> untouched
	const call3 = { toolName: "bash", toolCallId: "c3", input: { command: "false" } as Record<string, unknown> };
	handlers.get("tool_call")!(call3);
	const res3 = handlers.get("tool_result")!({
		toolName: "bash",
		toolCallId: "c3",
		isError: true,
		content: [{ type: "text", text: "exit code 1" }],
	});
	assert.equal(res3, undefined);
});
