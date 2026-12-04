import type { AssistantMessage, Message } from "@earendil-works/pi-ai";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	answerText,
	keepSideAnswer,
	settledConversation,
	sideUserMessage,
	sliceViewport,
	withImagesBlocked,
} from "./side-question.ts";

const user = (text: string) => ({ role: "user", content: [{ type: "text", text }], timestamp: 0 }) as Message;
const assistant = (...callIds: string[]) =>
	({
		role: "assistant",
		content: [{ type: "text", text: "on it" }, ...callIds.map((id) => ({ type: "toolCall", id, name: "read", arguments: {} }))],
		timestamp: 0,
	}) as unknown as AssistantMessage;
const result = (toolCallId: string) => ({ role: "toolResult", toolCallId, toolName: "read", content: [], isError: false, timestamp: 0 }) as Message;

describe("settledConversation", () => {
	it("keeps the whole conversation when all tool calls have results", () => {
		const conversation = [user("fix the bug"), assistant("a"), result("a"), assistant()];
		assert.deepEqual(settledConversation(conversation), conversation);
	});

	it("cuts the last turn while one of its tool calls has no result", () => {
		const conversation = [user("fix the bug"), assistant("a", "b"), result("a")];
		assert.deepEqual(settledConversation(conversation), [user("fix the bug")]);
	});

	it("works on an empty conversation", () => {
		assert.deepEqual(settledConversation([]), []);
	});
});

describe("sideUserMessage", () => {
	it("wraps the question with side-question instructions", () => {
		const message = sideUserMessage("why?");
		const text = JSON.stringify(message.content);
		assert.equal(message.role, "user");
		assert.match(text, /<side_question>\\nwhy\?\\n<\/side_question>/);
		assert.match(text, /Do not call tools/);
	});
});

describe("keepSideAnswer", () => {
	it("returns the reply untouched when there are no tool calls (preserves thinking for cache)", () => {
		const raw = {
			role: "assistant",
			content: [{ type: "thinking", thinking: "hmm", thinkingSignature: "sig" }, { type: "text", text: "answer" }],
			timestamp: 0,
		} as unknown as AssistantMessage;
		assert.equal(keepSideAnswer(raw), raw);
	});

	it("keeps plain text only when a stray tool call is present", () => {
		const raw = {
			role: "assistant",
			content: [{ type: "thinking", thinking: "hmm" }, { type: "text", text: "answer" }, { type: "toolCall", id: "x", name: "read", arguments: {} }],
			timestamp: 0,
		} as unknown as AssistantMessage;
		const kept = keepSideAnswer(raw);
		assert.ok(kept);
		assert.deepEqual(kept.content, [{ type: "text", text: "answer" }]);
	});

	it("returns undefined when only tool calls remain", () => {
		const raw = {
			role: "assistant",
			content: [{ type: "toolCall", id: "x", name: "read", arguments: {} }],
			timestamp: 0,
		} as unknown as AssistantMessage;
		assert.equal(keepSideAnswer(raw), undefined);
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

describe("sliceViewport", () => {
	it("follows the tail when followEnd is true", () => {
		const lines = ["1", "2", "3", "4", "5"];
		const view = sliceViewport(lines, 3, 0, true);
		assert.deepEqual(view.visible, ["3", "4", "5"]);
		assert.equal(view.scrollTop, 2);
		assert.equal(view.followEnd, true);
		assert.equal(view.overflow, true);
		assert.equal(view.below, 0);
	});

	it("keeps the reader anchored when scrolled up even as new lines arrive", () => {
		const view1 = sliceViewport(["1", "2", "3", "4", "5"], 3, 1, false);
		assert.deepEqual(view1.visible, ["2", "3", "4"]);
		assert.equal(view1.followEnd, false);
		assert.equal(view1.below, 1);

		const view2 = sliceViewport(["1", "2", "3", "4", "5", "6", "7"], 3, view1.scrollTop, view1.followEnd);
		assert.deepEqual(view2.visible, ["2", "3", "4"]);
		assert.equal(view2.below, 3);
	});

	it("re-enables followEnd once the reader reaches the bottom", () => {
		const view = sliceViewport(["1", "2", "3", "4", "5"], 3, 10, false);
		assert.deepEqual(view.visible, ["3", "4", "5"]);
		assert.equal(view.scrollTop, 2);
		assert.equal(view.followEnd, true);
	});

	it("reports no overflow when all lines fit", () => {
		const view = sliceViewport(["1", "2"], 5, 3, false);
		assert.deepEqual(view.visible, ["1", "2"]);
		assert.equal(view.overflow, false);
		assert.equal(view.followEnd, true);
		assert.equal(view.below, 0);
	});
});
