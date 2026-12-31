import { LIBRARY_KEY, seriesDetailOptions, seriesLinkSet, seriesOpen, type SeriesLink, type SeriesRelation } from "@/api/Library/index.ts";
import { ipcMessage } from "@/utils/functions/helpers.ts";
import { useQueryClient } from "@tanstack/react-query";
import { refOf } from "@/utils/functions/seriesRef.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import { useNavigate } from "react-router";
import { useState } from "react";
import { seriesPath } from "./paths.ts";

import type { SeriesPageModel } from "./useSeriesPage.ts";
import type { Mode } from "@/types/common.ts";

/** The same story in the other mode, and where the anime ends in the manga when the user said it. */
export type Bridge = { other: SeriesRelation; link: SeriesLink | null };

/** What there is to say about it now. `resume`: the anime is over, here is where the manga goes on. `ask`: it is over, and nobody said where.
 * `behind`: on the page of the manga, the anime was seen and tells more than was read. `caughtUp`: all that the anime tells was read. */
export type Crossing = Bridge & { kind: "resume" | "ask" | "behind" | "caughtUp" };

type BridgeModel = {
	bridges: ReadonlyArray<Bridge>;
	crossing: Crossing | null;
	busy: boolean;
	save: (bridge: Bridge, coveredThrough: number | null) => Promise<void>;
	/** Opens the other one, and switches the mode with it. `chapter`: at this one. */
	cross: (bridge: Bridge, chapter?: number) => Promise<void>;
};

/** Relations that tell the same story. A side story ends nowhere in the other one. */
const SAME: ReadonlyArray<string> = ["ADAPTATION", "SOURCE", "ALTERNATIVE"];

/** The chapter to go on with after the anime, or after what was read past it. */
export function chapterAfter({ coveredThrough, at }: SeriesLink): number {
	return Math.floor(Math.max(coveredThrough, at ?? 0)) + 1;
}

/**
 * From the anime to the manga and back (F53): what the user said of where the anime ends, and what follows from it now.
 *
 * @example
 * ```ts
 * const { bridges, crossing, save, cross } = useBridge(page);
 * ```
 */
export default function useBridge({ detail, done, next, units }: Pick<SeriesPageModel, "detail" | "done" | "next" | "units">): BridgeModel {
	const { mode, series, adaptations, links, related, inLibrary } = detail;
	const seriesId = series.seriesId ?? 0;
	const there: Mode = mode === "anime" ? "manga" : "anime";

	// State
	const [busy, setBusy] = useState<boolean>(false);

	// Hooks
	const t = useT();
	const client = useQueryClient();
	const navigate = useNavigate();

	// Constants
	const bridges = adaptations.map((other) => ({ other, link: links.find((link) => link.seriesId === other.series.seriesId) ?? null }));

	// Functions
	function find(): Crossing | null {
		const linked = bridges.filter((bridge): bridge is Bridge & { link: SeriesLink } => bridge.link !== null);
		if (mode === "manga") {
			const read = Math.max(0, ...units.filter(({ kind, state }) => kind === "chapter" && state === "watched").map(({ number }) => number), 0);
			const behind = linked.filter(({ link }) => link.finished && link.coveredThrough > read).pop();
			if (behind) return { ...behind, kind: "behind" };
			const caughtUp = linked.find(({ link }) => !link.finished && link.coveredThrough <= read);
			return caughtUp ? { ...caughtUp, kind: "caughtUp" } : null;
		}
		const over = inLibrary?.status === "completed" || (series.status === "FINISHED" && done > 0 && next === null);
		if (!over) return null;
		const known = linked.find(({ link }) => !link.finished);
		if (known) return { ...known, kind: "resume" };
		// With another season, that is what comes next.
		const goesOn = [...related, ...detail.story].some(({ relation }) => relation === "SEQUEL");
		const unknown = bridges.find(({ other }) => SAME.includes(other.relation) && other.series.format === "MANGA");
		return unknown && linked.length === 0 && !goesOn ? { ...unknown, kind: "ask" } : null;
	}

	function failed(cause: unknown): void {
		showToast({ key: "bridge", tone: "error", text: ipcMessage(cause, t("undo.failed")) });
	}

	async function idOf({ other }: Bridge): Promise<number> {
		return other.series.seriesId ?? (await seriesOpen(there, refOf(other.series))).id;
	}

	async function write(id: number, coveredThrough: number | null): Promise<void> {
		await seriesLinkSet(seriesId, id, coveredThrough);
		await client.invalidateQueries({ queryKey: seriesDetailOptions(mode, seriesId).queryKey });
		void client.invalidateQueries({ queryKey: [LIBRARY_KEY, there] });
	}

	async function save(bridge: Bridge, coveredThrough: number | null): Promise<void> {
		const was = bridge.link?.coveredThrough ?? null;
		if (busy || was === coveredThrough) return;
		setBusy(true);
		try {
			const id = await idOf(bridge);
			await write(id, coveredThrough);
			showToast({
				key: "bridge",
				tone: "done",
				text: coveredThrough === null ? t("series.bridge.forgot") : t("series.bridge.saved", { n: coveredThrough }),
				undo: () => void write(id, was).catch(failed),
			});
		} catch (cause) {
			failed(cause);
		} finally {
			setBusy(false);
		}
	}

	async function cross(bridge: Bridge, chapter?: number): Promise<void> {
		if (busy) return;
		setBusy(true);
		try {
			const id = await idOf(bridge);
			void navigate(chapter === undefined ? seriesPath(id) : `${seriesPath(id, chapter)}&kind=chapter`);
		} catch (cause) {
			failed(cause);
		} finally {
			setBusy(false);
		}
	}

	return { bridges, crossing: find(), busy, save, cross };
}
