import type { AssistantMessage, Message } from "@earendil-works/pi-ai";

export interface SideTurn {
	question: string;
	answer: string;
}

/** Tells the model this request only answers a side question; the main task goes on without it. */
export function sideQuestionPrompt(question: string): string {
	return [
		"<side_question>",
		question,
		"</side_question>",
		"The user asks this side question with /btw while the main task goes on. The conversation above is context only.",
		"Answer only this question, directly and briefly, from what the conversation already shows.",
		"Do not call tools and do not continue the main task: this side thread is not saved.",
	].join("\n");
}

/**
 * The main conversation prefix for a side thread: everything the main agent sent, minus a turn whose
 * tool calls have no result yet (a provider rejects a tool call without a result).
 */
export function settledConversation(conversation: Message[]): Message[] {
	const answered = new Set(conversation.flatMap((message) => (message.role === "toolResult" ? [message.toolCallId] : [])));
	const last = conversation.findLastIndex((message) => message.role === "assistant");
	const lastAssistant = conversation[last];
	const toolsPending = lastAssistant?.role === "assistant" && lastAssistant.content.some((part) => part.type === "toolCall" && !answered.has(part.id));
	return toolsPending ? conversation.slice(0, last) : conversation;
}

/** Build the user message for one side question. */
export function sideUserMessage(question: string): Message {
	return { role: "user", content: [{ type: "text", text: sideQuestionPrompt(question) }], timestamp: Date.now() };
}

/**
 * Keep an assistant reply for follow-up turns in the same side thread. When the model obeyed and made
 * no tool calls, return the message as-is so thinking/signatures stay intact for prompt caching. If it
 * tried to call a tool anyway, keep plain text only (stripping toolCall and thinking/signatures so
 * providers do not reject orphaned reasoning items without their paired tool calls).
 */
export function keepSideAnswer(answer: AssistantMessage): AssistantMessage | undefined {
	const text = answerText(answer);
	if (!text) return undefined;
	const hasToolCall = answer.content.some((part) => part.type === "toolCall");
	if (!hasToolCall) return answer;
	return { ...answer, content: [{ type: "text", text }] };
}

/** The text parts of an answer. A model that calls a tool anyway still gets its text shown. */
export function answerText(message: { content: { type: string; text?: string }[] }): string {
	return message.content.flatMap((part) => (part.type === "text" && part.text ? [part.text] : [])).join("\n").trim();
}

const IMAGE_BLOCKED = "Image reading is disabled.";
const isBlockedImage = (part: { type: string; text?: string }) => part.type === "text" && part.text === IMAGE_BLOCKED;

/**
 * pi's `images.blockImages` setting, applied the way the agent applies it (`convertToLlmWithBlockImages`
 * in pi's sdk.ts): each image becomes a placeholder text, and runs of placeholders become one. Same text,
 * so the request still matches the cached one.
 */
export function withImagesBlocked(messages: Message[]): Message[] {
	return messages.map((message) => {
		if ((message.role !== "user" && message.role !== "toolResult") || !Array.isArray(message.content)) return message;
		if (!message.content.some((part) => part.type === "image")) return message;
		const content = message.content
			.map((part) => (part.type === "image" ? { type: "text" as const, text: IMAGE_BLOCKED } : part))
			.filter((part, i, parts) => !(i > 0 && isBlockedImage(part) && isBlockedImage(parts[i - 1])));
		return { ...message, content } as Message;
	});
}

/** Close an unclosed fenced code block (e.g. after abort/error) so later turns still render as markdown. */
function closeOpenFence(markdown: string): string {
	let fence: string | undefined;
	for (const line of markdown.split("\n")) {
		const match = /^ {0,3}(`{3,}|~{3,})/.exec(line);
		if (!match) continue;
		const mark = match[1];
		if (!fence) fence = mark;
		else if (mark[0] === fence[0] && mark.length >= fence.length && line.trim() === mark) fence = undefined;
	}
	return fence ? `${markdown}\n${fence}` : markdown;
}

/** Render the side thread turns as markdown for the panel. */
export function formatTranscript(turns: SideTurn[], pending?: SideTurn): string {
	const all = pending ? [...turns, pending] : turns;
	if (!all.length) return "_ask a side question about this conversation_";
	return all.map((turn) => `**> ${turn.question}**\n\n${closeOpenFence(turn.answer)}`).join("\n\n---\n\n");
}

/** Slice rendered lines to a viewport anchored at the bottom (`scrollFromBottom = 0` follows the tail). */
export function sliceViewport(lines: readonly string[], maxRows: number, scrollFromBottom: number): { visible: string[]; scroll: number } {
	const rows = Math.max(1, maxRows);
	const maxScroll = Math.max(0, lines.length - rows);
	const scroll = Math.min(Math.max(0, scrollFromBottom), maxScroll);
	const end = lines.length - scroll;
	const start = Math.max(0, end - rows);
	return { visible: lines.slice(start, end), scroll };
}
