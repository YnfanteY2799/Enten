import { around, type Playable } from "./episodes.ts";

/**
 * What plays after this file: the next episode that is on this computer. `null`: there is none.
 *
 * The button *Next*, the key N, the media keys and auto-play (F43) all ask here, so what decides the order has one place.
 *
 * @example
 * ```ts
 * const next = useNext(units, state?.fileId ?? null);
 * ```
 */
export default function useNext(units: ReadonlyArray<Playable>, fileId: number | null): Playable | null {
	return around(units, fileId).next;
}
