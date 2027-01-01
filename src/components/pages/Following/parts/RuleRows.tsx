import { ListMagnifyingGlassIcon, DotsThreeIcon, PauseIcon, PencilSimpleIcon, PlayIcon, XIcon } from "@phosphor-icons/react";
import { MENU_POPUP, MenuItem, MenuRule } from "@/components/pages/Downloads/parts/RowMenuKit.tsx";
import ShelfPicture from "@/components/pages/Library/parts/ShelfPicture.tsx";
import { seriesPath } from "@/components/pages/Series/utils/paths.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { momentText, ruleText, whyText } from "../utils/words.ts";
import { isLate, leftText, tagOf, whenText } from "../utils/agenda.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { effective } from "../utils/prefs.ts";
import { cn } from "@/utils/functions/helpers.ts";
import BackupNote from "./BackupNote.tsx";
import { Menu } from "@base-ui/react/menu";
import { Link } from "react-router";

import type { ReleasePrefs, RuleRow } from "@/api/Rules/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type RuleRowsProps = {
	mode: Mode;
	now: number;
	rows: ReadonlyArray<RuleRow>;
	base: ReleasePrefs;
	onEdit: (row: RuleRow) => void;
	/** Opens *Why not?* */
	onLog: (row: RuleRow) => void;
	onRest: (row: RuleRow, resting: boolean) => void;
	onUnfollow: (row: RuleRow) => void;
};

/**
 * Every rule as a sentence, with what comes next and the last thing it did.
 *
 * @example
 * ```tsx
 * <RuleRows mode="anime" now={now} rows={rows} base={base} onEdit={edit} onLog={openLog} onRest={rest} onUnfollow={unfollow} />
 * ```
 */
export default function RuleRows({ mode, now, rows, base, onEdit, onLog, onRest, onUnfollow }: RuleRowsProps): ReactNode {
	// Hooks
	const words = useIntl();
	const { t, intl } = words;

	// Functions
	function nextText({ next, rule }: RuleRow): string {
		if (!rule.enabled) return t("rules.state.resting");
		if (!next || (next.at <= now && !next.about)) return t("following.rules.noDate");
		if (isLate(next, now)) return [tagOf(next, mode), whenText(next, words, now)].filter(Boolean).join(" · ");
		return [tagOf(next, mode), whenText(next, words, now), t("following.in", { left: leftText(next, words, now) })].filter(Boolean).join(" · ");
	}

	function lastText({ last }: RuleRow): string {
		if (!last) return t("following.rules.quiet");
		const unit = last.unit ? t("series.unit", { kind: last.unit.kind, n: last.unit.number }) : null;
		const did = [t(`rules.did.${last.decision}`), unit, momentText(last.at, intl)].filter(Boolean).join(" · ");
		return last.decision === "grab" || last.decision === "upgrade" ? did : `${did}. ${whyText(last, words)}`;
	}

	return (
		<ul aria-label={t("following.tab.rules")} className="m-0 grid list-none gap-3 p-0 lg:grid-cols-2">
			{rows.map((row) => {
				const { series, rule } = row;
				return (
					<li
						key={rule.seriesId}
						data-rule={rule.seriesId}
						className={cn("relative flex min-w-0 gap-4 rounded-[24px] border border-border/60 bg-card/70 p-4", !rule.enabled && "bg-card/40")}
					>
						<Link to={seriesPath(rule.seriesId)} tabIndex={-1} aria-hidden className="shrink-0 self-start">
							<ShelfPicture item={series} className={cn("h-28 w-19.5 rounded-[14px] ring-1 ring-foreground/10", !rule.enabled && "opacity-55")} />
						</Link>
						<div className="flex min-w-0 flex-1 flex-col">
							<Link
								title={series.title}
								to={seriesPath(rule.seriesId)}
								className={cn(FOCUS_RING, "truncate rounded-md font-heading text-[17px] leading-snug font-bold underline-offset-4 hover:underline")}
							>
								{series.title}
							</Link>
							<p className="text-[13.5px] text-foreground/80 tabular-nums">{nextText(row)}</p>
							<p className="mt-1.5 text-[14px] leading-relaxed text-pretty">{ruleText(effective(rule.prefs, base), mode, null, t)}</p>
							<p className="mt-1 line-clamp-2 text-[13px] leading-snug text-pretty text-muted-foreground">{lastText(row)}</p>
							{row.onBackup && (
								<div className="mt-1.5">
									<BackupNote mode={mode} rule={rule} />
								</div>
							)}
							<div className="mt-auto -ml-1 flex flex-wrap items-center gap-1 pt-2.5">
								<Button
									type="button"
									variant="outline"
									aria-label={t("rules.edit.title", { name: series.title })}
									onClick={(): void => onEdit(row)}
									className="h-8 rounded-full px-3.5 text-[13px]"
								>
									<PencilSimpleIcon aria-hidden weight="bold" className="size-3.5" />
									{t("rules.change")}
								</Button>
								<Button
									type="button"
									variant="ghost"
									onClick={(): void => onLog(row)}
									aria-label={`${t("rules.log.title")} ${series.title}`}
									className="h-8 rounded-full px-3.5 text-[13px]"
								>
									<ListMagnifyingGlassIcon aria-hidden weight="bold" className="size-3.5" />
									{t("rules.log.title")}
								</Button>
								<Menu.Root modal={false}>
									<Menu.Trigger
										aria-label={`${t("rules.moreActions")}: ${series.title}`}
										className={cn(
											FOCUS_RING,
											"ml-auto grid size-8 place-items-center rounded-full text-foreground/70 transition-colors hover:bg-foreground/8 hover:text-foreground",
										)}
									>
										<DotsThreeIcon aria-hidden weight="bold" className="size-5" />
									</Menu.Trigger>
									<Menu.Portal>
										<Menu.Positioner align="end" sideOffset={6} className="z-50 outline-none">
											<Menu.Popup className={MENU_POPUP}>
												<MenuItem icon={rule.enabled ? PauseIcon : PlayIcon} onClick={(): void => onRest(row, rule.enabled)}>
													{t(rule.enabled ? "rules.rest" : "rules.wake")}
												</MenuItem>
												<MenuRule />
												<MenuItem icon={XIcon} onClick={(): void => onUnfollow(row)}>
													{t("rules.unfollow")}
												</MenuItem>
											</Menu.Popup>
										</Menu.Positioner>
									</Menu.Portal>
								</Menu.Root>
							</div>
						</div>
					</li>
				);
			})}
		</ul>
	);
}
