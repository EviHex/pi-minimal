import type { Message } from "@earendil-works/pi-ai";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { answerText, sideQuestionMessages, withImagesBlocked } from "./side-question.ts";

const user = (text: string) => ({ role: "user", content: [{ type: "text", text }], timestamp: 0 }) as Message;
const assistant = (...callIds: string[]) =>
	({
		role: "assistant",
		content: [{ type: "text", text: "on it" }, ...callIds.map((id) => ({ type: "toolCall", id, name: "read", arguments: {} }))],
		timestamp: 0,
	}) as unknown as Message;
const result = (toolCallId: string) => ({ role: "toolResult", toolCallId, toolName: "read", content: [], isError: false, timestamp: 0 }) as Message;
const lastText = (messages: Message[]) => JSON.stringify(messages.at(-1)?.content);

describe("sideQuestionMessages", () => {
	it("keeps the whole conversation and appends the question", () => {
		const conversation = [user("fix the bug"), assistant("a"), result("a"), assistant()];
		const messages = sideQuestionMessages(conversation, "why?");
		assert.deepEqual(messages.slice(0, -1), conversation);
		assert.match(lastText(messages), /<side_question>\\nwhy\?\\n<\/side_question>/);
		assert.match(lastText(messages), /Do not call tools/);
	});

	it("cuts the last turn while one of its tool calls has no result", () => {
		const conversation = [user("fix the bug"), assistant("a", "b"), result("a")];
		assert.deepEqual(sideQuestionMessages(conversation, "why?").slice(0, -1), [user("fix the bug")]);
	});

	it("works on an empty conversation", () => {
		assert.equal(sideQuestionMessages([], "hi?").length, 1);
	});
});

describe("answerText", () => {
	it("joins the text parts and skips thinking and tool calls", () => {
		const content = [{ type: "thinking" }, { type: "text", text: "yes" }, { type: "toolCall" }, { type: "text", text: "because" }];
		assert.equal(answerText({ content }), "yes\nbecause");
	});
});

describe("withImagesBlocked", () => {
	it("replaces images with one placeholder per run, like pi", () => {
		const image = { type: "image", data: "x", mimeType: "image/png" };
		const message = { role: "user", content: [image, image, { type: "text", text: "see" }, image], timestamp: 0 } as Message;
		const [blocked] = withImagesBlocked([message]);
		assert.deepEqual(
			(blocked.content as { text?: string }[]).map((part) => part.text),
			["Image reading is disabled.", "see", "Image reading is disabled."],
		);
	});

	it("keeps messages without images as they are", () => {
		const message = user("hi");
		assert.equal(withImagesBlocked([message])[0], message);
	});
});
