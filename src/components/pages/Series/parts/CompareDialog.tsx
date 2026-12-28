import { Content, Description, Dialog, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import ReleaseAction, { MineButton } from "./ReleaseAction.tsx";
import { comparedRows } from "../utils/compared.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { unitLabel } from "../utils/words.ts";
import { CheckIcon } from "@phosphor-icons/react";

import type { Compared, Comparison } from "../utils/useComparison.ts";
import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { ReactNode } from "react";

type CompareDialogProps = { page: SeriesPageModel; comparison: Comparison };

const BADGE = "inline-flex w-fit shrink-0 items-center gap-1 rounded-full px-2 text-[10.5px] leading-5 font-bold tracking-wide uppercase";

/**
 * *Compare with the best release* (F164): what you have of the picked unit beside the best the sources list, up to three in a table. The row of
 * names over it says which ones are in.
 *
 * @example
 * ```tsx
 * <CompareDialog page={page} comparison={comparison} />
 * ```
 */
export default function CompareDialog({ page, comparison }: CompareDialogProps): ReactNode {
	const { detail, selected, releasesState } = page;
	const { open, setOpen, all, picked, toggle } = comparison;

	// Hooks
	const { t, intl } = useIntl();

	// Constants
	const { mode, series } = detail;
	const rows = comparedRows(mode, picked, { t, intl });
	const best = all.find((one) => one.best);
	const yours = all.filter((one) => one.file !== null);
	const shown = open && releasesState !== "off" && selected !== null;

	// Functions
	const short = ({ parsed, name }: Compared): string =>
		[parsed.group ?? name, parsed.resolution && `${parsed.resolution.replace(/p$/, "")}p`].filter(Boolean).join(" ");

	/** Whether there is anything better than what is here, or why there is no table. */
	function verdict(): string {
		if (releasesState === "asking") return t("series.releases.asking");
		if (releasesState === "failed") return t("series.releases.failed");
		if (all.length < 2 || !best) return t("series.compare.few");
		// The same group and quality is the same thing, whatever the size says.
		if (yours.some((one) => one === best || (one.parsed.group && short(one).toLowerCase() === short(best).toLowerCase()))) return t("series.compare.have");
		return t(yours.length > 0 ? "series.compare.better" : "series.compare.top", { name: short(best) });
	}

	return (
		<Dialog open={shown} onOpenChange={setOpen}>
			<Content
				size="3xl"
				open={shown}
				dismissible
				backdrop="blur"
				position="center"
				showCloseButton
				onOpenChange={setOpen}
				className="flex max-h-[88dvh] flex-col"
			>
				<Header className="shrink-0 pr-10">
					<Title className="font-heading text-[22px] leading-tight font-bold tracking-tight">
						{t("series.compare.title", { unit: selected ? unitLabel(selected, t) : series.title })}
					</Title>
					<Description role="status" className="mt-1 text-[14px] text-muted-foreground">
						{verdict()}
					</Description>
				</Header>
				{all.length >= 2 && (
					<div className="-mx-2 mt-4 min-h-0 flex-1 overflow-y-auto px-2 pb-2">
						<fieldset className="m-0 flex flex-wrap gap-1.5 border-0 p-0">
							<legend className="mb-2 text-[12.5px] text-muted-foreground">{t("series.compare.pick")}</legend>
							{all.map((one) => {
								const on = picked.includes(one);
								return (
									<button
										key={one.key}
										type="button"
										title={one.name}
										aria-pressed={on}
										onClick={(): void => toggle(one.key)}
										className={cn(
											FOCUS_RING,
											"inline-flex h-8 max-w-60 items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-medium transition-colors",
											on ? "border-foreground bg-foreground text-background" : "border-border text-foreground/80 hover:bg-foreground/5",
										)}
									>
										{one.file && <CheckIcon aria-label={t("series.releases.mine")} weight="bold" className="size-3 shrink-0" />}
										<span className="truncate">{short(one)}</span>
									</button>
								);
							})}
						</fieldset>
						{picked.length > 0 && (
							<div className="mt-4 overflow-x-auto">
								<table className="w-full border-separate border-spacing-0 text-left text-[14px]">
									<caption className="sr-only">{t("series.compare")}</caption>
									<thead>
										<tr>
											<td />
											{picked.map(({ key, name, parsed, file, best: top }) => (
												<th key={key} scope="col" className={cn("min-w-40 rounded-t-[18px] px-4 pt-3.5 pb-3 align-top font-normal", file && "bg-primary/10")}>
													<span className="flex flex-wrap items-center gap-1.5">
														{parsed.group && <span className="font-heading text-[17px] font-semibold">{parsed.group}</span>}
														{file && <span className={cn(BADGE, "bg-primary text-primary-foreground")}>{t("series.releases.mine")}</span>}
														{top && <span className={cn(BADGE, "bg-primary/15 text-primary")}>{t("series.releases.best")}</span>}
													</span>
													<span title={name} className="mt-1 line-clamp-2 text-[12.5px] leading-snug wrap-anywhere text-muted-foreground">
														{name}
													</span>
												</th>
											))}
										</tr>
									</thead>
									<tbody>
										{rows.map((row) => (
											<tr key={row.name}>
												<th scope="row" className="w-28 border-t border-border/50 py-2.5 pr-3 align-top font-normal text-muted-foreground">
													{t(`series.compare.${row.name}`)}
												</th>
												{picked.map((one) => (
													<td key={one.key} className={cn("border-t border-border/50 px-4 py-2.5 align-top", one.file && "bg-primary/10")}>
														{row.value(one) ?? "–"}
													</td>
												))}
											</tr>
										))}
										<tr>
											<td />
											{picked.map(({ key, name, release, file }) => (
												<td key={key} className={cn("rounded-b-[18px] border-t border-border/50 px-4 py-3.5", file && "bg-primary/10")}>
													{release ? (
														<ReleaseAction page={page} release={release} file={file ?? undefined} />
													) : (
														file && <MineButton page={page} name={name} file={file} />
													)}
												</td>
											))}
										</tr>
									</tbody>
								</table>
							</div>
						)}
					</div>
				)}
			</Content>
		</Dialog>
	);
}
