import { AssistantMessageComponent, getMarkdownTheme, type Theme } from "@earendil-works/pi-coding-agent";
import {
	type Component,
	Key,
	matchesKey,
	type OverlayOptions,
	truncateToWidth,
	type TUI,
	type TuiMouseEvent,
	type TuiMouseEventResult,
	visibleWidth,
} from "@earendil-works/pi-tui";
import type { Assistant, Child } from "./child.ts";
import { duration, formatContext, oneLine, shortModel, STATUS_STYLE } from "./ui.ts";

const HEIGHT_RATIO = 0.85;
const MARGIN = 1;

export const INSPECTOR_OVERLAY_OPTIONS = {
	width: "88%",
	maxHeight: `${Math.round(HEIGHT_RATIO * 100)}%`,
	anchor: "center",
	margin: MARGIN,
} satisfies OverlayOptions;

const SPINNER = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
const OSC133 = /\x1b\]133;[ABC]\x07/g;
const LAST_TEXT_MARKER = "\n\nLast text before it failed:\n";

export interface ViewportSlice {
	visible: string[];
	scrollTop: number;
	followEnd: boolean;
	overflow: boolean;
	below: number;
	thumbStart: number;
	thumbEnd: number;
}

/**
 * Slice rendered lines to a viewport. When `followEnd` is true, stays pinned to the tail; once the
 * reader scrolls up, `scrollTop` stays anchored so streaming output does not shift what they are
 * reading. Reaching the bottom again re-enables `followEnd`.
 */
export function sliceViewport(lines: readonly string[], maxRows: number, scrollTop: number, followEnd: boolean): ViewportSlice {
	const rows = Math.max(1, maxRows);
	const maxTop = Math.max(0, lines.length - rows);
	const top = followEnd ? maxTop : Math.min(Math.max(0, scrollTop), maxTop);
	const visible = lines.slice(top, top + rows);
	const overflow = lines.length > rows;
	const below = Math.max(0, maxTop - top);
	if (!overflow) return { visible, scrollTop: 0, followEnd: true, overflow: false, below: 0, thumbStart: 0, thumbEnd: 0 };
	const thumbSize = Math.max(1, Math.round((rows / lines.length) * rows));
	const thumbStart = maxTop > 0 ? Math.round((top / maxTop) * (rows - thumbSize)) : 0;
	return {
		visible,
		scrollTop: top,
		followEnd: followEnd || top >= maxTop,
		overflow: true,
		below,
		thumbStart,
		thumbEnd: thumbStart + thumbSize,
	};
}

const formatArgs = (args: unknown, max: number) => (args === undefined || args === null ? "" : oneLine(JSON.stringify(args), max));

function textFromParts(content: string | readonly { type: string; text?: string }[]): string {
	if (typeof content === "string") return content;
	return content
		.flatMap((part) => (part.type === "text" && part.text ? [part.text] : []))
		.join("\n")
		.trim();
}

export interface InspectorConfig {
	getChildren: () => Child[];
	initialId: number;
	hideThinkingBlock: boolean;
}

/**
 * Centered read-only modal overlay that shows a sub-agent's live progress (messages, tool calls,
 * streaming deltas, active tools, failure reason) with scroll lock and keyboard switching.
 */
export class SubagentInspectorPanel implements Component {
	private tui: TUI;
	private theme: Theme;
	private config: InspectorConfig;
	private done: () => void;

	private selectedId: number;
	private scrollTop = 0;
	private followEnd = true;
	private bodyRows = 10;
	private spinFrame = 0;
	private spinTimer: ReturnType<typeof setInterval> | undefined;
	private closed = false;
	private assistantCache = new WeakMap<Assistant, AssistantMessageComponent>();
	private partialView: AssistantMessageComponent | undefined;

	constructor(tui: TUI, theme: Theme, config: InspectorConfig, done: () => void) {
		this.tui = tui;
		this.theme = theme;
		this.config = config;
		this.done = done;
		this.selectedId = config.initialId;
		this.syncSpinner();
	}

	/** Called by the extension whenever any child status or tool changes. */
	onUpdate(): void {
		if (this.closed) return;
		this.syncSpinner();
		this.tui.requestRender();
	}

	dispose(): void {
		this.closed = true;
		this.stopSpinner();
	}

	handleInput(data: string): void {
		if (matchesKey(data, Key.ctrl("c")) || matchesKey(data, Key.escape)) {
			this.done();
			return;
		}
		if (matchesKey(data, Key.up)) return this.scrollBy(-1);
		if (matchesKey(data, Key.down)) return this.scrollBy(1);
		if (matchesKey(data, Key.pageUp) || matchesKey(data, Key.ctrl("up"))) {
			return this.scrollBy(-Math.max(1, Math.floor(this.bodyRows / 2)));
		}
		if (matchesKey(data, Key.pageDown) || matchesKey(data, Key.ctrl("down"))) {
			return this.scrollBy(Math.max(1, Math.floor(this.bodyRows / 2)));
		}
		if (matchesKey(data, Key.left) || matchesKey(data, Key.shift("tab"))) return this.stepChild(-1);
		if (matchesKey(data, Key.right) || matchesKey(data, Key.tab)) return this.stepChild(1);
	}

	handleMouse(event: TuiMouseEvent): TuiMouseEventResult | undefined {
		if (event.type !== "wheel" || !event.wheelDelta) return undefined;
		this.scrollBy(event.wheelDelta);
		return { handled: true, render: true };
	}

	render(width: number): string[] {
		const outer = Math.max(8, width);
		const inner = outer - 2;
		const content = Math.max(1, inner - 2);
		const border = (s: string) => this.theme.fg("border", s);
		const frame = (text: string) => `${border("│")} ${truncateToWidth(text, content, "…", true)} ${border("│")}`;

		const list = this.config.getChildren();
		const child = this.currentChild(list);
		const idx = child ? list.findIndex((c) => c.id === child.id) : -1;

		const titleText = child
			? `#${child.id} ${oneLine(child.label || child.task, 36).toLowerCase()}${list.length > 1 ? ` (${idx + 1}/${list.length})` : ""}`
			: "sub-agent";
		const title = ` ${this.theme.fg("accent", this.theme.bold(titleText))} `;
		const badge = ` ${child ? this.headerBadge(child) : this.theme.fg("dim", "none")} `;
		const fill = inner - 1 - visibleWidth(title) - visibleWidth(badge) - 1;
		const top =
			fill >= 1
				? `${border("╭─")}${title}${border("─".repeat(fill))}${badge}${border("─╮")}`
				: `${border("╭")}${truncateToWidth(title, inner, "…", true)}${border("╮")}`;
		const bottom = `${border("╰")}${border("─".repeat(inner))}${border("╯")}`;

		const rows = this.tui.terminal.rows;
		const targetHeight = Math.max(4, Math.min(Math.floor(rows * HEIGHT_RATIO), rows - MARGIN * 2));
		// Fixed panel height: top(1) + body(bodyRows) + footer(1) + bottom(1).
		this.bodyRows = Math.max(1, targetHeight - 3);

		// Reserve scrollbar columns up front so Markdown's single-width cache stays warm across frames.
		const hasTrack = content > 4;
		const bodyWidth = hasTrack ? content - 2 : content;
		const bodyLines = child ? this.renderChildBody(child, bodyWidth) : [this.theme.fg("muted", "no sub-agent available")];
		const view = sliceViewport(bodyLines, this.bodyRows, this.scrollTop, this.followEnd);
		this.scrollTop = view.scrollTop;
		this.followEnd = view.followEnd;

		const viewportLines = view.visible.map((line, i) => {
			if (!view.overflow || !hasTrack) return frame(line);
			const bar =
				i >= view.thumbStart && i < view.thumbEnd
					? this.theme.fg("scrollbarThumb", "┃")
					: this.theme.fg("scrollbarTrack", "│");
			return frame(`${truncateToWidth(line, bodyWidth, "…", true)} ${bar}`);
		});
		while (viewportLines.length < this.bodyRows) viewportLines.push(frame(""));

		const footerLeft = this.footerLeft(child, list.length, view.overflow, view.below);
		const footerRight = this.footerRight(child);
		const gap = content - visibleWidth(footerLeft) - visibleWidth(footerRight);
		const footer =
			gap >= 1 ? frame(`${footerLeft}${" ".repeat(gap)}${footerRight}`) : frame(truncateToWidth(footerLeft, content, "…"));

		return [top, ...viewportLines, footer, bottom];
	}

	invalidate(): void {
		this.assistantCache = new WeakMap();
		this.partialView?.invalidate();
	}

	private currentChild(list: Child[]): Child | undefined {
		return list.find((c) => c.id === this.selectedId) ?? list[0];
	}

	private stepChild(delta: number): void {
		const list = this.config.getChildren();
		if (list.length <= 1) return;
		const cur = list.findIndex((c) => c.id === this.selectedId);
		const next = ((cur < 0 ? 0 : cur) + delta + list.length) % list.length;
		this.selectedId = list[next].id;
		this.followEnd = true;
		this.scrollTop = 0;
		this.syncSpinner();
		this.tui.requestRender();
	}

	private scrollBy(delta: number): void {
		this.followEnd = false;
		this.scrollTop = Math.max(0, this.scrollTop + delta);
		this.tui.requestRender();
	}

	private headerBadge(child: Child): string {
		const { glyph, color } = STATUS_STYLE[child.status];
		const elapsed = duration((child.endedAt ?? Date.now()) - child.startedAt);
		const ctx = formatContext(child.contextTokens, child.contextWindow);
		return [
			`${this.theme.fg(color, glyph)} ${this.theme.fg("dim", child.status)}`,
			this.theme.fg("dim", `${child.tools} tools`),
			ctx ? this.theme.fg("dim", ctx) : "",
			this.theme.fg("dim", elapsed),
		]
			.filter(Boolean)
			.join(this.theme.fg("dim", " · "));
	}

	private assistantComponent(msg: Assistant): AssistantMessageComponent {
		let comp = this.assistantCache.get(msg);
		if (!comp) {
			comp = new AssistantMessageComponent(msg, this.config.hideThinkingBlock, getMarkdownTheme(), undefined, 0);
			this.assistantCache.set(msg, comp);
		}
		return comp;
	}

	private renderAssistantMessage(msg: Assistant, width: number, lines: string[], streaming = false): void {
		const hasVisibleBody = msg.content.some(
			(p) => (p.type === "text" && p.text.trim()) || (p.type === "thinking" && !this.config.hideThinkingBlock && p.thinking.trim()),
		);
		if (hasVisibleBody) {
			let comp: AssistantMessageComponent;
			if (streaming) {
				this.partialView ??= new AssistantMessageComponent(undefined, this.config.hideThinkingBlock, getMarkdownTheme(), undefined, 0);
				this.partialView.updateContent(msg, true);
				comp = this.partialView;
			} else {
				comp = this.assistantComponent(msg);
			}
			for (const line of comp.render(width)) lines.push(line.replace(OSC133, ""));
		}
		for (const part of msg.content) {
			if (part.type !== "toolCall") continue;
			const argText = formatArgs(part.arguments, Math.max(20, width - part.name.length - 4));
			lines.push(
				`${this.theme.fg("accent", "→")} ${this.theme.fg("toolTitle", part.name)}${argText ? ` ${this.theme.fg("dim", argText)}` : ""}`,
			);
		}
	}

	private renderChildBody(child: Child, width: number): string[] {
		const lines: string[] = [];
		const taskLine = oneLine(child.task, Math.max(20, width - 6));
		if (taskLine) lines.push(`${this.theme.fg("dim", "task:")} ${this.theme.fg("muted", taskLine)}`, "");

		// Skip index 0 (the internal childPrompt wrapper) so the viewer shows real progress.
		const feed = child.messages.slice(1);
		for (const msg of feed) {
			if (msg.role === "assistant") {
				this.renderAssistantMessage(msg, width, lines, false);
				lines.push("");
			} else if (msg.role === "toolResult") {
				const name = msg.toolName || "tool";
				const preview = oneLine(textFromParts(msg.content), Math.max(20, width - name.length - 6));
				const glyph = msg.isError ? this.theme.fg("error", "✗") : this.theme.fg("success", "✓");
				lines.push(`${glyph} ${this.theme.fg("dim", name)}${preview ? ` ${this.theme.fg("dim", preview)}` : ""}`);
			} else if (msg.role === "user") {
				const text = oneLine(textFromParts(msg.content), Math.max(20, width - 4));
				if (text) lines.push(`${this.theme.fg("accent", "›")} ${this.theme.fg("muted", text)}`, "");
			}
		}

		let hasLive = false;
		if (child.status === "running" && child.live) {
			const streamContent: Assistant["content"] = [];
			if (!this.config.hideThinkingBlock && child.live.thinking?.trim()) {
				streamContent.push({ type: "thinking", thinking: child.live.thinking });
			}
			if (child.live.text?.trim()) {
				streamContent.push({ type: "text", text: child.live.text });
			}
			if (streamContent.length) {
				hasLive = true;
				const synthetic = {
					role: "assistant" as const,
					content: streamContent,
					api: "",
					provider: "",
					model: child.model,
					usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
					stopReason: "stop" as const,
					timestamp: Date.now(),
				} as Assistant;
				this.renderAssistantMessage(synthetic, width, lines, true);
			}
			for (const tool of child.live.tools) {
				hasLive = true;
				const spin = this.theme.fg("accent", SPINNER[this.spinFrame % SPINNER.length]);
				const argText = formatArgs(tool.args, Math.max(20, width - tool.name.length - 6));
				lines.push(`${spin} ${this.theme.fg("toolTitle", tool.name)}${argText ? ` ${this.theme.fg("dim", argText)}` : ""}`);
			}
		}

		if (child.status === "failed" && child.output) {
			const marker = child.output.indexOf(LAST_TEXT_MARKER);
			const failure = (marker >= 0 && feed.length ? child.output.slice(0, marker) : child.output).trim();
			if (failure) {
				lines.push("");
				for (const line of failure.split("\n")) lines.push(this.theme.fg("error", line));
			}
		} else if (child.status !== "running" && !feed.length && child.output) {
			for (const line of child.output.split("\n")) lines.push(this.theme.fg("muted", line));
		} else if (!feed.length && !hasLive) {
			lines.push(this.theme.fg("muted", child.status === "running" ? "starting sub-agent…" : "no output"));
		}

		while (lines.length && lines[lines.length - 1] === "") lines.pop();
		return lines;
	}

	private footerLeft(child: Child | undefined, count: number, overflow: boolean, below: number): string {
		if (below > 0) return this.theme.fg("muted", `↓ ${below} more`) + this.theme.fg("dim", " · ↑/↓ PgUp/Dn or wheel");
		const hints = [overflow ? "↑/↓ PgUp/Dn or wheel" : "", count > 1 ? "←/→ switch" : ""].filter(Boolean).join(" · ");
		if (child?.status === "running") {
			const spin = this.theme.fg("accent", SPINNER[this.spinFrame % SPINNER.length]);
			const activity = `${child.activity || "running"} · ${duration(Date.now() - child.startedAt)}`;
			return `${spin} ${this.theme.fg("dim", hints ? `${activity} · ${hints}` : activity)}`;
		}
		return this.theme.fg("dim", hints || "read-only");
	}

	private footerRight(child: Child | undefined): string {
		const model = child?.model ? `${this.theme.fg("dim", shortModel(child.model))} · ` : "";
		return `${model}${this.theme.fg("dim", "esc close")}`;
	}

	private syncSpinner(): void {
		const child = this.currentChild(this.config.getChildren());
		if (child?.status === "running" && !this.closed) {
			if (this.spinTimer) return;
			this.spinTimer = setInterval(() => {
				if (this.closed) return this.stopSpinner();
				if (this.currentChild(this.config.getChildren())?.status !== "running") return this.stopSpinner();
				this.spinFrame = (this.spinFrame + 1) % SPINNER.length;
				this.tui.requestRender();
			}, 120);
		} else {
			this.stopSpinner();
		}
	}

	private stopSpinner(): void {
		if (this.spinTimer) clearInterval(this.spinTimer);
		this.spinTimer = undefined;
	}
}
