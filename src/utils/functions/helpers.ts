import { clsx, twMerge, type ClassValue } from "cnfast";

/**
 * Combines multiple class names using clsx and tailwind-merge.
 *
 * This utility function merges CSS class names and resolves Tailwind CSS conflicts.
 * It first processes inputs through clsx to handle conditional classes, arrays, and objects,
 * then passes the result through tailwind-merge to properly combine Tailwind utility classes
 * and remove conflicts.
 *
 * @param inputs - Class values to be combined, can include strings, objects (where keys are class names
 *                 and values are booleans), arrays of class names, or falsy values
 * @returns {string} A single string of combined and normalized class names with conflicts resolved
 * @example
 * // Simple combination
 * cn('text-red-500', 'bg-blue-200') // 'text-red-500 bg-blue-200'
 *
 * // With conditional classes
 * cn('btn', { 'btn-primary': isPrimary, 'btn-secondary': !isPrimary })
 *
 * // Resolving conflicts
 * cn('px-2 py-1', 'p-4') // 'p-4' (p-4 overrides px-2 and py-1)
 */
export function cn(...inputs: Array<ClassValue>): string {
	return twMerge(clsx(inputs));
}

/** Readable text from a rejected `invoke` (`IpcError` object, `Error`, or string), or `fallback` when there is none. */
export function ipcMessage(cause: unknown, fallback: string): string {
	if (typeof cause === "string" && cause) return cause;
	if (cause && typeof cause === "object" && "message" in cause && typeof cause.message === "string" && cause.message) return cause.message;
	return fallback;
}

/** The `IpcError` code from a rejected `invoke`, or `null` when there is none. */
export function ipcCode(cause: unknown): string | null {
	return cause && typeof cause === "object" && "code" in cause && typeof cause.code === "string" ? cause.code : null;
}

/** Readable text for a drop that could not be used: `wrongKind` for a file of another kind (`drop_kind`), else the error's own. */
export function dropMessage(cause: unknown, wrongKind: string, fallback: string): string {
	return ipcCode(cause) === "drop_kind" ? wrongKind : ipcMessage(cause, fallback);
}

export function isTauriRuntime(): boolean {
	return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/**
 * True when a key event comes from a text field (input, textarea, or contenteditable).
 * Window-level shortcuts must leave those keys alone.
 */
export function isTypingTarget(target: EventTarget | null): boolean {
	return !(target instanceof HTMLElement) ? false : target.isContentEditable || target.tagName === "INPUT" || target.tagName === "TEXTAREA";
}

/** Speeds and limits count a megabyte as 1024 × 1024 bytes, and write it `MB`. */
export const BYTES_PER_MB = 1024 * 1024;

/**
 * A speed as text, with the same units as the tray menu (`format_rate` in `desktop/mod.rs`).
 *
 * @example
 * ```ts
 * formatSpeed(2_516_582); // "2.4 MB/s"
 * formatSpeed(348_160); // "340 KB/s"
 * ```
 */
export function formatSpeed(bps: number): string {
	if (!Number.isFinite(bps) || bps < 1) return "0 B/s";
	if (bps < 1024) return `${Math.floor(bps)} B/s`;
	const kb = Math.round(bps / 1024);
	return kb < 1024 ? `${kb} KB/s` : `${(bps / BYTES_PER_MB).toFixed(1)} MB/s`;
}

/** Byte count as `1.4 GB`, or a dash when it is unknown. 1 KB is 1024 bytes, as in `formatSpeed`. */
export function formatSizeBytes(bytes: number | null | undefined): string {
	if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes < 0) return "—";
	const units = ["B", "KB", "MB", "GB", "TB"] as const;
	let value = bytes;
	let unit = 0;
	while (value >= 1024 && unit < units.length - 1) {
		value /= 1024;
		unit += 1;
	}
	const digits = unit === 0 ? 0 : value >= 10 ? 0 : 1;
	return `${value.toFixed(digits)} ${units[unit]}`;
}

/**
 * Two letters for a source's square tile.
 *
 * @example
 * ```ts
 * sourceMonogram("Nyaa (RSS)"); // "Ny"
 * ```
 */
export function sourceMonogram(name: string): string {
	const chars = name.replace(/[^\p{L}\p{N}]/gu, "");
	if (chars.length >= 2) return chars.slice(0, 2);
	return chars.length === 1 ? `${chars}${chars}` : "??";
}

/** Rounded time left: `4 min`, `2 h 10 min`, `3 d`. Exact seconds would change the sentence on every tick. */
export function roughEta(secs: number): string {
	const minutes = Math.max(1, Math.round(secs / 60));
	if (minutes < 60) return `${minutes} min`;
	if (minutes >= 48 * 60) return `${Math.round(minutes / (24 * 60))} d`;
	const hours = Math.floor(minutes / 60);
	const rest = Math.floor((minutes % 60) / 5) * 5;
	return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/**
 * Router path for a nav id: `home` is `/`, everything else is the PascalCase app route with its query kept.
 *
 * @example
 * ```ts
 * pathForId("settings?g=general"); // "/Settings?g=general"
 * ```
 */
export function pathForId(id: string): string {
	if (id === "home") return "/";
	const [path = "", query] = id.split("?");
	const route = `/${path.slice(0, 1).toUpperCase()}${path.slice(1)}`;
	return query ? `${route}?${query}` : route;
}

/**
 * Link target for a nav child, normalised so the row, the active match and the palette agree.
 * Routes with or without the leading slash work; a trailing `key=value` path segment becomes a query param
 * (the router only has plain routes, so `Library/f=all` links to `/Library?f=all`).
 *
 * @example
 * ```ts
 * childHref({ id: "library-all", to: "Library/f=all" }); // "/Library?f=all"
 * childHref({ id: "library-sets", to: "Library/Collections" }); // "/Library/Collections"
 * childHref({ id: "settings?g=general" }); // "/Settings?g=general"
 * ```
 */
export function childHref(child: { id: string; to?: string }): string {
	const raw = child.to === undefined || child.to === "" ? child.id : child.to;
	const [pathPart = "", ...rest] = raw.split("?");
	const params = new URLSearchParams(rest.join("?"));
	const segments = pathPart.split("/").filter((segment) => segment !== "");
	const pairs: Array<string> = [];
	while (segments.length > 1 && (segments[segments.length - 1] ?? "").includes("=")) pairs.unshift(segments.pop() ?? "");
	for (const [key, value] of new URLSearchParams(pairs.join("&"))) params.set(key, value);
	const path = pathPart.startsWith("/") ? `/${segments.join("/")}` : pathForId(segments.join("/"));
	const query = params.toString();
	return query === "" ? path : `${path}?${query}`;
}

/** Nav id for a pathname: the first segment in lower case, or `home`. The opposite of {@link pathForId}. */
export function idFromPath(pathname: string): string {
	const part = pathname.replace(/^\//, "").split("/")[0];
	if (!part || part.length === 0) return "home";
	return part.toLowerCase();
}

/** A path to read in more than one line: it breaks after a separator, not in the middle of a name. Not for a value or a `title`. */
export function breakablePath(path: string): string {
	return path.replace(/[\\/]+/g, "$&\u200b");
}

/**
 * A React key for each item of a list whose items have no ID: what the item says, and which one it is among those that say the same. An item
 * keeps its key when others come, go or move.
 *
 * @example
 * ```ts
 * withKeys(["a", "b", "a"], (name) => name); // keys "a#0", "b#0", "a#1"
 * ```
 */
export function withKeys<T>(items: ReadonlyArray<T>, contentOf: (item: T) => string): Array<{ item: T; key: string }> {
	const seen = new Map<string, number>();
	return items.map((item) => {
		const content = contentOf(item);
		const before = seen.get(content) ?? 0;
		seen.set(content, before + 1);
		return { item, key: `${content}#${before}` };
	});
}

/** Window event that opens the shell command palette. Single source of truth for its name. */
export const OPEN_PALETTE_EVENT = "enten:palette";

export function openCommandPalette(): void {
	if (typeof window === "undefined") return;
	window.dispatchEvent(new CustomEvent(OPEN_PALETTE_EVENT));
}
