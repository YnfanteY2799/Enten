import { useEffect, useEffectEvent, useRef, type RefObject } from "react";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { listen } from "@tauri-apps/api/event";

const ALREADY_READY = Promise.resolve();

/**
 * Subscribe to a backend event while the component is mounted and `enabled`.
 *
 * The handler always sees the latest props and state, so it needs no memoizing. Outside Tauri (browser preview) it does nothing,
 * and a `listen` that resolves after unmount is dropped at once.
 *
 * @returns A ref to a promise that settles once the listener is registered. Await it before a command whose first event must not be missed.
 *
 * @example
 * ```ts
 * useTauriEvent<StalledOffer>("enten:stalled", (offer) => setOffers((prev) => [...prev, offer]));
 * ```
 */
export default function useTauriEvent<T>(event: string, handler: (payload: T) => void, enabled = true): RefObject<Promise<void>> {
	// Refs
	const readyRef = useRef<Promise<void>>(ALREADY_READY);

	// Memoized Functions
	const onEvent = useEffectEvent(handler);

	// Effects
	useEffect(() => {
		if (!enabled || !isTauriRuntime()) return;
		let cancelled = false;
		let unlisten: (() => void) | undefined;
		readyRef.current = listen<T>(event, ({ payload }) => {
			if (!cancelled) onEvent(payload);
		})
			.then((stop) => {
				if (cancelled) stop();
				else unlisten = stop;
			})
			.catch((cause: unknown) => {
				console.error(`Could not listen to ${event}`, cause);
			});
		return (): void => {
			cancelled = true;
			unlisten?.();
		};
	}, [event, enabled]);

	return readyRef;
}
