import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import { useNavigate } from "react-router";
import { hashKey, useQueryClient } from "@tanstack/react-query";
import { sourcesPageOptions } from "@/api/Sources/index.ts";
import { useEffect, useEffectEvent } from "react";

import type { Source } from "@/api/Sources/index.ts";
import type { Mode } from "@/types/common.ts";

/** Long enough to read why and reach the button. */
const NOTICE_SECONDS = 12;

function idsOf(sources: ReadonlyArray<Source>): ReadonlySet<string> {
	return new Set(sources.map((source) => source.id));
}

/**
 * Says so when a source was just installed but the 18+ filter keeps it out of Search. It listens to the page's list being read, so it
 * covers every way in: Available, a file, a shared list, and the watched local folder, which installs with no press and sends no event.
 *
 * Trap: it compares the lists as they were read. With removed ones taken out, an Undo would look like an install.
 *
 * @example
 * ```ts
 * useIneligibleNotice(mode, openSheet);
 * ```
 */
export default function useIneligibleNotice(mode: Mode, onOpenSource: (id: string) => void): void {
	// Hooks
	const t = useT();
	const navigate = useNavigate();
	const queryClient = useQueryClient();

	// Memoized Functions
	const announce = useEffectEvent((added: ReadonlyArray<Source>): void => {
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
	});

	// Effects
	useEffect(() => {
		const { queryKey } = sourcesPageOptions(mode);
		const listHash = hashKey(queryKey);
		const listed = queryClient.getQueryData(queryKey);
		/** The sources already there, so only new ones are announced; `null` until the list is first read. */
		let known = listed ? idsOf(listed) : null;
		return queryClient.getQueryCache().subscribe((event) => {
			if (event.type !== "updated" || event.action.type !== "success" || event.query.queryHash !== listHash) return;
			const sources = queryClient.getQueryData(queryKey);
			if (!sources) return;
			const before = known;
			known = idsOf(sources);
			if (before) announce(sources.filter((source) => source.ineligible && !before.has(source.id)));
		});
	}, [mode, queryClient]);
}
