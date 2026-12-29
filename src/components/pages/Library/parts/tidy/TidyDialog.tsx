import { Close, Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import useTidy, { AS_THEY_CAME } from "../../utils/useTidy.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { Link, useLocation } from "react-router";
import FormError from "@/components/ui/FormError.tsx";
import TidyGroup from "./TidyGroup.tsx";

import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type TidyBodyProps = { mode: Mode; seriesIds: ReadonlyArray<number> | null; onClose: () => void };

const LINK = `${FOCUS_RING} rounded-sm font-medium text-foreground underline decoration-foreground/40 underline-offset-4 hover:decoration-primary`;

function TidyBody({ mode, seriesIds, onClose }: TidyBodyProps): ReactNode {
	// Hooks
	const { t, intl } = useIntl();
	const { pathname } = useLocation();
	const { groups, flipped, count, theirs, last, busy, loading, problem, all, tick, tickAll, rename, undo } = useTidy(mode, seriesIds, onClose);

	// Constants
	const none = groups.length === 0;
	const when = last && intl.formatDate(last.at, { dateStyle: "medium", timeStyle: "short" });

	return (
		<>
			<Header className="shrink-0 gap-0">
				<Title className="font-heading text-[24px] leading-tight font-bold tracking-tight">{t("library.tidy.title")}</Title>
				<Description className="mt-2 pb-4 text-[14px] leading-relaxed text-pretty text-muted-foreground">
					{t(none ? "library.tidy.about" : "library.tidy.body")} {theirs && t("library.tidy.theirs")}{" "}
					{pathname !== "/Settings" && (
						<Link to="/Settings?g=library" className={LINK}>
							{t("library.tidy.templates")}
						</Link>
					)}
				</Description>
			</Header>
			{last && (
				<div data-tidy-last className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border/60 px-3 py-2.5">
					<p className="min-w-0 text-[13px] text-pretty tabular-nums">{t("library.tidy.last", { count: last.files, mode: last.mode, when })}</p>
					<Button
						type="button"
						data-tidy-undo
						variant="outline"
						disabled={busy}
						onClick={(): void => void undo()}
						className="h-8 rounded-full px-4 text-[13px]"
					>
						{t("library.tidy.undo")}
					</Button>
				</div>
			)}
			<div className="min-h-0 flex-1 overflow-y-auto border-y border-border/60">
				{none && !problem && (
					<p role="status" className="px-3 py-6 text-[14px] text-muted-foreground">
						{t(loading ? "library.tidy.looking" : "library.tidy.empty")}
					</p>
				)}
				{groups.map((series) => (
					<TidyGroup
						busy={busy}
						onTick={tick}
						series={series}
						key={series.seriesId}
						alone={groups.length === 1}
						flipped={flipped.get(series.seriesId) ?? AS_THEY_CAME}
					/>
				))}
			</div>
			<FormError className="shrink-0 pt-3">{problem}</FormError>
			<Footer className="shrink-0 items-center justify-end gap-2">
				{groups.length > 1 && all !== null && (
					<button type="button" data-tick-everything disabled={busy} onClick={tickAll} className={`${LINK} mr-auto px-1 text-[13px] disabled:opacity-45`}>
						{t(all ? "library.tidy.nothing" : "library.tidy.everything")}
					</button>
				)}
				<Close
					render={
						<Button type="button" variant="ghost" className="h-9 rounded-full px-4 text-[13px]">
							{t("dialog.close")}
						</Button>
					}
				/>
				{!none && (
					<Button
						type="button"
						data-tidy-now
						disabled={busy || count === 0}
						onClick={(): void => void rename()}
						className="h-9 rounded-full px-5 text-[13px] tabular-nums"
					>
						{t("library.tidy.rename", { count })}
					</Button>
				)}
			</Footer>
		</>
	);
}

type TidyDialogProps = {
	mode: Mode;
	/** Only these series. `null`: the whole mode. */
	seriesIds?: ReadonlyArray<number> | null;
	open: boolean;
	onClose: () => void;
};

/**
 * *Tidy names* (D-88): files that are there get the names the templates make. It lists every old and new name first, and nothing changes before
 * *Rename*. The last one can be undone from here, also after a restart.
 *
 * @example
 * ```tsx
 * <TidyDialog mode="anime" seriesIds={[4]} open={open} onClose={() => setOpen(false)} />
 * ```
 */
export default function TidyDialog({ mode, seriesIds = null, open, onClose }: TidyDialogProps): ReactNode {
	// Functions
	function onOpenChange(next: boolean): void {
		if (!next) onClose();
	}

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
				{open && <TidyBody mode={mode} seriesIds={seriesIds} onClose={onClose} />}
			</Content>
		</Dialog>
	);
}
