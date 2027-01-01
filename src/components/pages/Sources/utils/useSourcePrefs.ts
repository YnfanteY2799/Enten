import { sourcesPrefsOptions, sourcesSetPrefs, type Source, type SourcePrefs } from "@/api/Sources/index.ts";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useState } from "react";

const DEFAULT_PREFS: SourcePrefs = {
	pin: false,
	useFor: "both",
	lang: "any",
	quality: "any",
	groups: [],
	allowNsfw: false,
	rateRps: null,
	trustedOnly: false,
	minSeeders: 0,
	categories: [],
};

export type SourcePrefsState = {
	prefs: SourcePrefs;
	/** The stored ones are here. Saving sends every preference, so it waits for them. */
	ready: boolean;
	busy: boolean;
	error: string | null;
	save: (next: SourcePrefs) => Promise<void>;
};

/** A source's preferences, saved on each change. Outside the desktop app they are only kept here. */
export default function useSourcePrefs(source: Source | null, onSaved?: () => void): SourcePrefsState {
	// State
	const [busy, setBusy] = useState<boolean>(false);
	const [demo, setDemo] = useState<SourcePrefs>(DEFAULT_PREFS);
	const [error, setError] = useState<string | null>(null);

	// Hooks
	const t = useT();
	const queryClient = useQueryClient();
	const sourceId = source?.id ?? "";
	const { data: stored } = useQuery({ ...sourcesPrefsOptions(sourceId), enabled: isTauriRuntime() && sourceId.length > 0 });

	// Functions
	async function save(next: SourcePrefs): Promise<void> {
		if (!isTauriRuntime()) {
			setDemo(next);
			return;
		}
		if (!source) return;
		setBusy(true);
		setError(null);
		const { queryKey } = sourcesPrefsOptions(source.id);
		queryClient.setQueryData(queryKey, next);
		try {
			const saved = await sourcesSetPrefs(source.id, next);
			queryClient.setQueryData(queryKey, saved);
			void queryClient.invalidateQueries({ queryKey });
			onSaved?.();
		} catch (cause) {
			void queryClient.invalidateQueries({ queryKey });
			setError(ipcMessage(cause, t("sources.sheet.prefs.saveError")));
		} finally {
			setBusy(false);
		}
	}

	return isTauriRuntime()
		? { prefs: stored ?? DEFAULT_PREFS, ready: stored !== undefined, busy, error, save }
		: { prefs: demo, ready: true, busy, error, save };
}
