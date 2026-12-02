import type { Message } from "@earendil-works/pi-ai";

/** Tells the model this request only answers one question; the main task goes on without it. */
export function sideQuestionPrompt(question: string): string {
	return [
		"<side_question>",
		question,
		"</side_question>",
		"The user asks this side question with /btw while the main task goes on. The conversation above is context only.",
		"Answer only this question, directly and briefly, from what the conversation already shows.",
		"Do not call tools and do not continue the main task: this answer is not saved and you get no follow-up turn.",
	].join("\n");
}

/**
 * The messages of a side request: the conversation the main agent sent, so the provider reads it from
 * the prompt cache, then the question. A turn whose tool calls have no result yet (the agent is still
 * working) is cut: a provider rejects a tool call without a result.
 */
export function sideQuestionMessages(conversation: Message[], question: string): Message[] {
	const answered = new Set(conversation.flatMap((message) => (message.role === "toolResult" ? [message.toolCallId] : [])));
	const last = conversation.findLastIndex((message) => message.role === "assistant");
	const lastAssistant = conversation[last];
	const toolsPending = lastAssistant?.role === "assistant" && lastAssistant.content.some((part) => part.type === "toolCall" && !answered.has(part.id));
	const settled = toolsPending ? conversation.slice(0, last) : conversation;
	return [...settled, { role: "user", content: [{ type: "text", text: sideQuestionPrompt(question) }], timestamp: Date.now() }];
}

/** The text parts of an answer. A model that calls a tool anyway still gets its text shown. */
export function answerText(message: { content: { type: string; text?: string }[] }): string {
	return message.content.flatMap((part) => (part.type === "text" && part.text ? [part.text] : [])).join("\n").trim();
}

const IMAGE_BLOCKED = "Image reading is disabled.";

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

const isBlockedImage = (part: { type: string; text?: string }) => part.type === "text" && part.text === IMAGE_BLOCKED;
