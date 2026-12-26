import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import { useNavigate } from "react-router";
import { useEffect, useRef } from "react";

import type { Source } from "@/api/Sources/index.ts";
import type { Mode } from "@/types/common.ts";

/** Long enough to read why and reach the button. */
const NOTICE_SECONDS = 12;

/**
 * Says so when a source was just installed but the 18+ filter keeps it out of Search. It watches the list, so it covers every way in:
 * Available, a file, a shared list, a pasted feed.
 *
 * Trap: `sources` has to be the list as it was read (`undefined` until then). With removed ones taken out, an Undo would look like an install.
 *
 * @example
 * ```ts
 * useIneligibleNotice(mode, data, openSheet);
 * ```
 */
export default function useIneligibleNotice(mode: Mode, sources: ReadonlyArray<Source> | undefined, onOpenSource: (id: string) => void): void {
	// Refs
	/** The sources already there, so only new ones are announced. */
	const knownRef = useRef<{ mode: Mode; ids: ReadonlySet<string> } | null>(null);

	// Hooks
	const t = useT();
	const navigate = useNavigate();

	// Effects
	useEffect(() => {
		if (!sources) return;
		const known = knownRef.current;
		knownRef.current = { mode, ids: new Set(sources.map((source) => source.id)) };
		if (known?.mode !== mode) return;
		const added = sources.filter((source) => source.ineligible && !known.ids.has(source.id));
		const first = added[0];
		if (!first?.ineligible) return;
		showToast({
			key: "source-ineligible",
			seconds: NOTICE_SECONDS,
			wrap: true,
			text: t(`sources.ineligible.${first.ineligible}`, { count: added.length, name: first.name }),
			action:
				first.ineligible === "hide18"
					? { label: t("sources.ineligible.openFilter"), run: (): void => void navigate("/Settings?g=security") }
					: { label: t("sources.back.see"), run: (): void => onOpenSource(first.id) },
		});
	}, [mode, sources, t, navigate, onOpenSource]);
}
