import { useCallback, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";

/** Matches Tailwind `group` and named groups used by Button and Input primitives. */
export const TAILWIND_GROUP_SELECTOR = ".group, .group\\/button, .group\\/input, .group\\/input-group";

export type UseAncestorHoverOptions = {
	/**
	 * When false, listeners are not attached and the hook always returns false.
	 * Use to skip work when parent-hover animation is disabled.
	 * @default true
	 */
	enabled?: boolean;
	/**
	 * CSS selector passed to {@link Element.closest} to find the hover-target ancestor.
	 * @default TAILWIND_GROUP_SELECTOR
	 */
	selector?: string;
	/**
	 * Optional label for dev warnings when no matching ancestor is found.
	 * When omitted, the hook infers the caller from the stack trace.
	 */
	debugLabel?: string;
};

const REACT_INTERNAL_CALLERS = new Set([
	"useEffect",
	"commitHookEffectListMount",
	"commitHookPassiveMountEffects",
	"commitPassiveMountOnFiber",
	"recursivelyTraversePassiveMountEffects",
	"flushPassiveEffects",
]);

type AncestorHoverStore = {
	hovered: boolean;
	listeners: Set<() => void>;
	onEnter: () => void;
	onLeave: () => void;
};

const ancestorHoverStores = new WeakMap<Element, AncestorHoverStore>();

function describeElement(node: HTMLElement): string {
	const tag = node.tagName.toLowerCase();
	const id = node.id ? `#${node.id}` : "";
	const classes =
		typeof node.className === "string"
			? node.className
					.trim()
					.split(/\s+/)
					.filter(Boolean)
					.slice(0, 4)
					.map((name) => `.${name}`)
					.join("")
			: "";

	return `<${tag}${id}${classes}>`;
}

function inferCallerContext(): string | undefined {
	const stack = new Error().stack;
	if (!stack) return undefined;

	for (const line of stack.split("\n")) {
		if (line.includes("useAncestorHover")) continue;

		const named = line.match(/at ([\w$]+) \([^)]*[\\/ ]([^\\/]+\.tsx?):(\d+)/);
		if (named) {
			const [, fn, file, lineNo] = named as RegExpMatchArray & [string, string, string, string];
			if (!REACT_INTERNAL_CALLERS.has(fn)) return `${fn} (${file}:${lineNo})`;
		}

		const pathOnly = line.match(/[\\/]([^\\/]+\.tsx?):(\d+)/);
		if (pathOnly) {
			const [, file, lineNo] = pathOnly as RegExpMatchArray & [string, string, string];
			return `${file}:${lineNo}`;
		}
	}

	return undefined;
}

function formatMissingAncestorWarning(node: HTMLElement, selector: string, debugLabel?: string): string {
	const caller = debugLabel ?? inferCallerContext() ?? "unknown component";
	const element = describeElement(node);

	return (
		`[useAncestorHover] ${caller}: no ancestor matched selector "${selector}" for ${element}. ` +
		"Add a Tailwind `group` (or named group such as `group/button`, `group/input`) on a parent element."
	);
}

function getAncestorHoverStore(ancestor: Element): AncestorHoverStore {
	const existing = ancestorHoverStores.get(ancestor);
	if (existing) return existing;

	const listeners = new Set<() => void>();
	const store: AncestorHoverStore = {
		hovered: ancestor.matches(":hover"),
		listeners,
		onEnter: () => {
			if (store.hovered) return;
			store.hovered = true;
			for (const listener of listeners) listener();
		},
		onLeave: () => {
			if (!store.hovered) return;
			store.hovered = false;
			for (const listener of listeners) listener();
		},
	};

	ancestor.addEventListener("mouseenter", store.onEnter);
	ancestor.addEventListener("mouseleave", store.onLeave);
	ancestorHoverStores.set(ancestor, store);
	return store;
}

function subscribeAncestorHover(ancestor: Element, onStoreChange: () => void): () => void {
	const store = getAncestorHoverStore(ancestor);
	store.listeners.add(onStoreChange);
	return () => {
		store.listeners.delete(onStoreChange);
		if (store.listeners.size > 0) return;
		ancestor.removeEventListener("mouseenter", store.onEnter);
		ancestor.removeEventListener("mouseleave", store.onLeave);
		ancestorHoverStores.delete(ancestor);
	};
}

function getAncestorHoverSnapshot(ancestor: Element | null): boolean {
	if (!ancestor) return false;
	const store = ancestorHoverStores.get(ancestor);
	return store ? store.hovered : ancestor.matches(":hover");
}

function getServerHoverSnapshot(): boolean {
	return false;
}

/**
 * Tracks pointer hover on a Tailwind `group` (or named group) ancestor of `ref`.
 *
 * Icons in the same group share one `mouseenter` / `mouseleave` pair. Subscribe
 * reads `:hover` so enabling the hook while the pointer is already over the
 * group does not stay `false` until the next leave/enter.
 *
 * The ref should be on the **child**; the `group` class belongs on a **parent**.
 *
 * @example
 * ```tsx
 * const ref = useRef<HTMLSpanElement>(null);
 * const isGroupHovered = useAncestorHover(ref, { enabled: hoverEnabled });
 * ```
 */
export default function useAncestorHover<T extends HTMLElement>(ref: RefObject<T | null>, opts: UseAncestorHoverOptions = {}): boolean {
	const { enabled = true, selector = TAILWIND_GROUP_SELECTOR, debugLabel } = opts;

	// Refs
	const warnedForRef = useRef<T | null>(null);

	// State
	const [node, setNode] = useState<T | null>(null);

	// Constants
	const ancestor = enabled && node ? node.closest(selector) : null;

	// Memoized Functions
	const subscribe = useCallback(
		(onStoreChange: () => void): (() => void) => (!ancestor ? () => {} : subscribeAncestorHover(ancestor, onStoreChange)),
		[ancestor],
	);

	const getSnapshot = useCallback((): boolean => getAncestorHoverSnapshot(ancestor), [ancestor]);

	// Dependant Hooks
	const hovered = useSyncExternalStore(subscribe, getSnapshot, getServerHoverSnapshot);

	function syncNodeFromRef(): void {
		const el = ref.current;
		setNode((prev) => (prev === el ? prev : el));
	}

	function warnMissingAncestor(): void {
		if (!enabled || !node || ancestor) return;
		if (warnedForRef.current === node) return;
		warnedForRef.current = node;
		console.warn(formatMissingAncestorWarning(node, selector, debugLabel));
	}

	// Effects
	useLayoutEffect(syncNodeFromRef);
	useLayoutEffect(warnMissingAncestor, [ancestor, debugLabel, enabled, node, selector]);

	return enabled ? hovered : false;
}
