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

export function isTauriRuntime(): boolean {
	return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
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

/** Window event that opens the shell command palette. Single source of truth for its name. */
export const OPEN_PALETTE_EVENT = "enten:palette";

export function openCommandPalette(): void {
	if (typeof window === "undefined") return;
	window.dispatchEvent(new CustomEvent(OPEN_PALETTE_EVENT));
}
