import type { AssistantMessage, Message } from "@earendil-works/pi-ai";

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
 * reader scrolls up, `scrollTop` stays anchored so streaming output does not shift the paragraph they
 * are reading. Reaching the bottom again re-enables `followEnd`.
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
