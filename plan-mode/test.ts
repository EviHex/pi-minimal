import assert from "node:assert/strict";
import { describe, it } from "node:test";
import planMode from "./index.ts";
import { PROMPT_PLAN_MODE_ON, PROMPT_PLAN_MODE_REMINDER } from "./prompts.ts";
import { loadSettings } from "./settings.ts";

const fakePi = (settings: unknown) => ({ getSettings: () => settings }) as Parameters<typeof loadSettings>[0];

describe("loadSettings", () => {
	it("defaults to ctrl+alt+p when no key is set", () => {
		assert.equal(loadSettings(fakePi({})).keyboardShortcut, "ctrl+alt+p");
	});
	it("defaults when the plan-mode key is partial", () => {
		assert.equal(loadSettings(fakePi({ "pi-minimal": { "plan-mode": {} } })).keyboardShortcut, "ctrl+alt+p");
	});
	it("uses a custom shortcut", () => {
		const pi = fakePi({ "pi-minimal": { "plan-mode": { keyboardShortcut: "ctrl+alt+o" } } });
		assert.equal(loadSettings(pi).keyboardShortcut, "ctrl+alt+o");
	});
});

describe("plan-mode session reset", () => {
	it("resets on, used, prompt section, reminder, and footer status on session_start", async () => {
		const handlers = new Map<string, (...args: any[]) => any>();
		let planCommand: ((args: string, ctx: any) => Promise<void>) | undefined;
		const statuses: Array<string | undefined> = [];

		const pi = {
			getSettings: () => ({}),
			registerCommand: (name: string, spec: { handler: (args: string, ctx: any) => Promise<void> }) => {
				if (name === "plan") planCommand = spec.handler;
			},
			registerShortcut: () => {},
			on: (event: string, fn: (...args: any[]) => any) => handlers.set(event, fn),
		};

		const ctx = {
			hasUI: true,
			ui: {
				theme: { fg: (_color: string, text: string) => text },
				setStatus: (_key: string, text: string | undefined) => statuses.push(text),
				notify: () => {},
			},
		};

		planMode(pi as any);
		handlers.get("session_start")!({}, ctx);

		// Turn plan mode ON.
		await planCommand!("", ctx);
		assert.equal(statuses.at(-1), "⏸ plan");

		const sectionsOn: Record<string, string> = {};
		handlers.get("before_agent_start")!({ systemPromptOptions: { sections: sectionsOn } });
		assert.equal(sectionsOn.plan_mode, PROMPT_PLAN_MODE_ON);

		const ctxOn = handlers.get("context")!({ messages: [] });
		assert.equal(ctxOn?.messages.at(-1)?.content[0]?.text, PROMPT_PLAN_MODE_REMINDER);

		// Switch session (/new, /resume, /fork) fires session_start without reloading the module.
		handlers.get("session_start")!({}, ctx);
		assert.equal(statuses.at(-1), undefined);

		const sectionsReset: Record<string, string> = {};
		handlers.get("before_agent_start")!({ systemPromptOptions: { sections: sectionsReset } });
		assert.equal(sectionsReset.plan_mode, undefined);
		assert.equal(handlers.get("context")!({ messages: [] }), undefined);
	});
});
