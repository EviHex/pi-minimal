import type {
	ExtensionAPI,
	ExtensionCommandContext,
	SessionTreeNode,
} from "@earendil-works/pi-coding-agent";
import { copyToClipboard, TreeSelectorComponent } from "@earendil-works/pi-coding-agent";
import { buildBranchTree, isNoOpTarget } from "./branch.ts";

type NavigateOptions = NonNullable<Parameters<ExtensionCommandContext["navigateTree"]>[1]>;
type FilterMode = NonNullable<ConstructorParameters<typeof TreeSelectorComponent>[7]>;
type KeyId = Parameters<ExtensionAPI["registerShortcut"]>[0];

export function loadShortcut(pi: ExtensionAPI): KeyId | undefined {
	const file = pi.getSettings() as {
		"pi-minimal"?: { rewind?: { keyboardShortcut?: unknown } };
	};
	const key = file["pi-minimal"]?.rewind?.keyboardShortcut;
	return typeof key === "string" && key.trim().length > 0 ? (key.trim() as KeyId) : undefined;
}

export type EntryPicker = (
	pi: ExtensionAPI,
	ctx: ExtensionCommandContext,
	tree: SessionTreeNode[],
	leafId: string | null,
	initialSelectedId: string | undefined,
	filterMode: FilterMode,
) => Promise<string | undefined>;

async function pickEntry(
	pi: ExtensionAPI,
	ctx: ExtensionCommandContext,
	tree: SessionTreeNode[],
	leafId: string | null,
	initialSelectedId: string | undefined,
	filterMode: FilterMode,
): Promise<string | undefined> {
	return ctx.ui.custom<string | undefined>((tui, _theme, _kb, done) => {
		const selector = new TreeSelectorComponent(
			tree,
			leafId,
			tui.terminal.rows,
			(entryId) => done(entryId),
			() => done(undefined),
			(entryId, label) => {
				pi.setLabel(entryId, label);
				tui.requestRender();
			},
			initialSelectedId,
			filterMode,
		);
		selector.onCopy = (text) => {
			if (!text) {
				ctx.ui.notify("nothing to copy", "warning");
				return;
			}
			try {
				copyToClipboard(text);
				ctx.ui.notify("copied", "info");
			} catch (err) {
				ctx.ui.notify(err instanceof Error ? err.message : String(err), "error");
			}
		};
		return selector;
	});
}

async function promptSummary(ctx: ExtensionCommandContext): Promise<NavigateOptions | undefined> {
	while (true) {
		const choice = await ctx.ui.select("summarize branch?", [
			"no summary",
			"summarize",
			"summarize with custom prompt",
		]);
		if (choice === undefined) return undefined;
		if (choice === "no summary") return { summarize: false };
		if (choice === "summarize") return { summarize: true };

		const customInstructions = await ctx.ui.editor("custom summarization instructions", "");
		if (customInstructions === undefined) continue;
		return { summarize: true, customInstructions };
	}
}

export async function runRewind(
	pi: ExtensionAPI,
	ctx: ExtensionCommandContext,
	pick: EntryPicker = pickEntry,
): Promise<void> {
	if (!ctx.hasUI || ctx.mode !== "tui") return;
	if (!ctx.isIdle()) {
		ctx.ui.notify("wait for the current response or compaction to finish before rewinding", "warning");
		return;
	}

	const settings = pi.getSettings();
	const filterMode: FilterMode = settings.treeFilterMode ?? "default";
	const skipSummaryPrompt = settings.branchSummary?.skipPrompt ?? false;
	let initialSelectedId: string | undefined;

	while (true) {
		const branch = ctx.sessionManager.getBranch();
		const tree = buildBranchTree(branch, ctx.sessionManager.getTree());
		if (tree.length === 0) {
			ctx.ui.notify("no entries in current branch", "info");
			return;
		}

		const leafId = ctx.sessionManager.getLeafId();
		const targetId = await pick(pi, ctx, tree, leafId, initialSelectedId, filterMode);
		if (!targetId) return;

		const currentLeafId = ctx.sessionManager.getLeafId();
		if (isNoOpTarget(targetId, currentLeafId, ctx.sessionManager.getEntry(targetId))) {
			ctx.ui.notify("already at this point", "info");
			return;
		}

		let options: NavigateOptions = { summarize: false };
		if (!skipSummaryPrompt) {
			const picked = await promptSummary(ctx);
			if (!picked) {
				initialSelectedId = targetId;
				continue;
			}
			options = picked;
		}

		if (!ctx.isIdle()) {
			ctx.ui.notify("wait for the current response or compaction to finish before rewinding", "warning");
			return;
		}

		if (options.summarize) ctx.ui.setWorkingMessage("summarizing branch...");
		try {
			const result = await ctx.navigateTree(targetId, options);
			if (result.cancelled) {
				ctx.ui.notify("rewind cancelled", "info");
			}
		} catch (err) {
			ctx.ui.notify(err instanceof Error ? err.message : String(err), "error");
		} finally {
			if (options.summarize) ctx.ui.setWorkingMessage(undefined);
		}
		return;
	}
}

export default function (pi: ExtensionAPI) {
	pi.registerCommand("rewind", {
		description: "Rewind along the current conversation branch",
		handler: async (_args, ctx) => runRewind(pi, ctx),
	});

	pi.on("session_start", () => {
		const shortcut = loadShortcut(pi);
		if (!shortcut) return;
		pi.registerShortcut(shortcut, {
			description: "Rewind along the current conversation branch",
			handler: (ctx) => {
				if (!ctx.hasUI || ctx.mode !== "tui") return;
				if (!ctx.isIdle()) {
					ctx.ui.notify("wait for the current response or compaction to finish before rewinding", "warning");
					return;
				}
				pi.sendUserMessage("/rewind", { expandPromptTemplates: true });
			},
		});
	});
}
