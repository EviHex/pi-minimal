import { existsSync } from "node:fs";
import { basename } from "node:path";

const STATUS_KEY = "mcp-auto-auth";
const LIST_TIMEOUT_MS = 30_000;
const LOGIN_TIMEOUT_SECONDS = 120;
const LOGIN_EXEC_TIMEOUT_MS = (LOGIN_TIMEOUT_SECONDS + 15) * 1000;

export type TriggerMode = "startup" | "manual";

export interface PendingMcpServer {
	name: string;
	scope: "global" | "project";
}

export interface RunResult {
	code: number;
	stdout: string;
	stderr: string;
}

export type RunPi = (
	args: string[],
	options: { cwd: string; signal: AbortSignal; timeout: number },
) => Promise<RunResult>;

export interface AutoAuthUI {
	setStatus(key: string, text: string | undefined): void;
	notify(message: string, type?: "info" | "warning" | "error"): void;
}

/**
 * How to invoke the same pi binary that started this process.
 * Bun-compiled binaries report a virtual script path as argv[1].
 */
export function piInvocation(
	args: string[],
	script = process.argv[1],
	exec = process.execPath,
): { command: string; args: string[] } {
	const bunVirtual =
		script?.startsWith("/$bunfs/root/") || /^[A-Za-z]:[\\/]~BUN[\\/]root[\\/]/.test(script ?? "");
	if (script && !bunVirtual && existsSync(script)) return { command: exec, args: [script, ...args] };
	if (!/^(node|bun)(\.exe)?$/.test(basename(exec).toLowerCase())) return { command: exec, args };
	return { command: "pi", args };
}

/**
 * Parse `pi mcp list --json` output into OAuth servers that need sign-in.
 * Returns `null` when the output is not a valid report (e.g. CLI failure).
 */
export function parseNeedsAuth(json: string): PendingMcpServer[] | null {
	let parsed: unknown;
	try {
		parsed = JSON.parse(json);
	} catch {
		return null;
	}
	if (!parsed || typeof parsed !== "object" || !Array.isArray((parsed as { servers?: unknown }).servers)) {
		return null;
	}

	return (parsed as { servers: unknown[] }).servers
		.filter(
			(s): s is { name: string; scope?: unknown; state: string; authProvider?: unknown } =>
				Boolean(s) &&
				typeof s === "object" &&
				typeof (s as { name?: unknown }).name === "string" &&
				(s as { name: string }).name.length > 0 &&
				(s as { state?: unknown }).state === "needs-auth" &&
				!(s as { authProvider?: unknown }).authProvider,
		)
		.map((s) => ({
			name: s.name,
			scope: s.scope === "project" ? "project" : "global",
		}));
}

export function buildLoginArgs(server: PendingMcpServer): string[] {
	const args = ["mcp", "login", server.name, "--timeout", String(LOGIN_TIMEOUT_SECONDS)];
	if (server.scope === "project") args.push("--local");
	return args;
}

function firstLine(text: string): string {
	return text.trim().split(/\r?\n/, 1)[0]?.trim() ?? "";
}

export async function runAutoAuth(
	cwd: string,
	ui: AutoAuthUI,
	signal: AbortSignal,
	opts: { mode: TriggerMode; runPi: RunPi },
): Promise<void> {
	const manual = opts.mode === "manual";

	try {
		if (manual) ui.setStatus(STATUS_KEY, "mcp auth: checking...");

		// `pi mcp list --json` exits 1 whenever any server needs auth, so validate JSON instead of exit code.
		const list = await opts.runPi(["mcp", "list", "--json"], {
			cwd,
			signal,
			timeout: LIST_TIMEOUT_MS,
		});
		if (signal.aborted) return;

		const pending = parseNeedsAuth(list.stdout);
		if (pending === null) {
			if (manual) {
				const detail = firstLine(list.stderr) || `exit ${list.code}`;
				ui.notify(`mcp-auto-auth: failed to list mcp servers (${detail})`, "error");
			}
			return;
		}

		if (pending.length === 0) {
			if (manual) ui.notify("mcp-auto-auth: no mcp server needs oauth sign-in", "info");
			return;
		}

		const names = pending.map((s) => s.name).join(", ");
		ui.notify(`mcp-auto-auth: signing in to ${pending.length} mcp server(s): ${names}`, "info");

		const signedIn: string[] = [];
		const failed: string[] = [];

		for (let i = 0; i < pending.length; i++) {
			const server = pending[i];
			ui.setStatus(STATUS_KEY, `mcp auth ${i + 1}/${pending.length}: ${server.name}`);

			const res = await opts.runPi(buildLoginArgs(server), {
				cwd,
				signal,
				timeout: LOGIN_EXEC_TIMEOUT_MS,
			});
			if (signal.aborted) return;

			if (res.code === 0) {
				signedIn.push(server.name);
			} else {
				const reason = firstLine(res.stderr);
				failed.push(reason ? `${server.name} (${reason})` : server.name);
			}
		}

		const parts: string[] = [];
		if (signedIn.length > 0) parts.push(`signed in: ${signedIn.join(", ")} (active on next turn)`);
		if (failed.length > 0) parts.push(`failed: ${failed.join(", ")}`);
		ui.notify(`mcp-auto-auth: ${parts.join("; ")}`, failed.length > 0 ? "warning" : "info");
	} finally {
		ui.setStatus(STATUS_KEY, undefined);
	}
}
