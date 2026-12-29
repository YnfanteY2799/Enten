import { clockText } from "@/components/session/utils/players.ts";
import { useMotionValueEvent } from "motion/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useState, type ReactNode } from "react";
import { cn } from "@/utils/functions/helpers.ts";
import { PanelTitle } from "../WatchPanel.tsx";
import { RING } from "../RoundButton.tsx";

import type { Chapter } from "@/api/Player/index.ts";
import type { MotionValue } from "motion/react";

type ChapterListProps = {
	chapters: ReadonlyArray<Chapter>;
	position: MotionValue<number>;
	onSeek: (toS: number) => void;
};

function at(chapters: ReadonlyArray<Chapter>, now: number): number {
	return chapters.filter(({ startS }) => startS <= now + 0.1).length - 1;
}

/**
 * The chapters of the file, with the one that plays. A press goes to where it starts.
 *
 * @example
 * ```tsx
 * <ChapterList chapters={state.chapters} position={position} onSeek={seek} />
 * ```
 */
export default function ChapterList({ chapters, position, onSeek }: ChapterListProps): ReactNode {
	// State
	const [now, setNow] = useState<number>(() => at(chapters, position.get()));

	// Hooks
	const t = useT();
	useMotionValueEvent(position, "change", (place) => setNow(at(chapters, place)));

	return (
		<>
			<PanelTitle>{t("watch.chapters")}</PanelTitle>
			<ol className="m-0 flex list-none flex-col gap-0.5 p-0">
				{chapters.map(({ title, startS }, index) => (
					<li key={startS}>
						<button
							type="button"
							onClick={(): void => onSeek(startS)}
							aria-current={index === now ? "true" : undefined}
							className={cn(
								RING,
								"flex w-full items-baseline gap-3 rounded-lg px-2.5 py-2 text-left hover:bg-white/10",
								index === now && "bg-white/10 font-medium",
							)}
						>
							<span className="min-w-0 flex-1 break-words">{title || t("watch.chapter", { n: index + 1 })}</span>
							<span className="shrink-0 font-mono text-[12.5px] text-white/70 tabular-nums">{clockText(startS)}</span>
						</button>
					</li>
				))}
			</ol>
			<p className="mt-2 mb-0 text-[12.5px] text-pretty text-white/70">{t("watch.chapters.keys")}</p>
		</>
	);
}
