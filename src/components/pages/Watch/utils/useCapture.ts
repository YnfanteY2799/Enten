import { CAPTURES_KEY, captureClip, captureStill, type Capture } from "@/api/Player/captures.ts";
import revealFiles from "@/components/pages/Downloads/utils/revealFiles.ts";
import { ipcCode, ipcMessage } from "@/utils/functions/helpers.ts";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { useQueryClient } from "@tanstack/react-query";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import { useState } from "react";

import type { Live } from "./useLive.ts";

/** What *Clip* takes when no part is marked: the last seconds. A GIF takes fewer. */
const CLIP_S = 15;
const GIF_S = 5;

export type Part = { fromS: number | null; toS: number | null };

export type Captures = {
	/** The part that was marked with I and O. */
	part: Part;
	/** What is on its way. */
	busy: Capture["kind"] | null;
	/** The one that was taken last here. */
	last: Capture | null;
	still: () => void;
	take: (kind: "clip" | "gif") => void;
	/** How many seconds it takes now. */
	seconds: (kind: "clip" | "gif") => number;
	mark: (end: "from" | "to") => void;
	unmark: () => void;
};

const NONE: Part = { fromS: null, toS: null };

/** *Show in folder*, for whatever was captured. */
export function reveal(capture: Capture, missing: string): void {
	void revealFiles(capture.path, missing);
}

/**
 * Stills, clips and GIFs of what plays (F45). Without a marked part a clip is what was just seen.
 *
 * @example
 * ```ts
 * const { still, take, mark } = useCapture(watch);
 * ```
 */
export default function useCapture({ state, position }: Live): Captures {
	// State
	const [part, setPart] = useState<Part>(NONE);
	const [last, setLast] = useState<Capture | null>(null);
	const [busy, setBusy] = useState<Capture["kind"] | null>(null);

	// Hooks
	const t = useT();
	const client = useQueryClient();
	const { value: gif } = useSettingsSlice("player.capture.gif");

	// Functions
	async function run(kind: Capture["kind"], work: () => Promise<Capture>): Promise<void> {
		if (!state || busy) return;
		setBusy(kind);
		if (kind !== "still") showToast({ key: "capture", tone: "busy", seconds: null, text: t("watch.capture.busy", { kind }) });
		try {
			const capture = await work();
			setLast(capture);
			void client.invalidateQueries({ queryKey: [CAPTURES_KEY] });
			showToast({
				key: "capture",
				tone: "done",
				seconds: 6,
				text: t("watch.capture.saved", { kind }),
				action: { label: t("watch.capture.show"), run: () => reveal(capture, t("watch.capture.gone")) },
			});
		} catch (cause) {
			const code = ipcCode(cause);
			const text =
				code === "capture_busy"
					? t("watch.capture.wait")
					: code === "clip_arriving"
						? t("watch.capture.arriving")
						: t("watch.capture.failed", { why: ipcMessage(cause, "") });
			showToast({ key: "capture", tone: "error", seconds: 8, text });
		} finally {
			setBusy(null);
		}
	}

	/** The marked part, or what was just seen. */
	function span(kind: "clip" | "gif"): { fromS: number; toS: number } {
		const longest = kind === "gif" ? gif.maxSeconds : 120;
		if (part.fromS !== null && part.toS !== null) return { fromS: part.fromS, toS: Math.min(part.toS, part.fromS + longest) };
		const length = kind === "gif" ? Math.min(GIF_S, longest) : CLIP_S;
		const now = position.get();
		// At the very beginning it is what comes.
		const fromS = Math.max(0, now - length);
		return { fromS, toS: Math.min(state?.durationS ?? fromS + length, fromS + length) };
	}

	return {
		part,
		busy,
		last,
		still: () => void run("still", captureStill),
		take: (kind) => {
			const { fromS, toS } = span(kind);
			void run(kind, () => captureClip(kind === "gif", fromS, toS));
		},
		seconds: (kind) => {
			if (part.fromS === null || part.toS === null) return kind === "gif" ? Math.min(GIF_S, gif.maxSeconds) : CLIP_S;
			const { fromS, toS } = span(kind);
			return Math.max(1, Math.round(toS - fromS));
		},
		mark: (end) => {
			if (!state) return;
			const now = position.get();
			// The other end goes when it would be on the wrong side.
			if (end === "from") setPart(({ toS }) => ({ fromS: now, toS: toS !== null && toS > now ? toS : null }));
			else setPart(({ fromS }) => ({ fromS: fromS !== null && fromS < now ? fromS : null, toS: now }));
		},
		unmark: () => setPart(NONE),
	};
}
