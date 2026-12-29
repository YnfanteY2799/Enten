import { LIBRARY_KEY, seriesPartUndo, type SeriesPart } from "@/api/Library/index.ts";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ipcMessage, cn } from "@/utils/functions/helpers.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { IntersectIcon } from "@phosphor-icons/react";
import { showToast } from "@/stores/undoStore.ts";
import { partText } from "../../utils/parts.ts";
import { seriesPath } from "../../utils/paths.ts";
import { Link } from "react-router";

import type { SeriesPageModel } from "../../utils/useSeriesPage.ts";
import type { ReactNode } from "react";

const SMALL = cn(
	FOCUS_RING,
	"inline-flex h-8 shrink-0 items-center rounded-full bg-foreground/8 px-3.5 text-[13px] font-semibold transition-colors hover:bg-foreground/14 disabled:opacity-50",
);

/**
 * Which numbers of this page are another AniList entry, or which series this one is part of (D-93), with a way there and a way back.
 *
 * @example
 * ```tsx
 * <PartsStrip page={page} />
 * ```
 */
export default function PartsStrip({ page }: { page: SeriesPageModel }): ReactNode {
	const { detail, units } = page;
	const { parts, mode } = detail;

	// Hooks
	const t = useT();
	const client = useQueryClient();
	const { mutate, isPending } = useMutation({
		mutationFn: ({ id }: SeriesPart) => seriesPartUndo(id),
		onSuccess: (_, { title }) => {
			showToast({ key: "series-part", tone: "done", text: t("series.part.apart", { name: title }) });
			return client.invalidateQueries({ queryKey: [LIBRARY_KEY, mode] });
		},
		onError: (cause) => showToast({ key: "series-part", tone: "error", text: ipcMessage(cause, t("undo.failed")) }),
	});

	if (parts.length === 0) return null;

	// Constants
	const merged = parts.filter((part) => part.kind === "merge" && part.way === "into");
	const last = units[units.length - 1]?.number ?? null;

	// Functions
	/** Where a part ends: before the next one, or with the series. */
	function endOf(part: SeriesPart): number | null {
		const next = merged.filter(({ first }) => first > part.first).sort((a, b) => a.first - b.first)[0];
		return part.kind === "merge" && next ? next.first - 1 : last;
	}

	return (
		<ul data-series-parts className="m-0 mb-4 flex list-none flex-col gap-2 p-0">
			{parts.map((part) => (
				<li key={part.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[16px] bg-primary/8 px-4 py-2.5">
					<IntersectIcon aria-hidden weight="duotone" className="size-5 shrink-0 text-primary" />
					<p className="min-w-0 flex-1 basis-60 text-[14px] tabular-nums">{partText(part, endOf(part), t)}</p>
					<Link to={seriesPath(part.seriesId)} className={SMALL}>
						{t("series.part.open")}
					</Link>
					<button type="button" disabled={isPending} onClick={(): void => mutate(part)} className={SMALL}>
						{t(part.kind === "merge" ? "series.part.takeApart" : "series.part.putBack")}
					</button>
				</li>
			))}
		</ul>
	);
}
