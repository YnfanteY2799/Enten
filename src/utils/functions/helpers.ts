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
