import { CheckCircleIcon, PlayIcon } from "@phosphor-icons/react";
import useShield from "@/utils/hooks/useShield.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { unitLabel } from "@/components/pages/Series/utils/words.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { RING } from "../RoundButton.tsx";
import { useEffect, useRef, type ReactNode } from "react";

import type { Playable } from "../../utils/episodes.ts";

type EpisodesPanelProps = {
	seriesId: number | null;
	units: ReadonlyArray<Playable>;
	fileId: number | null;
	onOpen: (unit: Playable) => void;
	/** Above the list. */
	before?: ReactNode;
	/** Below the list. */
	children?: ReactNode;
};

/**
 * *Episodes*: the ones on this computer. The one that plays is in view when the panel opens.
 *
 * @example
 * ```tsx
 * <EpisodesPanel seriesId={4} units={units} fileId={12} onOpen={open} />
 * ```
 */
export default function EpisodesPanel({ seriesId, units, fileId, onOpen, before, children }: EpisodesPanelProps): ReactNode {
	// Refs
	const nowRef = useRef<HTMLLIElement>(null);

	// Hooks
	const t = useT();
	const shield = useShield("anime");

	// Constants
	const next = units.find(
		(unit) => !unit.progress?.completed && unit.file.id !== fileId && unit.number > (units.find(({ file }) => file.id === fileId)?.number ?? 0),
	);

	// Effects
	// In braces: newer WebView2 gives back a promise, and an effect may not.
	useEffect(() => {
		nowRef.current?.scrollIntoView({ block: "center" });
	}, []);

	return (
		<>
			{before}
			<ol className="m-0 flex list-none flex-col gap-0.5 p-0">
				{units.map((unit) => {
					const now = unit.file.id === fileId;
					const done = unit.progress?.completed ?? false;
					const title = shield.titleOf({
						seriesId: seriesId ?? 0,
						kind: unit.kind,
						number: unit.number,
						title: unit.title,
						seen: now || (unit.progress?.fraction ?? 0) > 0,
						next: unit.id === next?.id,
					});
					return (
						<li key={unit.id} ref={now ? nowRef : undefined}>
							<button
								type="button"
								onClick={(): void => onOpen(unit)}
								aria-current={now ? "true" : undefined}
								className={cn(RING, "flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left hover:bg-white/10", now && "bg-white/12")}
							>
								<span className="grid size-7 shrink-0 place-items-center font-mono text-[13px] tabular-nums">
									{now ? <PlayIcon aria-hidden weight="fill" className="size-4" /> : unit.number}
								</span>
								<span className="min-w-0 flex-1">
									<span className="flex items-center gap-2 font-medium">
										<span className="truncate">{title ?? unitLabel(unit, t)}</span>
										{unit.marker && unit.marker !== "canon" && (
											<span className={cn("shrink-0 rounded-full bg-white/14 px-2 text-[12px] font-semibold", unit.skipped && "text-white/70")}>
												{t("series.marks.kind", { kind: unit.marker })}
											</span>
										)}
									</span>
									<span className="block text-[12.5px] text-white/70">
										{now
											? t("watch.episodes.now")
											: done
												? t("watch.episodes.done")
												: unit.durationS
													? t("series.minutes", { n: Math.round(unit.durationS / 60) })
													: unitLabel(unit, t)}
									</span>
								</span>
								{done && <CheckCircleIcon aria-hidden weight="fill" className="size-4.5 shrink-0 text-emerald-300" />}
							</button>
						</li>
					);
				})}
			</ol>
			{children}
		</>
	);
}
