import { BookOpenIcon, MoonStarsIcon, PlayIcon, SpinnerGapIcon } from "@phosphor-icons/react";
import { homeTonightOptions, type TonightPick } from "@/api/Home/index.ts";
import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import { seriesPath } from "@/components/pages/Series/utils/paths.ts";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { cn, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { PRIMARY } from "@/components/pages/Series/parts/card.ts";
import usePlay from "@/components/session/utils/usePlay.ts";
import useRead from "@/components/session/utils/useRead.ts";
import { usePlayerStore } from "@/stores/playerStore.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useId, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { unitName } from "@/components/pages/Library/utils/words.ts";
import { Link } from "react-router";
import Cover from "./Cover.tsx";

import type { IntlState } from "@/utils/i18n/types.ts";
import type { Mode } from "@/types/common.ts";

const LENGTHS: ReadonlyArray<TonightPick["length"]> = ["half_hour", "evening", "long_night"];

/** "E5", "E5–E7", or "E12–E13 + Its OVA": what has a place between them is named on its own. */
function unitsText(units: TonightPick["units"], t: IntlState["t"]): string {
	const isOwn = ({ kind, of }: TonightPick["units"][number]): boolean => kind !== "special" && !of;
	const own = units.filter(isOwn);
	const placed = units.filter((unit) => !isOwn(unit)).map((unit) => unitName(unit, t));
	const first = own[0];
	const last = own[own.length - 1];
	const range = first && last ? [first === last ? unitName(first, t) : `${unitName(first, t)}–${unitName(last, t)}`] : [];
	return [...range, ...placed].join(" + ");
}

/** What fits, with the button that starts it. */
function Pick({ mode, pick }: { mode: Mode; pick: TonightPick }): ReactNode {
	// Hooks
	const t = useT();
	const play = usePlay();
	const read = useRead();
	const starting = usePlayerStore((state) => state.starting);

	// Constants
	const { seriesId, title, cover, units, minutes, length } = pick;
	const first = units[0];
	const wait = first !== undefined && starting === first.fileId;
	const facts = [
		unitsText(units, t),
		first?.kind === "volume" ? t("home.tonight.volumes", { count: units.length, minutes }) : t("home.note.tonight", { mode, count: units.length, minutes }),
		t("home.tonight.disk"),
	];
	const start = cn(FOCUS_RING, PRIMARY, "shrink-0 @max-md:w-full @max-md:justify-center");

	return (
		<div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-(--pic,20px) border border-border/70 bg-card/80 p-3 pr-4">
			<Cover item={{ title, seriesId, poster: cover ?? undefined }} className="aspect-2/3 w-16 shrink-0 rounded-(--pic,12px) ring-1 ring-foreground/10" />
			<div className="min-w-0 flex-1 basis-48">
				<p className="flex items-center gap-1.5 text-[11.5px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">
					<MoonStarsIcon aria-hidden weight="fill" className="size-3.5 shrink-0 text-primary" />
					{t(`home.tonight.fits.${length}`)}
				</p>
				<Link
					to={seriesPath(seriesId)}
					title={title}
					className={cn(FOCUS_RING, "mt-1 block truncate rounded-sm font-heading text-[20px] leading-snug font-bold underline-offset-4 hover:underline")}
				>
					{title}
				</Link>
				<p className="mt-0.5 text-[13px] text-muted-foreground tabular-nums">{facts.filter(Boolean).join(" · ")}</p>
			</div>
			{first && (
				<button
					type="button"
					aria-disabled={wait}
					aria-label={t("home.tonight.startLabel", { title, unit: unitName(first, t) })}
					onClick={(): void => {
						if (mode === "manga") {
							read({ fileId: first.fileId, name: `${first.of?.title ?? title} ${unitName({ kind: first.kind, number: first.number }, t)}` });
							return;
						}
						play({
							fileId: first.fileId,
							seriesId: first.of?.seriesId ?? seriesId,
							series: first.of?.title ?? title,
							cover: first.of ? null : cover,
							unit: { kind: first.kind, number: first.number },
							name: null,
							path: null,
						});
					}}
					className={start}
				>
					{wait ? (
						<SpinnerGapIcon aria-hidden weight="bold" className="size-4.5 motion-safe:animate-spin" />
					) : mode === "manga" ? (
						<BookOpenIcon aria-hidden weight="fill" className="size-4.5" />
					) : (
						<PlayIcon aria-hidden weight="fill" className="size-4.5" />
					)}
					{t("home.tonight.start")}
				</button>
			)}
		</div>
	);
}

/**
 * Tonight (F161), under *Continue*: say how much time you have and get one thing that fits it, from what is on this computer.
 *
 * Nothing on this computer fits any of the three: it is not there at all.
 *
 * @example
 * ```tsx
 * <Tonight mode="anime" />
 * ```
 */
export default function Tonight({ mode }: { mode: Mode }): ReactNode {
	// State
	const [chosen, setChosen] = useState<TonightPick["length"] | null>(null);

	// Hooks
	const t = useT();
	const titleId = useId();
	const reduced = Boolean(useReducedMotion());
	const { data: picks = [] } = useQuery({ ...homeTonightOptions(mode), enabled: isTauriRuntime() });

	// Constants
	const length = chosen ?? LENGTHS.find((one) => picks.some((pick) => pick.length === one)) ?? "half_hour";
	const pick = picks.find((one) => one.length === length);

	if (picks.length === 0) return null;

	return (
		<section aria-labelledby={titleId} data-tonight className="@container mt-2 flex min-w-0 flex-col gap-3">
			<div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
				<h3 id={titleId} className="font-heading text-[18px] leading-tight font-semibold">
					{t("home.tonight.title")}
					<span aria-hidden className="ml-2 text-[12px] font-normal tracking-[0.2em] text-primary">
						今夜
					</span>
				</h3>
				<Segmented
					size="xs"
					value={length}
					onValueChange={setChosen}
					aria-label={t("home.tonight.time")}
					options={LENGTHS.map((value) => ({ value, label: t(`home.tonight.${value}`) }))}
				/>
			</div>
			<div aria-live="polite">
				<AnimatePresence mode="wait" initial={false}>
					<m.div
						key={`${length}-${pick?.seriesId ?? "none"}`}
						initial={reduced ? false : { opacity: 0, x: 10 }}
						animate={{ opacity: 1, x: 0 }}
						exit={reduced ? undefined : { opacity: 0, x: -10 }}
						transition={{ duration: 0.2, ease: "easeOut" }}
					>
						{pick ? (
							<Pick mode={mode} pick={pick} />
						) : (
							<p className="flex min-h-30 items-center rounded-(--pic,20px) border border-dashed border-border px-5 text-[14px] text-pretty text-muted-foreground">
								{t(`home.tonight.none.${length}`)}
							</p>
						)}
					</m.div>
				</AnimatePresence>
			</div>
		</section>
	);
}
