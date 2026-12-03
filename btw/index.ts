import type { Message } from "@earendil-works/pi-ai";
import {
	buildSessionContext,
	convertToLlm,
	DynamicBorder,
	getMarkdownTheme,
	type ExtensionAPI,
	type ExtensionContext,
	type Theme,
} from "@earendil-works/pi-coding-agent";
import { type Component, type Focusable, Input, Key, Markdown, matchesKey, truncateToWidth, type TUI } from "@earendil-works/pi-tui";
import {
	answerText,
	formatTranscript,
	keepSideAnswer,
	settledConversation,
	sideUserMessage,
	sliceViewport,
	type SideTurn,
	withImagesBlocked,
} from "./side-question.js";

const OVERLAY_OPTIONS = { width: "85%" as const, maxHeight: "80%" as const, anchor: "center" as const };

class BtwPanel implements Component, Focusable {
	private tui: TUI;
	private theme: Theme;
	private border: DynamicBorder;
	private body: Markdown;
	private input: Input;
	private askFn: (messages: Message[], signal: AbortSignal) => ReturnType<ExtensionContext["modelRegistry"]["streamSimple"]>;
	private base: Message[];
	private done: () => void;

	private threadMessages: Message[] = [];
	private turns: SideTurn[] = [];
	private pending: SideTurn | undefined;
	private running: AbortController | undefined;
	private scrollFromBottom = 0;
	private bodyRows = 10;
	private closed = false;

	constructor(
		tui: TUI,
		theme: Theme,
		base: Message[],
		askFn: (messages: Message[], signal: AbortSignal) => ReturnType<ExtensionContext["modelRegistry"]["streamSimple"]>,
		done: () => void,
		initialQuestion: string,
	) {
		this.tui = tui;
		this.theme = theme;
		this.base = base;
		this.askFn = askFn;
		this.done = done;
		this.border = new DynamicBorder((s) => theme.fg("borderAccent", s));
		this.body = new Markdown(formatTranscript([]), 1, 0, getMarkdownTheme());
		this.input = new Input({
			prompt: theme.fg("accent", "> "),
			placeholder: "ask a side question…",
			placeholderStyle: (s) => theme.fg("dim", s),
		});
		this.input.onSubmit = (value) => {
			const question = value.trim();
			if (!question || this.running) return;
			this.input.setValue("");
			void this.ask(question);
		};
		if (initialQuestion) void this.ask(initialQuestion);
	}

	get focused(): boolean {
		return this.input.focused;
	}

	set focused(value: boolean) {
		this.input.focused = value;
	}

	dispose(): void {
		this.closed = true;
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
		if (matchesKey(data, Key.up)) return this.scrollBy(1);
		if (matchesKey(data, Key.down)) return this.scrollBy(-1);
		if (matchesKey(data, Key.pageUp)) return this.scrollBy(Math.max(1, Math.floor(this.bodyRows / 2)));
		if (matchesKey(data, Key.pageDown)) return this.scrollBy(-Math.max(1, Math.floor(this.bodyRows / 2)));
		this.input.handleInput(data);
		this.tui.requestRender();
	}

	render(width: number): string[] {
		const inner = Math.max(1, width);
		const pad = (line: string) => this.theme.bg("customMessageBg", truncateToWidth(line, inner, "…", true));
		const hint = this.running
			? this.running.signal.aborted
				? "stopping… · ctrl+c close"
				: "streaming · ctrl+c stop"
			: "enter ask · ↑↓ scroll · ctrl+c close";
		const header = pad(` ${this.theme.fg("accent", this.theme.bold("btw"))} ${this.theme.fg("dim", `· ${hint}`)}`);

		const maxPanelRows = Math.floor(this.tui.terminal.rows * 0.8);
		this.bodyRows = Math.max(1, maxPanelRows - 5);
		const renderedBody = this.body.render(inner);
		const { visible, scroll } = sliceViewport(renderedBody, this.bodyRows, this.scrollFromBottom);
		this.scrollFromBottom = scroll;

		const rule = this.border.render(inner);
		return [
			...rule,
			header,
			...visible.map(pad),
			...rule,
			...this.input.render(inner).map(pad),
			...rule,
		];
	}

	invalidate(): void {
		this.border.invalidate();
		this.body.invalidate();
		this.input.invalidate();
	}

	private scrollBy(delta: number): void {
		this.scrollFromBottom = Math.max(0, this.scrollFromBottom + delta);
		this.tui.requestRender();
	}

	private refresh(): void {
		this.body.setText(formatTranscript(this.turns, this.pending));
		this.tui.requestRender();
	}

	private async ask(question: string): Promise<void> {
		const controller = new AbortController();
		this.running = controller;
		const userMessage = sideUserMessage(question);
		this.pending = { question, answer: "_thinking…_" };
		this.scrollFromBottom = 0;
		this.refresh();

		let text = "";
		try {
			const stream = this.askFn([...this.base, ...this.threadMessages, userMessage], controller.signal);
			for await (const event of stream) {
				if (this.closed || controller.signal.aborted) break;
				if (event.type !== "text_delta") continue;
				text += event.delta;
				this.pending = { question, answer: text };
				this.refresh();
			}
			if (this.closed) return;
			const answer = await stream.result();
			if (this.closed) return;
			this.running = undefined;
			this.pending = undefined;

			if (controller.signal.aborted || answer.stopReason === "aborted") {
				this.turns.push({ question, answer: text ? `${text}\n\n_stopped_` : "_stopped_" });
			} else if (answer.stopReason === "error") {
				const err = `_btw failed: ${answer.errorMessage ?? "unknown error"}_`;
				this.turns.push({ question, answer: text ? `${text}\n\n${err}` : err });
			} else {
				this.turns.push({ question, answer: answerText(answer) || "_no answer_" });
				const kept = keepSideAnswer(answer);
				if (kept) this.threadMessages.push(userMessage, kept);
			}
			this.refresh();
		} catch (error) {
			if (this.closed) return;
			this.running = undefined;
			this.pending = undefined;
			const msg = error instanceof Error ? error.message : String(error);
			const err = `_btw failed: ${msg}_`;
			this.turns.push({ question, answer: text ? `${text}\n\n${err}` : err });
			this.refresh();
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

			const askFn = (messages: Message[], signal: AbortSignal) =>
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
					const panel = new BtwPanel(tui, theme, base, askFn, () => done(undefined), args.trim());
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
