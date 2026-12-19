import { lazy, type ComponentType, type LazyExoticComponent } from "react";

import type { FlyoutBodyProps, FlyoutSlot } from "@/types/nav.ts";

type Load = FlyoutSlot["load"];

const loaded = new Map<Load, ComponentType<FlyoutBodyProps>>();
const wrapped = new Map<Load, LazyExoticComponent<ComponentType<FlyoutBodyProps>>>();

/** Fetch a slot body ahead of the first hover so the card renders it without a Suspense gap. */
export function preloadSlot(load: Load): void {
	if (loaded.has(load) || wrapped.has(load)) return;
	load()
		.then((mod): void => {
			loaded.set(load, mod.default);
		})
		.catch((): void => undefined);
}

/**
 * The component for a slot body: the preloaded one, else a cached `lazy` wrapper.
 * Trap: once a wrapper is handed out it keeps being returned, so the body never swaps type and remounts mid-card.
 */
export function slotBody(load: Load): ComponentType<FlyoutBodyProps> {
	const lazyBody = wrapped.get(load);
	if (lazyBody) return lazyBody;
	const ready = loaded.get(load);
	if (ready) return ready;
	const next = lazy(load);
	wrapped.set(load, next);
	return next;
}
