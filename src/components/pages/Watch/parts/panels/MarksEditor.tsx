import { skipMarkClear, skipMarkSet, type SkipMark } from "@/api/Player/index.ts";
import { ipcMessage } from "@/utils/functions/helpers.ts";
import { clockText } from "@/components/session/utils/players.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import { PanelTitle } from "../WatchPanel.tsx";
import { useState, type ReactNode } from "react";
import { RING } from "../RoundButton.tsx";

import type { MotionValue } from "motion/react";

type MarksEditorProps = {
	unitId: number;
	marks: ReadonlyArray<SkipMark>;
	position: MotionValue<number>;
};

const PILL = `${RING} h-8 shrink-0 rounded-full border border-white/20 px-3 text-[12.5px] font-medium hover:bg-white/10`;

/**
 * Where the opening and the ending are, for files that do not say it (F42): two presses while it plays. It then counts for the later episodes too.
 *
 * @example
 * ```tsx
 * <MarksEditor unitId={12} marks={state.marks} position={position} />
 * ```
 */
export default function MarksEditor({ unitId, marks, position }: MarksEditorProps): ReactNode {
	// State
	const [begun, setBegun] = useState<{ type: "op" | "ed"; startS: number } | null>(null);

	// Hooks
	const t = useT();

	// Functions
	function failed(cause: unknown): void {
		showToast({ key: "watch-mark", tone: "error", text: ipcMessage(cause, t("undo.failed")) });
	}

	function finish(type: "op" | "ed", startS: number): void {
		const endS = position.get();
		if (endS - startS < 1) {
			showToast({ key: "watch-mark", tone: "error", text: t("watch.marks.order") });
			return;
		}
		setBegun(null);
		// The page hears of the new marks with `enten:watch`.
		skipMarkSet(unitId, type, startS, endS).catch(failed);
	}

	return (
		<>
			<PanelTitle>{t("watch.marks")}</PanelTitle>
			{(["op", "ed"] as const).map((type) => {
				const mark = marks.find((one) => one.type === type);
				const from = begun?.type === type ? begun.startS : null;
				return (
					<div key={type} className="flex min-h-12 items-center gap-2 border-b border-white/8 py-2 last:border-0">
						<div className="min-w-0 flex-1">
							<span className="block">{t("watch.mark", { type })}</span>
							<span className="block text-[12.5px] text-white/70 tabular-nums">
								{from !== null
									? t("watch.marks.from", { at: clockText(from) })
									: mark
										? `${clockText(mark.startS)}–${clockText(mark.endS)}${mark.origin === "chapters" ? ` · ${t("watch.marks.chapters")}` : ""}`
										: t("watch.marks.none")}
							</span>
						</div>
						{from !== null ? (
							<button type="button" className={PILL} onClick={(): void => finish(type, from)}>
								{t("watch.marks.end")}
							</button>
						) : (
							<>
								{mark?.origin === "user" && (
									<button
										type="button"
										className={PILL}
										aria-label={t("watch.marks.removeName", { type })}
										onClick={(): void => void skipMarkClear(unitId, type).catch(failed)}
									>
										{t("watch.marks.remove")}
									</button>
								)}
								{mark?.origin !== "chapters" && (
									<button
										type="button"
										className={PILL}
										aria-label={t("watch.marks.startName", { type })}
										onClick={(): void => setBegun({ type, startS: position.get() })}
									>
										{t("watch.marks.start")}
									</button>
								)}
							</>
						)}
					</div>
				);
			})}
		</>
	);
}
