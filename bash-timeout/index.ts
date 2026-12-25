/**
 * Mandatory default and max timeout on the bash/powershell tools.
 *
 * pi's shell tools have no default timeout, so a command waiting on a tty, an
 * editor, or a hung child blocks the agent forever. Apply a sane default and
 * a hard ceiling; the agent can pass `timeout` explicitly for longer jobs.
 */

import type { TextContent } from "@earendil-works/pi-ai";
import type { ExtensionAPI, ToolResultEvent } from "@earendil-works/pi-coding-agent";
import {
	isBashToolResult,
	isPowerShellToolResult,
	isToolCallEventType,
} from "@earendil-works/pi-coding-agent";
import {
	DEFAULT_SETTINGS,
	loadSettings,
	resolveTimeout,
	timeoutHint,
	type BashTimeoutSettings,
	type TimeoutReason,
} from "./resolve.ts";

function isShellToolResult(event: ToolResultEvent): boolean {
	return isBashToolResult(event) || isPowerShellToolResult(event);
}

export default function (pi: ExtensionAPI) {
	let settings: BashTimeoutSettings = DEFAULT_SETTINGS;
	const reasons = new Map<string, TimeoutReason>();

	pi.on("session_start", () => {
		settings = loadSettings(pi);
		reasons.clear();
	});

	pi.on("tool_call", (event) => {
		if (!isToolCallEventType("bash", event) && !isToolCallEventType("powershell", event)) return;
		const resolved = resolveTimeout(event.input.timeout, settings);
		event.input.timeout = resolved.value;
		reasons.set(event.toolCallId, resolved.reason);
	});

	pi.on("tool_result", (event) => {
		const reason = reasons.get(event.toolCallId);
		reasons.delete(event.toolCallId);
		if (!event.isError || !isShellToolResult(event)) return;
		const timedOut = event.content.some(
			(part) => part.type === "text" && part.text.includes("timed out"),
		);
		if (!timedOut) return;
		const hint: TextContent = { type: "text", text: timeoutHint(reason, settings) };
		return { content: [...event.content, hint] };
	});
}
