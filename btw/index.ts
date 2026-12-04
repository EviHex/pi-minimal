import type { AssistantMessage, Message, Model } from "@earendil-works/pi-ai";
import type { ThinkingLevel } from "@earendil-works/pi-agent-core";
import {
	AssistantMessageComponent,
	buildSessionContext,
	convertToLlm,
	getMarkdownTheme,
	getSelectListTheme,
	UserMessageComponent,
	type ExtensionAPI,
	type ExtensionContext,
	type Theme,
} from "@earendil-works/pi-coding-agent";
import {
	type Component,
	Editor,
	type Focusable,
	Key,
	matchesKey,
	truncateToWidth,
	type TUI,
	type TuiMouseEvent,
	type TuiMouseEventResult,
	visibleWidth,
} from "@earendil-works/pi-tui";
import {
	keepSideAnswer,
	settledConversation,
	sideUserMessage,
	sliceViewport,
	withImagesBlocked,
} from "./side-question.js";

const OVERLAY_OPTIONS = {
	width: "88%" as const,
	maxHeight: "85%" as const,
	anchor: "center" as const,
	margin: 1,
};

const SPINNER = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
const OSC133 = /\x1b\]133;[ABC]\x07/g;

type AskFn = (messages: Message[], signal: AbortSignal) => ReturnType<ExtensionContext["modelRegistry"]["streamSimple"]>;

interface PanelConfig {
	base: Message[];
	askFn: AskFn;
	model: Model<any>;
	level: ThinkingLevel;
	hideThinkingBlock: boolean;
	initialQuestion: string;
}

interface TurnEntry {
	user: UserMessageComponent;
	assistant: AssistantMessageComponent;
}

class BtwPanel implements Component, Focusable {
	private tui: TUI;
	private theme: Theme;
	private editor: Editor;
	private config: PanelConfig;
	private done: () => void;

	private threadMessages: Message[] = [];
	private turns: TurnEntry[] = [];
	private running: AbortController | undefined;
	private startedAt = 0;
	private receivedText = false;
	private spinFrame = 0;
	private spinTimer: ReturnType<typeof setInterval> | undefined;
	private draftNotice = false;
	private scrollTop = 0;
	private followEnd = true;
	private bodyRows = 10;
	private closed = false;

	constructor(tui: TUI, theme: Theme, config: PanelConfig, done: () => void) {
		this.tui = tui;
		this.theme = theme;
		this.config = config;
		this.done = done;
		this.editor = new Editor(
			tui,
			{
				borderColor: theme.getThinkingBorderColor(config.level),
				selectList: getSelectListTheme(),
			},
			{ paddingX: 1 },
		);
		this.editor.onSubmit = (value) => {
			const question = value.trim();
			if (!question) return;
			if (this.running) {
				this.editor.setText(value);
				this.draftNotice = true;
				this.tui.requestRender();
				return;
			}
			this.draftNotice = false;
			this.editor.addToHistory(question);
			void this.ask(question);
		};
		if (config.initialQuestion) void this.ask(config.initialQuestion);
	}

	get focused(): boolean {
		return this.editor.focused;
	}

	set focused(value: boolean) {
		this.editor.focused = value;
	}

	dispose(): void {
		this.closed = true;
		this.stopSpinner();
		this.running?.abort();
		this.running = undefined;
	}

	handleInput(data: string): void {
		if (matchesKey(data, Key.ctrl("c")) || matchesKey(data, Key.escape)) {
			if (this.running && !this.running.signal.aborted) {
				this.running.abort();
				this.tui.requestRender();
				return;
			}
			this.dispose();
			this.done();
			return;
		}
		if (matchesKey(data, Key.pageUp) || matchesKey(data, Key.ctrl("up"))) {
			return this.scrollBy(-Math.max(1, Math.floor(this.bodyRows / 2)));
		}
		if (matchesKey(data, Key.pageDown) || matchesKey(data, Key.ctrl("down"))) {
			return this.scrollBy(Math.max(1, Math.floor(this.bodyRows / 2)));
		}
		if (this.draftNotice) this.draftNotice = false;
		this.editor.handleInput(data);
		this.tui.requestRender();
	}

	handleMouse(event: TuiMouseEvent): TuiMouseEventResult | undefined {
		if (event.type !== "wheel" || !event.wheelDelta) return undefined;
		this.scrollBy(event.wheelDelta);
		return { handled: true, render: true };
	}

	render(width: number): string[] {
		const outer = Math.max(16, width);
		const inner = outer - 2; // left + right border columns
		const content = Math.max(1, inner - 2); // 1-col breathing margin inside the border
		const border = (s: string) => this.theme.fg("border", s);
		const frame = (text: string) => `${border("│")} ${truncateToWidth(text, content, "…", true)} ${border("│")}`;

		// Top border: ╭─ btw ──────────────── ephemeral ─╮
		const title = ` ${this.theme.fg("accent", this.theme.bold("btw"))} `;
		const badge = ` ${this.theme.fg("dim", "ephemeral")} `;
		const fill = inner - 1 - visibleWidth(title) - visibleWidth(badge) - 1;
		const top =
			fill >= 1
				? `${border("╭─")}${title}${border("─".repeat(fill))}${badge}${border("─╮")}`
				: `${border("╭")}${truncateToWidth(title, inner, "…", true)}${border("╮")}`;
		const bottom = `${border("╰")}${border("─".repeat(inner))}${border("╯")}`;

		const editorLines = this.editor.render(content).map(frame);
		const rows = this.tui.terminal.rows;
		const targetHeight = Math.max(10, Math.min(Math.floor(rows * 0.85), rows - 2));
		// Fixed panel height: top(1) + body(bodyRows) + editor(editorLines.length) + footer(1) + bottom(1).
		this.bodyRows = Math.max(3, targetHeight - 3 - editorLines.length);

		let viewportLines: string[];
		let overflow = false;
		let below = 0;

		if (!this.turns.length) {
			viewportLines = this.renderEmptyState(content, this.bodyRows).map(frame);
		} else {
			let bodyLines = this.renderTurns(content);
			overflow = bodyLines.length > this.bodyRows;
			if (overflow && content > 4) {
				bodyLines = this.renderTurns(content - 2);
				overflow = bodyLines.length > this.bodyRows;
			}
			const view = sliceViewport(bodyLines, this.bodyRows, this.scrollTop, this.followEnd);
			this.scrollTop = view.scrollTop;
			this.followEnd = view.followEnd;
			overflow = view.overflow;
			below = view.below;

			viewportLines = view.visible.map((line, i) => {
				if (!view.overflow || content <= 4) return frame(line);
				const bar =
					i >= view.thumbStart && i < view.thumbEnd
						? this.theme.fg("scrollbarThumb", "┃")
						: this.theme.fg("scrollbarTrack", "│");
				return frame(`${truncateToWidth(line, content - 2, "…", true)} ${bar}`);
			});
			while (viewportLines.length < this.bodyRows) viewportLines.push(frame(""));
		}

		const footerLeft = this.footerLeft(overflow, below);
		const footerRight = this.footerRight();
		const gap = content - visibleWidth(footerLeft) - visibleWidth(footerRight);
		const footer =
			gap >= 1 ? frame(`${footerLeft}${" ".repeat(gap)}${footerRight}`) : frame(truncateToWidth(footerLeft, content, "…"));

		return [top, ...viewportLines, ...editorLines, footer, bottom];
	}

	invalidate(): void {
		for (const turn of this.turns) {
			turn.user.invalidate();
			turn.assistant.invalidate();
		}
		this.editor.invalidate();
	}

	private renderEmptyState(width: number, height: number): string[] {
		const center = (text: string) => {
			const pad = Math.max(0, Math.floor((width - visibleWidth(text)) / 2));
			return `${" ".repeat(pad)}${text}`;
		};
		const lines = Array<string>(height).fill("");
		const mid = Math.max(0, Math.floor((height - 2) / 2));
		lines[mid] = center(this.theme.fg("muted", "ask anything about this conversation"));
		if (mid + 1 < height) lines[mid + 1] = center(this.theme.fg("dim", "ephemeral · reuses prompt cache"));
		return lines;
	}

	private renderTurns(width: number): string[] {
		const lines: string[] = [""];
		for (let i = 0; i < this.turns.length; i++) {
			if (i > 0) lines.push("", "");
			const turn = this.turns[i];
			for (const line of turn.user.render(width)) lines.push(line.replace(OSC133, ""));
			for (const line of turn.assistant.render(width)) lines.push(line.replace(OSC133, ""));
		}
		return lines;
	}

	private footerLeft(overflow: boolean, below: number): string {
		if (this.draftNotice && this.running) return this.theme.fg("warning", "still answering · draft kept");
		if (this.running) {
			if (this.running.signal.aborted) return this.theme.fg("dim", "stopping…");
			const sec = Math.floor((Date.now() - this.startedAt) / 1000);
			const spin = this.theme.fg("accent", SPINNER[this.spinFrame % SPINNER.length]);
			const phase = this.receivedText ? "answering" : "thinking";
			const elapsed = sec >= 1 ? ` · ${sec}s` : "";
			return `${spin} ${this.theme.fg("dim", `${phase}${elapsed}`)}`;
		}
		if (below > 0) return this.theme.fg("muted", `↓ ${below} more`) + this.theme.fg("dim", " · PgUp/Dn or wheel");
		return this.theme.fg("dim", overflow ? "enter ask · PgUp/Dn or wheel · esc close" : "enter ask · esc close");
	}

	private footerRight(): string {
		const model = this.theme.fg("dim", this.config.model.id);
		if (!this.running) return model;
		const key = this.running.signal.aborted ? "esc close" : "esc stop";
		return `${this.theme.fg("dim", `${key} · `)}${model}`;
	}

	private scrollBy(delta: number): void {
		if (!this.turns.length) return;
		this.followEnd = false;
		this.scrollTop = Math.max(0, this.scrollTop + delta);
		this.tui.requestRender();
	}

	private startSpinner(): void {
		this.stopSpinner();
		this.spinFrame = 0;
		this.spinTimer = setInterval(() => {
			if (this.closed || !this.running) return this.stopSpinner();
			this.spinFrame = (this.spinFrame + 1) % SPINNER.length;
			this.tui.requestRender();
		}, 120);
	}

	private stopSpinner(): void {
		if (this.spinTimer) clearInterval(this.spinTimer);
		this.spinTimer = undefined;
	}

	private makeErrorMessage(message: string, partial?: AssistantMessage): AssistantMessage {
		if (partial) return { ...partial, stopReason: "error", errorMessage: message };
		return {
			role: "assistant",
			content: [],
			api: this.config.model.api,
			provider: this.config.model.provider,
			model: this.config.model.id,
			usage: {
				input: 0,
				output: 0,
				cacheRead: 0,
				cacheWrite: 0,
				totalTokens: 0,
				cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
			},
			stopReason: "error",
			errorMessage: message,
			timestamp: Date.now(),
		};
	}

	private async ask(question: string): Promise<void> {
		const controller = new AbortController();
		this.running = controller;
		this.startedAt = Date.now();
		this.receivedText = false;
		this.startSpinner();

		const mdTheme = getMarkdownTheme();
		const user = new UserMessageComponent(question, mdTheme, 1);
		const assistant = new AssistantMessageComponent(undefined, this.config.hideThinkingBlock, mdTheme, undefined, 1);
		this.turns.push({ user, assistant });
		this.followEnd = true;
		this.tui.requestRender();

		const userMessage = sideUserMessage(question);
		let lastPartial: AssistantMessage | undefined;
		try {
			const stream = this.config.askFn([...this.config.base, ...this.threadMessages, userMessage], controller.signal);
			for await (const event of stream) {
				if (this.closed || controller.signal.aborted) break;
				if ("partial" in event && event.partial) {
					lastPartial = event.partial;
					if (event.type === "text_delta") this.receivedText = true;
					assistant.updateContent(event.partial, true);
					this.tui.requestRender();
				}
			}
			if (this.closed) return;
			const answer = await stream.result();
			if (this.closed) return;
			this.stopSpinner();
			this.running = undefined;
			this.draftNotice = false;

			assistant.updateContent(answer, false);
			if (!controller.signal.aborted && answer.stopReason !== "aborted" && answer.stopReason !== "error") {
				const kept = keepSideAnswer(answer);
				if (kept) this.threadMessages.push(userMessage, kept);
			}
			this.tui.requestRender();
		} catch (error) {
			if (this.closed) return;
			this.stopSpinner();
			this.running = undefined;
			this.draftNotice = false;
			const msg = error instanceof Error ? error.message : String(error);
			assistant.updateContent(this.makeErrorMessage(msg, lastPartial), false);
			this.tui.requestRender();
		}
	}
}

export default function (pi: ExtensionAPI) {
	let activePanel: BtwPanel | undefined;

	pi.registerCommand("btw", {
		description: "Open a side-question panel about the conversation (not saved, reuses the prompt cache)",
		handler: async (args, ctx) => {
			if (!ctx.hasUI || activePanel) return;
			if (!ctx.model) return ctx.ui.notify("btw: no model selected", "error");

			// Snapshot the main conversation once when opening the panel so every follow-up in this
			// side thread appends cleanly onto the same cached prefix.
			const sessions = ctx.sessionManager;
			const settings = pi.getSettings();
			const raw = convertToLlm(buildSessionContext(sessions.getEntries(), sessions.getLeafId()).messages);
			const base = settledConversation(settings.images?.blockImages ? withImagesBlocked(raw) : raw);
			const model = ctx.model;
			const level = pi.getThinkingLevel();
			const sessionId = sessions.getSessionId();

			const askFn: AskFn = (messages, signal) =>
				ctx.modelRegistry.streamSimple(
					model,
					{ messages },
					{
						reasoning: level === "off" ? undefined : level,
						thinkingBudgets: settings.thinkingBudgets,
						sessionId,
						disableContinuation: true,
						signal,
					},
				);

			await ctx.ui.custom<void>(
				(tui, theme, _kb, done) => {
					const panel = new BtwPanel(
						tui,
						theme,
						{
							base,
							askFn,
							model,
							level,
							hideThinkingBlock: Boolean(settings.hideThinkingBlock),
							initialQuestion: args.trim(),
						},
						() => done(undefined),
					);
					activePanel = panel;
					return panel;
				},
				{ overlay: true, overlayOptions: OVERLAY_OPTIONS },
			);
			activePanel = undefined;
		},
	});

	pi.on("session_shutdown", () => activePanel?.dispose());
}
