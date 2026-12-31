import { BookOpenIcon, CheckCircleIcon, MagnifyingGlassIcon } from "@phosphor-icons/react";
import PanelChoices from "@/components/pages/Watch/parts/PanelChoices.tsx";
import { PanelTitle } from "@/components/pages/Watch/parts/WatchPanel.tsx";
import { unitLabel } from "@/components/pages/Series/utils/words.ts";
import { seriesPath } from "@/components/pages/Series/utils/paths.ts";
import { RING } from "@/components/pages/Watch/parts/RoundButton.tsx";
import { useEffect, useRef, type ReactNode } from "react";
import useShield from "@/utils/hooks/useShield.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { shelfRows } from "../../utils/chapters.ts";
import { rangesText } from "../../utils/words.ts";
import { Link } from "react-router";

import type { ReaderCopy, ReaderSession } from "@/api/Reader/index.ts";
import type { SeriesDetail, Unit } from "@/api/Library/index.ts";

type ChaptersPanelProps = {
	detail: SeriesDetail;
	seriesId: number;
	session: ReaderSession;
	onOpen: (fileId: number, unit: Unit) => void;
	/** Reads this copy from now on, and those of the same group in the other chapters (F126). */
	onCopy: (copy: ReaderCopy) => void;
};

/**
 * *Chapters*: whose copy is read when there are several, then every chapter and volume that is here, how far each one is, and between them which
 * ones are missing. The one that is read is in view when the panel opens.
 *
 * @example
 * ```tsx
 * <ChaptersPanel detail={detail} seriesId={4} session={session} onOpen={open} onCopy={change} />
 * ```
 */
export default function ChaptersPanel({ detail, seriesId, session, onOpen, onCopy }: ChaptersPanelProps): ReactNode {
	// Refs
	const nowRef = useRef<HTMLLIElement>(null);

	// Hooks
	const t = useT();
	const shield = useShield("manga");

	// Constants
	const groups = shelfRows(detail.units);
	const { copies, file: open } = session;
	/** Two of the same group are told apart by their names. */
	const nameOf = ({ group, name }: ReaderCopy): string => (group && copies.filter((copy) => copy.group === group).length === 1 ? group : name);

	// Functions
	function howFar({ progress }: Unit, now: boolean): string | null {
		if (now) return t("reader.chapters.now");
		if (!progress) return null;
		if (progress.completed) return t("reader.chapters.read");
		if (progress.page !== null && progress.pages !== null) return t("reader.at", { n: progress.page + 1, count: progress.pages });
		return progress.fraction > 0 ? `${String(Math.round(progress.fraction * 100))}%` : null;
	}

	function renderGroup({ kind, rows }: (typeof groups)[number]): ReactNode {
		return (
			<section key={kind} className="mt-5 first:mt-0">
				{groups.length > 1 && <PanelTitle>{t(`reader.chapters.${kind}`)}</PanelTitle>}
				<ol className="m-0 flex list-none flex-col gap-0.5 p-0">
					{rows.map((row) => {
						if ("missing" in row) {
							const [first = 0] = row.missing;
							return (
								<li key={`missing-${String(first)}`} data-read-gap className="flex items-center gap-3 rounded-xl px-2.5 py-1.5 text-[13px] text-amber-200">
									<span className="min-w-0 flex-1">{t("reader.chapters.missing", { kind, count: row.missing.length, list: rangesText(row.missing) })}</span>
									<Link
										to={`${seriesPath(seriesId, first)}&kind=${kind}`}
										className={cn(RING, "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 font-medium text-white hover:bg-white/10")}
									>
										<MagnifyingGlassIcon aria-hidden weight="bold" className="size-3.5" />
										{t("reader.end.find")}
									</Link>
								</li>
							);
						}
						const { unit, file } = row;
						// Another copy of it may be the one that is open.
						const now = file === open.id || (session.unit !== null && session.unit.id === unit.id);
						const done = unit.progress?.completed ?? false;
						const far = howFar(unit, now);
						const title = shield.titleOf({
							seriesId,
							kind: unit.kind,
							number: unit.number,
							title: unit.title,
							seen: now || (unit.progress?.fraction ?? 0) > 0,
						});
						return (
							<li key={unit.id} ref={now ? nowRef : undefined}>
								<button
									type="button"
									onClick={(): void => onOpen(file, unit)}
									aria-current={now ? "true" : undefined}
									className={cn(RING, "flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left hover:bg-white/10", now && "bg-white/12")}
								>
									<span className="grid min-w-7 shrink-0 place-items-center font-mono text-[13px] tabular-nums">
										{now ? <BookOpenIcon aria-hidden weight="fill" className="size-4" /> : unit.number}
									</span>
									<span className="min-w-0 flex-1">
										<span className="block truncate font-medium">{title ?? unitLabel(unit, t)}</span>
										{far && <span className="block text-[12.5px] text-white/70 tabular-nums">{far}</span>}
									</span>
									{done && <CheckCircleIcon aria-hidden weight="fill" className="size-4.5 shrink-0 text-emerald-300" />}
								</button>
							</li>
						);
					})}
				</ol>
			</section>
		);
	}

	// Effects
	// In braces: newer WebView2 gives back a promise, and an effect may not.
	useEffect(() => {
		nowRef.current?.scrollIntoView({ block: "center" });
	}, []);

	return (
		<>
			{copies.length > 1 && (
				<section data-read-copies className="mb-5">
					<PanelTitle>{t("reader.copies")}</PanelTitle>
					<PanelChoices
						label={t("reader.copies")}
						value={open.id ?? 0}
						options={copies.map((copy) => ({ value: copy.fileId, label: nameOf(copy) }))}
						onChange={(id): void => {
							const copy = copies.find((one) => one.fileId === id);
							if (copy && copy.fileId !== open.id) onCopy(copy);
						}}
					/>
					{copies.some((copy) => copy.group) && <p className="mt-2 mb-0 text-[12.5px] text-pretty text-white/70">{t("reader.copies.hint")}</p>}
				</section>
			)}
			{groups.map(renderGroup)}
		</>
	);
}
