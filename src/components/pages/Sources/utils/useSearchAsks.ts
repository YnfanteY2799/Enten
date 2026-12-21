import { fetchSettings, syncSettingsPatch } from "@/utils/uiPrefs.ts";
import { readSearchAsks, type SearchAsks } from "./index.ts";
import { useEffect, useState } from "react";

/**
 * How Search asks the sources (all at once, or in order), read from settings and saved on change.
 *
 * @example
 * ```ts
 * const searchAsks = useSearchAsks();
 * searchAsks.change("ordered");
 * ```
 */
export default function useSearchAsks(): { value: SearchAsks; ready: boolean; change: (next: SearchAsks) => void } {
	// State
	const [value, setValue] = useState<SearchAsks>("all");
	const [ready, setReady] = useState<boolean>(false);

	// Functions
	function change(next: SearchAsks): void {
		setValue(next);
		syncSettingsPatch({ sources: { searchMode: next } });
	}

	// Effects
	useEffect(() => {
		let cancelled = false;
		void fetchSettings().then((settings) => {
			if (cancelled) return;
			setValue(readSearchAsks(settings));
			setReady(true);
		});
		return (): void => {
			cancelled = true;
		};
	}, []);

	return { value, ready, change };
}
