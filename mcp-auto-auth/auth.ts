import { spawn } from "node:child_process";

export const STATUS_KEY = "mcp-auto-auth";
export const LOGIN_TIMEOUT_SECONDS = 120;

export interface PendingMcpServer {
	name: string;
	scope: "global" | "project";
}

interface McpListReport {
	servers?: Array<{
		name?: unknown;
		scope?: unknown;
		enabled?: unknown;
		state?: unknown;
		authProvider?: unknown;
	}>;
}

export function parseNeedsAuth(json: string): PendingMcpServer[] {
	let parsed: McpListReport;
	try {
		parsed = JSON.parse(json) as McpListReport;
	} catch {
		return [];
	}
	if (!Array.isArray(parsed.servers)) return [];

	const pending: PendingMcpServer[] = [];
	for (const s of parsed.servers) {
		if (
			typeof s.name === "string" &&
			s.enabled !== false &&
			s.state === "needs-auth" &&
			!s.authProvider
		) {
			pending.push({
				name: s.name,
				scope: s.scope === "project" ? "project" : "global",
			});
		}
	}
	return pending;
}

export function buildLoginArgs(server: PendingMcpServer): string[] {
	const args = ["mcp", "login", server.name, "--timeout", String(LOGIN_TIMEOUT_SECONDS)];
	if (server.scope === "project") args.push("--local");
	return args;
}

export interface RunResult {
	code: number | null;
	stdout: string;
	stderr: string;
}

export type RunPi = (args: string[], cwd: string, signal: AbortSignal) => Promise<RunResult>;

export const spawnPi: RunPi = (args, cwd, signal) =>
	new Promise((resolve) => {
		const child = spawn("pi", args, {
			cwd,
			stdio: ["ignore", "pipe", "pipe"],
			signal,
		});
		let stdout = "";
		let stderr = "";
		child.stdout.on("data", (chunk: Buffer) => {
			stdout += chunk.toString("utf8");
		});
		child.stderr.on("data", (chunk: Buffer) => {
			stderr += chunk.toString("utf8");
		});
		child.on("error", (err) => {
			resolve({ code: null, stdout, stderr: stderr || err.message });
		});
		child.on("close", (code) => {
			resolve({ code, stdout, stderr });
		});
	});

export interface AutoAuthUI {
	setStatus(key: string, text: string | undefined): void;
	notify(message: string, type?: "info" | "warning" | "error"): void;
}

export async function runAutoAuth(
	cwd: string,
	ui: AutoAuthUI,
	signal: AbortSignal,
	opts: { quietIfNone: boolean; runPi?: RunPi },
): Promise<void> {
	const runPi = opts.runPi ?? spawnPi;

	const list = await runPi(["mcp", "list", "--json"], cwd, signal);
	if (signal.aborted) return;

	const pending = parseNeedsAuth(list.stdout);
	if (pending.length === 0) {
		if (!opts.quietIfNone) ui.notify("mcp-auto-auth: all mcp servers are already authenticated", "info");
		return;
	}

	const names = pending.map((s) => s.name).join(", ");
	ui.notify(`mcp-auto-auth: signing in to ${pending.length} mcp server(s): ${names}`, "info");

	const ok: string[] = [];
	const failed: string[] = [];

	try {
		for (let i = 0; i < pending.length; i++) {
			if (signal.aborted) return;
			const server = pending[i];
			ui.setStatus(STATUS_KEY, `mcp auth ${i + 1}/${pending.length}: ${server.name}`);

			const res = await runPi(buildLoginArgs(server), cwd, signal);
			if (signal.aborted) return;

			if (res.code === 0) ok.push(server.name);
			else failed.push(server.name);
		}
	} finally {
		ui.setStatus(STATUS_KEY, undefined);
	}

	const parts: string[] = [];
	if (ok.length > 0) parts.push(`signed in: ${ok.join(", ")} (active on next turn)`);
	if (failed.length > 0) parts.push(`failed/skipped: ${failed.join(", ")}`);
	ui.notify(`mcp-auto-auth: ${parts.join("; ")}`, failed.length > 0 ? "warning" : "info");
}
