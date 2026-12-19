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

/**
 * File Download Function, based of a given Array of Files, and the desired index to download
 * @param { number } index defines which file to download
 * @param { Array } images array of all Files stored in FileRenderComponent
 * @returns void
 */
export function downloadFile(images: Array<File> | File, index?: number): void {
	const file = Array.isArray(images) ? images[index ?? 0] : images;
	if (!file) return;

	const url = URL.createObjectURL(file);
	const link = document.createElement("a");
	link.href = url;
	link.download = file.name;
	link.click();
	// Safari can miss the download if the blob URL is revoked in the same turn.
	setTimeout(() => URL.revokeObjectURL(url), 0);
}

/**
 * Random UUID 4 Space Sized Generator
 * @returns Random UUID 4 space Sized
 */
export function uuidv4Size4(): string {
	return crypto.randomUUID();
}

/**
 * Random UUID 1 Space Sized Generator
 * @returns Random UUID 1 space Sized
 */
export function uuidv4Size1(): string {
	return crypto.randomUUID().slice(0, 8);
}

/**
 * Groups items by a derived key.
 * @param arr Array to be grouped (generic)
 * @param key Function that returns the group key for each item
 * @returns Record keyed by the selected property
 */
export function groupBy<T, K extends PropertyKey>(arr: Array<T>, key: (item: T) => K): Record<K, Array<T>> {
	const groups = {} as Record<K, Array<T>>;
	for (const item of arr) {
		const groupKey = key(item);
		const bucket = groups[groupKey] ?? [];
		bucket.push(item);
		groups[groupKey] = bucket;
	}
	return groups;
}

/** Matches POST /api/auth/login `clientSignals` body shape. */
export type ClientSignals = {
	hardwareConcurrency?: number;
	screenResolution?: string;
	touchSupport?: boolean;
	webglRenderer?: string;
	colorDepth?: number;
	canvasHash?: string;
	timezone?: string;
	platform?: string;
};

async function sha256Hex(input: string): Promise<string> {
	const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
	const bytes = new Uint8Array(hash);
	let hex = "";
	for (const byte of bytes) hex += byte.toString(16).padStart(2, "0");
	return hex;
}

function getWebglRenderer(): string | undefined {
	try {
		const canvas = document.createElement("canvas");
		const gl = canvas.getContext("webgl") ?? canvas.getContext("experimental-webgl");
		if (!gl || !(gl instanceof WebGLRenderingContext)) return undefined;

		const debug = gl.getExtension("WEBGL_debug_renderer_info");
		if (!debug) return undefined;

		const renderer = gl.getParameter(debug.UNMASKED_RENDERER_WEBGL);
		return typeof renderer === "string" && renderer.length > 0 ? renderer : undefined;
	} catch {
		return undefined;
	}
}

async function getCanvasHash(): Promise<string | undefined> {
	try {
		const canvas = document.createElement("canvas");
		canvas.width = 200;
		canvas.height = 50;

		const ctx = canvas.getContext("2d");
		if (!ctx) return undefined;

		ctx.textBaseline = "top";
		ctx.font = "14px Arial";
		ctx.fillStyle = "#f60";
		ctx.fillRect(0, 0, 100, 50);
		ctx.fillStyle = "#069";
		ctx.fillText("LISS device fingerprint", 2, 15);
		ctx.fillStyle = "rgba(102, 204, 0, 0.7)";
		ctx.fillText("LISS device fingerprint", 4, 17);

		return await sha256Hex(canvas.toDataURL());
	} catch {
		return undefined;
	}
}

/**
 * Collects optional device hints for POST /api/auth/login.
 * Safe to call during SSR — returns `{}` when `window` is unavailable.
 */
export async function collectClientSignals(): Promise<ClientSignals> {
	if (typeof window === "undefined" || typeof navigator === "undefined") return {};

	const screenResolution = window.screen?.width && window.screen?.height ? `${window.screen.width}x${window.screen.height}` : undefined;
	const canvasHash = await getCanvasHash();
	const webglRenderer = getWebglRenderer();

	const signals: ClientSignals = {
		timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
		touchSupport: "ontouchstart" in window || navigator.maxTouchPoints > 0,
	};

	if (typeof navigator.hardwareConcurrency === "number") signals.hardwareConcurrency = navigator.hardwareConcurrency;
	if (screenResolution) signals.screenResolution = screenResolution;
	if (window.screen?.colorDepth) signals.colorDepth = window.screen.colorDepth;
	if (navigator.platform) signals.platform = navigator.platform;
	if (webglRenderer) signals.webglRenderer = webglRenderer;
	if (canvasHash) signals.canvasHash = canvasHash;

	return signals;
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
