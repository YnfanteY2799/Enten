import { skipMarkAnswer, skipMarkClear, skipMarkSet, type SkipMark } from "@/api/Player/index.ts";
import { ipcMessage } from "@/utils/functions/helpers.ts";
import { clockText } from "@/components/session/utils/players.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import PanelSwitch from "./PanelSwitch.tsx";
import { PanelTitle } from "../WatchPanel.tsx";
import { useState, type ReactNode } from "react";
import { PILL } from "../RoundButton.tsx";

import type { MotionValue } from "motion/react";

type MarksEditorProps = {
	unitId: number;
	marks: ReadonlyArray<SkipMark>;
	position: MotionValue<number>;
};

/**
 * Where the opening and the ending are (F42), and how that is known. For files that do not say it: two presses while it plays, which count for the
 * later episodes too, or what Enten found by itself, which one press confirms.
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
	const { value: prefs, ready, patch } = useSettingsSlice("player.skip");

	// Functions
	function where({ startS, endS, origin, confirmed }: SkipMark): string {
		const from = origin === "user" ? null : t(confirmed ? `watch.marks.${origin}` : "watch.marks.unsure");
		return [`${clockText(startS)}–${clockText(endS)}`, from].filter(Boolean).join(" · ");
	}

	function answer(type: "op" | "ed", yes: boolean): void {
		skipMarkAnswer(unitId, type, yes).catch(failed);
	}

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
								{from !== null ? t("watch.marks.from", { at: clockText(from) }) : mark ? where(mark) : t("watch.marks.none")}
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
								{mark?.origin === "detected" && !mark.confirmed && (
									<button type="button" className={PILL} aria-label={t("watch.marks.yesName", { type })} onClick={(): void => answer(type, true)}>
										{t("watch.marks.yes")}
									</button>
								)}
								{mark?.origin === "detected" && (
									<button type="button" className={PILL} aria-label={t("watch.marks.noName", { type })} onClick={(): void => answer(type, false)}>
										{t("watch.marks.no")}
									</button>
								)}
								{mark?.origin !== "chapters" && mark?.confirmed !== false && (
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
			{prefs.mode !== "off" && (
				<div className="mt-2">
					<PanelSwitch
						disabled={!ready}
						checked={prefs.aniskip}
						label={t("settings.playback.own.aniskip")}
						hint={t("settings.playback.own.aniskip.hint")}
						onChange={(aniskip): void => patch({ aniskip })}
					/>
				</div>
			)}
		</>
	);
}
