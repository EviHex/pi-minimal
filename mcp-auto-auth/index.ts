// Background sequential OAuth sign-in for pi's built-in MCP servers.

import { tmpdir } from "node:os";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { piInvocation, runAutoAuth, type RunPi, type TriggerMode } from "./auth.ts";

export default function (pi: ExtensionAPI) {
	let controller: AbortController | undefined;

	const runPi: RunPi = (args, options) => {
		const inv = piInvocation(args);
		return pi.exec(inv.command, inv.args, options);
	};

	const trigger = (ctx: ExtensionContext, mode: TriggerMode) => {
		if (ctx.mode !== "tui") return;
		if (controller) {
			if (mode === "manual") ctx.ui.notify("mcp-auto-auth: already running", "info");
			return;
		}
		const ac = new AbortController();
		controller = ac;
		// When the session does not trust the project, run outside ctx.cwd so the CLI skips project `.pi/mcp.json`.
		const cwd = ctx.isProjectTrusted() ? ctx.cwd : tmpdir();
		void runAutoAuth(cwd, ctx.ui, ac.signal, { mode, runPi })
			.catch((err) => {
				if (mode === "manual" && !ac.signal.aborted) {
					const msg = err instanceof Error ? err.message : String(err);
					ctx.ui.notify(`mcp-auto-auth: ${msg}`, "error");
				}
			})
			.finally(() => {
				if (controller === ac) controller = undefined;
			});
	};

	pi.on("session_start", (event, ctx) => {
		if (event.reason === "startup") trigger(ctx, "startup");
	});

	pi.on("session_shutdown", () => {
		controller?.abort();
		controller = undefined;
	});

	pi.registerCommand("mcp-auth-all", {
		description: "Sign in sequentially to all MCP servers currently needing OAuth",
		handler: async (_args, ctx) => {
			trigger(ctx, "manual");
		},
	});
}
