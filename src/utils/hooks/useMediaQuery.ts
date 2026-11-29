import { useSyncExternalStore } from "react";

type MediaQueryStore = {
	mq: MediaQueryList;
	listeners: Set<() => void>;
};

// ponytail: Map is unbounded if callers pass dynamic query strings — this app uses module consts. LRU if that changes.
const stores = new Map<string, MediaQueryStore>();
const subscribeByQuery = new Map<string, (onStoreChange: () => void) => () => void>();

function getStore(query: string): MediaQueryStore | null {
	if (typeof window === "undefined" || !window.matchMedia) return null;

	const existing = stores.get(query);
	if (existing) return existing;

	const listeners = new Set<() => void>();
	const mq = window.matchMedia(query);
	mq.addEventListener("change", () => {
		for (const listener of listeners) listener();
	});

	const store = { mq, listeners };
	stores.set(query, store);
	return store;
}

/** One `matchMedia` per query string — for `useSyncExternalStore`. */
export function subscribeToMediaQuery(query: string, onStoreChange: () => void): () => void {
	const store = getStore(query);
	if (!store) return () => {};

	store.listeners.add(onStoreChange);
	return () => {
		store.listeners.delete(onStoreChange);
	};
}

/** Current match. Client only; SSR must pass `getServerSnapshot` to `useSyncExternalStore`. */
export function getMediaQuerySnapshot(query: string): boolean {
	return getStore(query)?.mq.matches ?? false;
}

function getSubscribe(query: string): (onStoreChange: () => void) => () => void {
	const cached = subscribeByQuery.get(query);
	if (cached) return cached;

	const subscribe = (onStoreChange: () => void): (() => void) => subscribeToMediaQuery(query, onStoreChange);
	subscribeByQuery.set(query, subscribe);
	return subscribe;
}

function getServerSnapshotFalse(): boolean {
	return false;
}

function getServerSnapshotTrue(): boolean {
	return true;
}

/**
 * Tracks whether a CSS media query matches.
 *
 * Server (and the hydrating client) return `defaultValue` so markup matches.
 * After hydration, the live `matchMedia` snapshot takes over. Overlay layout
 * that must paint as a drawer on the server should pass `true`.
 *
 * @example
 * ```ts
 * const isDesktop = useMediaQuery("(min-width: 1024px)");
 * const isDrawer = useMediaQuery("(max-width: 1023px)", true);
 * ```
 */
export default function useMediaQuery(query: string, defaultValue = false): boolean {
	return useSyncExternalStore(
		getSubscribe(query),
		() => getMediaQuerySnapshot(query),
		defaultValue ? getServerSnapshotTrue : getServerSnapshotFalse,
	);
}
