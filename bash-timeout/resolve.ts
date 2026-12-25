/** Seconds applied when the model omits `timeout`. */
export const DEFAULT_TIMEOUT = 60;
/** Seconds; hard ceiling even when the model asks for more. */
export const MAX_TIMEOUT = 1800;

export interface BashTimeoutSettings {
	/** Seconds applied when the model omits `timeout` or passes an invalid value. */
	defaultTimeout: number;
	/** Hard ceiling in seconds even when the model asks for more. */
	maxTimeout: number;
}

export const DEFAULT_SETTINGS: BashTimeoutSettings = {
	defaultTimeout: DEFAULT_TIMEOUT,
	maxTimeout: MAX_TIMEOUT,
};

export type TimeoutReason = "defaulted" | "clamped" | "explicit";

export interface ResolvedTimeout {
	value: number;
	reason: TimeoutReason;
}

function positiveFinite(value: unknown, fallback: number): number {
	return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : fallback;
}

export function loadSettings(pi: { getSettings(): unknown }): BashTimeoutSettings {
	const file = pi.getSettings() as {
		"pi-minimal"?: { "bash-timeout"?: Partial<BashTimeoutSettings> };
	};
	const raw = file?.["pi-minimal"]?.["bash-timeout"];
	const maxTimeout = positiveFinite(raw?.maxTimeout, MAX_TIMEOUT);
	const defaultTimeout = Math.min(positiveFinite(raw?.defaultTimeout, DEFAULT_TIMEOUT), maxTimeout);
	return { defaultTimeout, maxTimeout };
}

export function resolveTimeout(
	timeout: unknown,
	settings: BashTimeoutSettings = DEFAULT_SETTINGS,
): ResolvedTimeout {
	if (typeof timeout !== "number" || !Number.isFinite(timeout) || timeout <= 0) {
		return {
			value: Math.min(settings.defaultTimeout, settings.maxTimeout),
			reason: "defaulted",
		};
	}
	if (timeout > settings.maxTimeout) {
		return { value: settings.maxTimeout, reason: "clamped" };
	}
	return { value: timeout, reason: "explicit" };
}

export function timeoutHint(reason: TimeoutReason | undefined, settings: BashTimeoutSettings): string {
	if (reason === "defaulted") {
		return (
			`Hint: this command had no explicit timeout, so it defaulted to ${settings.defaultTimeout}s. ` +
			"For long jobs pass `timeout` (seconds) explicitly."
		);
	}
	if (reason === "clamped") {
		return (
			`Hint: this command's timeout was capped at ${settings.maxTimeout}s. ` +
			"For longer jobs, run it in the background and poll its output."
		);
	}
	return (
		"Hint: this command timed out. " +
		"Pass a larger `timeout` (seconds) or run long jobs in the background."
	);
}
