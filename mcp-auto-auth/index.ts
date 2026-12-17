/**
 * Automatic sequential OAuth sign-in for pi's built-in MCP servers.
 *
 * Pi's built-in MCP integration marks expired OAuth servers as `needs-auth` and
 * waits for manual `/mcp` sign-in. On interactive session start (and via
 * `/mcp-auth-all`), this extension checks `pi mcp list --json` in the background
 * and runs `pi mcp login` for each pending OAuth server in sequence.
 */

import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { runAutoAuth } from "./auth.ts";

export default function (pi: ExtensionAPI) {
	let controller: AbortController | undefined;

	const trigger = (ctx: ExtensionContext, quietIfNone: boolean) => {
		if (!ctx.hasUI) return;
		if (controller) {
			if (!quietIfNone) ctx.ui.notify("mcp-auto-auth: already running", "info");
			return;
		}
		const ac = new AbortController();
		controller = ac;
		void runAutoAuth(ctx.cwd, ctx.ui, ac.signal, { quietIfNone }).finally(() => {
			if (controller === ac) controller = undefined;
		});
	};

	pi.on("session_start", (_event, ctx) => {
		trigger(ctx, true);
	});

	pi.on("session_shutdown", () => {
		controller?.abort();
		controller = undefined;
	});

	pi.registerCommand("mcp-auth-all", {
		description: "Sign in sequentially to all MCP servers currently needing OAuth",
		handler: async (_args, ctx) => {
			trigger(ctx, false);
		},
	});
}
