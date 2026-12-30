import { shieldsOptions, type UnitKind } from "@/api/Library/index.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { useQuery } from "@tanstack/react-query";
import { create } from "zustand";

import type { Mode } from "@/types/common.ts";

/** An episode, a chapter or a volume, and what the user knows of it. */
export type Spoilable = {
	seriesId: number;
	kind: UnitKind;
	number: number;
	/** It was begun, or it is watched. */
	seen: boolean;
	/** It is the one to go on with. */
	next?: boolean;
};

export type Shield = {
	/** The shield counts for this series. */
	on: (seriesId: number) => boolean;
	hides: (what: "title" | "picture", one: Spoilable) => boolean;
	/** The title, or `null` when it is not to be seen, as for one that has none. */
	titleOf: (one: Spoilable & { title: string | null }) => string | null;
	/** `kept`: it is in the library. What a series is about stays to be read while you choose. */
	hidesSynopsis: (seriesId: number, kept: boolean) => boolean;
	/** Shows one of them until Enten closes, or hides it again. */
	show: (what: Spoilable | number, shown: boolean) => void;
	/** Shown by hand. */
	isShown: (one: Spoilable) => boolean;
};

/** What was shown by hand. It is forgotten when Enten closes. */
const useShown = create<{ keys: ReadonlySet<string> }>(() => ({ keys: new Set() }));

const keyOf = (what: Spoilable | number): string => (typeof what === "number" ? String(what) : `${String(what.seriesId)}:${what.kind}:${String(what.number)}`);

function show(what: Spoilable | number, shown: boolean): void {
	const keys = new Set(useShown.getState().keys);
	if (shown) keys.add(keyOf(what));
	else keys.delete(keyOf(what));
	useShown.setState({ keys });
}

/**
 * The spoiler shield (F46): what of a series is not to be seen yet. Every place that shows the title or the picture of an episode asks here.
 *
 * Trap: a hidden title must not be anywhere on the page, also not as a tooltip or for screen readers. Take it from `titleOf`, never from the
 * unit.
 *
 * @example
 * ```ts
 * const shield = useShield(mode);
 * const title = shield.titleOf({ seriesId, kind, number, title: unit.title, seen: false });
 * ```
 */
export default function useShield(mode: Mode): Shield {
	// Hooks
	const { value: prefs } = useSettingsSlice("spoilers");
	const { data: own, isPending } = useQuery({ ...shieldsOptions(mode), enabled: isTauriRuntime() });
	const keys = useShown((state) => state.keys);

	// Constants
	const known = new Map(own?.map((one) => [one.seriesId, one]));
	const asking = isPending && isTauriRuntime();

	// Functions
	function on(seriesId: number): boolean {
		const one = known.get(seriesId);
		return one?.shield ?? (prefs.enabled && !one?.known);
	}

	function hides(what: "title" | "picture", one: Spoilable): boolean {
		if (one.seen || (one.next === true && prefs.revealNext) || keys.has(keyOf(one))) return false;
		return (what === "title" ? prefs.hideTitles : prefs.hideThumbnails) && on(one.seriesId);
	}

	return {
		on,
		hides,
		// Until the words of each series are known nothing slips out.
		titleOf: (one) => (hides("title", one) || (asking && !one.seen) ? null : one.title),
		hidesSynopsis: (seriesId, kept) =>
			prefs.hideSynopses && !keys.has(keyOf(seriesId)) && (asking || on(seriesId)) && (kept || known.get(seriesId)?.shield === true),
		show,
		isShown: (one) => keys.has(keyOf(one)),
	};
}
