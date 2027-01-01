import { Content, Description, Dialog, Footer, Header, Title, Close } from "@/components/ui/animated/overlay/dialog/index.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import FormError from "@/components/ui/FormError.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { reasonsOf } from "./utils/reasons.ts";
import { heldWhy } from "./utils/held.ts";

import type { SafetyReport } from "@/api/Safety/index.ts";
import type { ReactNode } from "react";

type GetConfirmDialogProps = {
	/** The torrent waiting for an answer. The dialog is open while there is one. */
	pending: { name: string; report: SafetyReport } | null;
	/** Shown in place of the torrent's own name. */
	title?: string;
	busy: boolean;
	error: string | null;
	onConfirm: () => void;
	onCancel: () => void;
};

/** How many warnings and files left out, and in words what is wrong with which file. `adds`: some of it can still be added. */
function ReportLines({ report, adds }: { report: SafetyReport; adds: boolean }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const reasons = reasonsOf(report);
	const warnings = report.warnings.length;
	const deselected = report.files.filter((file) => !file.selected || file.decision === "deselect" || file.decision === "block").length;

	return (
		<>
			{warnings > 0 && <p className="text-[13px] text-amber-700 dark:text-amber-200/90">{t("search.get.warnings", { count: warnings })}</p>}
			{deselected > 0 && adds && <p className="text-[13px] text-muted-foreground">{t("search.get.deselected", { count: deselected })}</p>}
			{reasons.length > 0 && (
				<ul className="m-0 flex max-h-56 list-none flex-col gap-2.5 overflow-y-auto p-0 [scrollbar-width:thin]">
					{reasons.map(({ key, files: [first, ...rest] }) => (
						<li key={key} className="text-[13.5px] leading-relaxed">
							{t(`search.get.why.${key}`, { mode: report.mode, why: heldWhy(report.heldBefore?.reason ?? "other", t) })}
							{first !== undefined && (
								<span className="block text-[12.5px] break-all text-muted-foreground">
									{rest.length > 0 ? t("search.get.why.more", { name: first, count: rest.length }) : first}
								</span>
							)}
						</li>
					))}
				</ul>
			)}
		</>
	);
}

/**
 * Safety confirm before `torrent_add`: how many warnings and files left out, and in words what is wrong with which file.
 *
 * @example
 * ```tsx
 * <GetConfirmDialog pending={add.pending} busy={add.busy} error={add.confirmError} onConfirm={add.confirm} onCancel={add.cancelPending} />
 * ```
 */
export default function GetConfirmDialog(props: GetConfirmDialogProps): ReactNode {
	// Props
	const { pending, title = pending?.name, busy, error, onConfirm, onCancel } = props;

	// Hooks
	const t = useT();

	// Constants
	const open = pending !== null;
	const report = pending?.report ?? null;
	const blocked = report?.blocked === true;
	// With every file kept out there is nothing to add.
	const empty = report !== null && report.files.length > 0 && report.files.every((file) => !file.selected);

	// Functions
	function onOpenChange(next: boolean): void {
		if (!next) onCancel();
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content open={open} onOpenChange={onOpenChange} position="center" size="lg" showCloseButton dismissible backdrop="blur" className="flex flex-col gap-6">
				<Header className="gap-0">
					<Title className="font-heading text-[24px] leading-tight font-bold tracking-tight">{t("search.get.title")}</Title>
					<Description className="mt-3 w-full text-[15px] leading-relaxed text-muted-foreground">{t("search.get.body")}</Description>
				</Header>
				<div className="flex flex-col gap-3">
					<p className="truncate text-[14.5px] font-medium text-foreground">{title}</p>
					{(blocked || empty) && <FormError className="text-[13px]">{t(empty ? "search.get.nothing" : "search.get.blocked")}</FormError>}
					{report && <ReportLines report={report} adds={!blocked && !empty} />}
					<FormError>{error}</FormError>
				</div>
				<Footer className="items-center justify-between gap-3">
					<Close
						render={
							<Button type="button" variant="ghost" className="rounded-full px-3" disabled={busy}>
								{t("search.get.cancel")}
							</Button>
						}
					/>
					<Button type="button" size="lg" disabled={busy || blocked || empty || report === null} className="h-11 rounded-full px-6" onClick={onConfirm}>
						{t("search.get.confirm")}
					</Button>
				</Footer>
			</Content>
		</Dialog>
	);
}
