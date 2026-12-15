import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type {
	ExtensionAPI,
	ExtensionCommandContext,
	SessionEntry,
	SessionTreeNode,
} from "@earendil-works/pi-coding-agent";
import { buildBranchTree, isNoOpTarget } from "./branch.ts";
import { type EntryPicker, loadShortcut, runRewind } from "./index.ts";

function fakeMessage(
	id: string,
	parentId: string | null,
	role: "user" | "assistant" = "user",
): SessionEntry {
	return {
		type: "message",
		id,
		parentId,
		timestamp: "2026-01-01T00:00:00.000Z",
		message: { role, content: id, timestamp: 0 },
	} as SessionEntry;
}

function fakeCustomMessage(id: string, parentId: string | null): SessionEntry {
	return {
		type: "custom_message",
		id,
		parentId,
		timestamp: "2026-01-01T00:00:00.000Z",
		customType: "note",
		content: id,
		display: true,
	} as SessionEntry;
}

function fakePi(settings: Record<string, unknown> = {}): ExtensionAPI {
	return { getSettings: () => settings } as unknown as ExtensionAPI;
}

describe("buildBranchTree", () => {
	it("returns an empty array for an empty branch", () => {
		assert.deepEqual(buildBranchTree([]), []);
	});

	it("handles a single-entry branch", () => {
		const a = fakeMessage("a", null);
		const tree = buildBranchTree([a]);
		assert.equal(tree.length, 1);
		assert.equal(tree[0].entry.id, "a");
		assert.deepEqual(tree[0].children, []);
	});

	it("chains entries into a single-child tree and preserves label + labelTimestamp", () => {
		const a = fakeMessage("a", null);
		const b = fakeMessage("b", "a");
		const c = fakeMessage("c", "b");
		const fullRoots: SessionTreeNode[] = [
			{
				entry: a,
				children: [
					{
						entry: b,
						label: "checkpoint",
						labelTimestamp: "2026-01-01T01:00:00.000Z",
						children: [{ entry: c, children: [] }],
					},
				],
			},
		];

		const tree = buildBranchTree([a, b, c], fullRoots);
		assert.equal(tree.length, 1);
		assert.equal(tree[0].entry.id, "a");
		assert.equal(tree[0].label, undefined);

		const nodeB = tree[0].children[0];
		assert.equal(nodeB.entry.id, "b");
		assert.equal(nodeB.label, "checkpoint");
		assert.equal(nodeB.labelTimestamp, "2026-01-01T01:00:00.000Z");

		const nodeC = nodeB.children[0];
		assert.equal(nodeC.entry.id, "c");
		assert.deepEqual(nodeC.children, []);
	});
});

describe("isNoOpTarget", () => {
	it("treats selecting the current assistant leaf as a no-op", () => {
		const leaf = fakeMessage("a2", "u1", "assistant");
		assert.equal(isNoOpTarget("a2", "a2", leaf), true);
	});

	it("allows selecting the current user or custom_message leaf", () => {
		assert.equal(isNoOpTarget("u1", "u1", fakeMessage("u1", null, "user")), false);
		assert.equal(isNoOpTarget("c1", "c1", fakeCustomMessage("c1", "u1")), false);
	});

	it("allows selecting any earlier ancestor", () => {
		const earlier = fakeMessage("a1", "u1", "assistant");
		assert.equal(isNoOpTarget("a1", "a2", earlier), false);
	});
});

describe("loadShortcut", () => {
	it("returns undefined when unconfigured or blank", () => {
		assert.equal(loadShortcut(fakePi({})), undefined);
		assert.equal(loadShortcut(fakePi({ "pi-minimal": { rewind: { keyboardShortcut: "   " } } })), undefined);
		assert.equal(loadShortcut(fakePi({ "pi-minimal": { rewind: { keyboardShortcut: 123 } } })), undefined);
	});

	it("returns trimmed shortcut under pi-minimal.rewind", () => {
		assert.equal(
			loadShortcut(fakePi({ "pi-minimal": { rewind: { keyboardShortcut: " ctrl+r " } } })),
			"ctrl+r",
		);
	});
});

describe("runRewind", () => {
	function makeCtx(overrides: {
		entries: SessionEntry[];
		leafId: string | null;
		idle?: boolean;
		selectChoices?: Array<string | undefined>;
	}) {
		const notifications: Array<{ msg: string; level: string }> = [];
		const workingMessages: Array<string | undefined> = [];
		const navigated: Array<{ id: string; opts: unknown }> = [];
		const selectQueue = [...(overrides.selectChoices ?? ["no summary"])];
		const byId = new Map(overrides.entries.map((e) => [e.id, e]));

		const ctx = {
			hasUI: true,
			mode: "tui",
			isIdle: () => overrides.idle ?? true,
			sessionManager: {
				getBranch: () => overrides.entries,
				getTree: () => [],
				getLeafId: () => overrides.leafId,
				getEntry: (id: string) => byId.get(id),
			},
			ui: {
				notify: (msg: string, level: string) => notifications.push({ msg, level }),
				select: async () => selectQueue.shift(),
				editor: async () => undefined,
				setWorkingMessage: (msg?: string) => workingMessages.push(msg),
			},
			navigateTree: async (id: string, opts?: unknown) => {
				navigated.push({ id, opts });
				return { cancelled: false };
			},
		} as unknown as ExtensionCommandContext;

		return { ctx, notifications, workingMessages, navigated };
	}

	it("aborts early with a warning when busy", async () => {
		const { ctx, notifications, navigated } = makeCtx({
			entries: [fakeMessage("u1", null, "user")],
			leafId: "u1",
			idle: false,
		});
		let picked = false;
		const picker: EntryPicker = async () => {
			picked = true;
			return "u1";
		};
		await runRewind(fakePi(), ctx, picker);
		assert.equal(picked, false);
		assert.equal(navigated.length, 0);
		assert.equal(notifications[0]?.level, "warning");
	});

	it("skips summary prompt and navigation when selecting current assistant leaf", async () => {
		const u1 = fakeMessage("u1", null, "user");
		const a1 = fakeMessage("a1", "u1", "assistant");
		const { ctx, notifications, navigated } = makeCtx({
			entries: [u1, a1],
			leafId: "a1",
		});
		await runRewind(fakePi(), ctx, async () => "a1");
		assert.equal(navigated.length, 0);
		assert.equal(notifications[0]?.msg, "already at this point");
	});

	it("uses Pi native treeFilterMode and branchSummary.skipPrompt", async () => {
		const u1 = fakeMessage("u1", null, "user");
		const a1 = fakeMessage("a1", "u1", "assistant");
		const { ctx, navigated } = makeCtx({
			entries: [u1, a1],
			leafId: "a1",
			selectChoices: [],
		});
		let seenFilter: string | undefined;
		const picker: EntryPicker = async (_pi, _ctx, _tree, _leafId, _init, filterMode) => {
			seenFilter = filterMode;
			return "u1";
		};
		await runRewind(
			fakePi({ treeFilterMode: "user-only", branchSummary: { skipPrompt: true } }),
			ctx,
			picker,
		);
		assert.equal(seenFilter, "user-only");
		assert.deepEqual(navigated, [{ id: "u1", opts: { summarize: false } }]);
	});

	it("re-opens picker at same entry when summary prompt is cancelled, and clears working message after summarizing", async () => {
		const u1 = fakeMessage("u1", null, "user");
		const a1 = fakeMessage("a1", "u1", "assistant");
		const { ctx, navigated, workingMessages } = makeCtx({
			entries: [u1, a1],
			leafId: "a1",
			selectChoices: [undefined, "summarize"],
		});
		const seenInitialIds: Array<string | undefined> = [];
		const picker: EntryPicker = async (_pi, _ctx, _tree, _leafId, initialId) => {
			seenInitialIds.push(initialId);
			return "u1";
		};
		await runRewind(fakePi(), ctx, picker);
		assert.deepEqual(seenInitialIds, [undefined, "u1"]);
		assert.deepEqual(navigated, [{ id: "u1", opts: { summarize: true } }]);
		assert.deepEqual(workingMessages, ["summarizing branch...", undefined]);
	});
});
