import { Close, Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import FormError from "@/components/ui/FormError.tsx";
import useHealth from "../../utils/useHealth.ts";
import ShelfPicture from "../ShelfPicture.tsx";
import { findPath } from "../../utils/lost.ts";
import { LINK } from "../line/classes.ts";
import { cn } from "@/utils/functions/helpers.ts";
import HealthRow from "./HealthRow.tsx";
import { Link } from "react-router";

import type { HealthSeries } from "../../utils/health.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

const PILL = "h-9 rounded-full px-4 text-[13px] tabular-nums";

/** The episodes of these files, for *Find another*. */
function unitsOf({ files }: HealthSeries): ReadonlyArray<number> {
	return [...new Set(files.flatMap(({ unitId }) => (unitId === null ? [] : [unitId])))];
}

function HealthBody({ mode }: { mode: Mode }): ReactNode {
	// Hooks
	const t = useT();
	const { health, groups, fine, showsFine, setShowsFine, marked, mark, busy, said, problem, bin, callFine, checkAgain } = useHealth(mode);

	// Constants
	const looking = health !== null && health.running && health.checked < health.total;

	// Functions
	function empty(): string {
		if (!health?.able) return t("library.health.unable");
		return t(health.checked === 0 ? "library.health.notYet" : "library.health.empty", { count: health.checked });
	}

	return (
		<>
			<Header className="shrink-0 gap-0">
				<Title className="font-heading text-[24px] leading-tight font-bold tracking-tight">{t("library.health.title")}</Title>
				<Description className="mt-2 text-[14px] leading-relaxed text-pretty text-muted-foreground">{t("library.health.body", { mode })}</Description>
				<div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-2 pb-4 text-[13.5px] tabular-nums">
					<p role="status">{health && t(looking ? "library.health.looking" : "library.health.looked", { done: health.checked, total: health.total })}</p>
					{health?.able && !looking && (
						<button type="button" data-check-again disabled={busy} onClick={(): void => void checkAgain()} className={cn(FOCUS_RING, LINK)}>
							{t("library.health.again")}
						</button>
					)}
					{fine > 0 && (
						<button type="button" data-fine-ones disabled={busy} onClick={(): void => setShowsFine(!showsFine)} className={cn(FOCUS_RING, LINK, "ml-auto")}>
							{t(showsFine ? "library.health.others" : "library.health.fineOnes", { count: fine })}
						</button>
					)}
				</div>
			</Header>
			<div className="min-h-0 flex-1 overflow-y-auto border-y border-border/60 px-0.5">
				{health && groups.length === 0 && <p className="py-6 text-[14px] text-muted-foreground">{empty()}</p>}
				{groups.map((series) => {
					const { item, files } = series;
					const units = unitsOf(series);
					return (
						<section
							key={item.seriesId}
							aria-label={item.title}
							data-health-series={item.seriesId}
							className="border-b border-border/60 py-4 [contain-intrinsic-size:auto_14rem] [content-visibility:auto] last:border-0"
						>
							<div className="flex items-center gap-3 px-1">
								<ShelfPicture item={item} className="h-15 w-10 shrink-0 rounded-[7px]" />
								<h3 className="min-w-0 flex-1 truncate text-[15px] font-semibold">{item.title}</h3>
								{units.length > 0 && !showsFine && (
									<Link to={findPath(item.seriesId, units)} className={cn(LINK, "shrink-0 text-[13px]")}>
										{t("library.health.find", { count: units.length })}
									</Link>
								)}
							</div>
							<ul className="m-0 mt-2 list-none p-0">
								{files.map((one) => (
									<HealthRow
										one={one}
										disabled={busy}
										key={one.file.id}
										marked={marked.has(one.file.id)}
										onToggle={(): void => mark([one], !marked.has(one.file.id))}
									/>
								))}
							</ul>
						</section>
					);
				})}
			</div>
			<FormError className="shrink-0 pt-3">{problem}</FormError>
			<Footer className="shrink-0 items-center justify-end gap-2">
				<p role="status" className="mr-auto min-w-0 flex-1 text-[13.5px] text-pretty tabular-nums">
					{said ?? (groups.length > 0 && marked.size === 0 ? t("library.health.unmarked") : null)}
				</p>
				<Close
					render={
						<Button type="button" variant="ghost" className={PILL}>
							{t("dialog.close")}
						</Button>
					}
				/>
				<Button type="button" data-call-fine variant="outline" disabled={busy || marked.size === 0} onClick={(): void => void callFine()} className={PILL}>
					{t(showsFine ? "library.health.notFine" : "library.health.fine", { count: marked.size })}
				</Button>
				{!showsFine && (
					<Button type="button" data-bin-files disabled={busy || marked.size === 0} onClick={(): void => void bin()} className={cn(PILL, "px-5")}>
						{t("library.health.bin", { count: marked.size })}
					</Button>
				)}
			</Footer>
		</>
	);
}

/**
 * *Check files* (D-93): the files that do not open, end too early, or lack what you listen to and read, by series. The recycle bin gives
 * them back, and nothing goes without a press.
 *
 * @example
 * ```tsx
 * <HealthDialog mode="anime" open={open} onOpenChange={setOpen} />
 * ```
 */
export default function HealthDialog({ mode, open, onOpenChange }: { mode: Mode; open: boolean; onOpenChange: (open: boolean) => void }): ReactNode {
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content
				size="xl"
				open={open}
				dismissible
				backdrop="blur"
				position="center"
				onOpenChange={onOpenChange}
				className="flex max-h-[min(820px,88dvh)] flex-col"
			>
				{open && <HealthBody key={mode} mode={mode} />}
			</Content>
		</Dialog>
	);
}
