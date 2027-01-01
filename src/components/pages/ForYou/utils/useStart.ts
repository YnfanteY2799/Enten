import usePlay from "@/components/session/utils/usePlay.ts";
import useRead from "@/components/session/utils/useRead.ts";
import { unitName } from "@/components/pages/Library/utils/words.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { Pick, PickStart } from "@/api/ForYou/index.ts";
import type { Mode } from "@/types/common.ts";

/**
 * Opens the first episode or chapter of a pick that is on this computer.
 *
 * @example
 * ```tsx
 * const start = useStart("anime");
 * {pick.start && <button type="button" onClick={(): void => start(pick, pick.start)} />}
 * ```
 */
export default function useStart(mode: Mode): (pick: Pick, start: PickStart) => void {
	// Hooks
	const t = useT();
	const play = usePlay();
	const read = useRead();

	return ({ series }, { fileId, kind, number }) => {
		if (mode === "manga") read({ fileId, name: `${series.title} ${unitName({ kind, number }, t)}` });
		else play({ fileId, seriesId: series.seriesId, series: series.title, cover: series.cover, unit: { kind, number }, name: null, path: null });
	};
}
