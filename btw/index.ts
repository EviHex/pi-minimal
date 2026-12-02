import { buildSessionContext, convertToLlm, getMarkdownTheme, type ExtensionAPI, type ExtensionContext } from "@earendil-works/pi-coding-agent";
import { Markdown } from "@earendil-works/pi-tui";
import { answerText, sideQuestionMessages, withImagesBlocked } from "./side-question.js";

const WIDGET = "btw";

export default function (pi: ExtensionAPI) {
	let running: AbortController | undefined;

	const dismiss = (ctx: ExtensionContext) => {
		running?.abort();
		running = undefined;
		ctx.ui.setWidget(WIDGET, undefined);
	};

	pi.registerCommand("btw", {
		description: "Ask a side question about the conversation (not saved, reuses the prompt cache)",
		handler: async (args, ctx) => {
			const question = args.trim();
			if (!ctx.hasUI) return;
			if (!question) return ctx.ui.notify("Usage: /btw <question>", "warning");
			if (!ctx.model) return ctx.ui.notify("btw: no model selected", "error");

			dismiss(ctx);
			const controller = new AbortController();
			running = controller;
			const header = `**btw** ${question}\n\n`;
			const view = new Markdown(`${header}_thinking…_`, 1, 0, getMarkdownTheme());
			let tui: { requestRender(): void } | undefined;
			ctx.ui.setWidget(WIDGET, (t) => {
				tui = t;
				return view;
			});
			const show = (text: string) => {
				view.setText(header + text);
				tui?.requestRender();
			};

			// Same model, thinking level and session id as the main agent: the provider reads the
			// conversation from its prompt cache. disableContinuation keeps the main thread's state.
			const sessions = ctx.sessionManager;
			const settings = pi.getSettings();
			const messages = convertToLlm(buildSessionContext(sessions.getEntries(), sessions.getLeafId()).messages);
			const conversation = settings.images?.blockImages ? withImagesBlocked(messages) : messages;
			const level = pi.getThinkingLevel();
			const stream = ctx.modelRegistry.streamSimple(
				ctx.model,
				{ messages: sideQuestionMessages(conversation, question) },
				{
					reasoning: level === "off" ? undefined : level,
					thinkingBudgets: settings.thinkingBudgets,
					sessionId: sessions.getSessionId(),
					disableContinuation: true,
					signal: controller.signal,
				},
			);
			let text = "";
			for await (const event of stream) {
				if (event.type !== "text_delta") continue;
				text += event.delta;
				show(text);
			}
			const answer = await stream.result();
			if (controller.signal.aborted) return;
			running = undefined;
			if (answer.stopReason === "error") return show(`${text}\n\n_btw failed: ${answer.errorMessage ?? "unknown error"}_`);
			show(answerText(answer) || "_no answer_");
		},
	});

	// The answer stays until the user sends the next message; messages from extensions keep it.
	pi.on("input", (event, ctx) => {
		if (ctx.hasUI && event.source !== "extension") dismiss(ctx);
	});
	pi.on("session_shutdown", () => running?.abort());
}
