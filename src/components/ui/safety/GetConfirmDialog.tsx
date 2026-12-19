import { Content, Description, Dialog, Footer, Header, Title, Close } from "@/components/ui/animated/overlay/dialog/index.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { SafetyReport } from "@/api/Safety/index.ts";
import type { ReactNode } from "react";

type GetConfirmDialogProps = {
	open: boolean;
	title: string;
	busy: boolean;
	error: string | null;
	onConfirm: () => void;
	report: SafetyReport | null;
	onOpenChange: (open: boolean) => void;
};

/**
 * Safety confirm before `torrent_add`. Shows warnings / deselected counts.
 *
 * @example
 * ```tsx
 * <GetConfirmDialog open={!!pending} title={name} report={report} … />
 * ```
 */
export default function GetConfirmDialog(props: GetConfirmDialogProps): ReactNode {
	// Props
	const { open, title, report, busy, error, onOpenChange, onConfirm } = props;

	// Hooks
	const t = useT();

	// Constants
	const deselected = report?.files.filter((file) => !file.selected || file.decision === "deselect" || file.decision === "block").length ?? 0;
	const warnings = report?.warnings.length ?? 0;
	const blocked = report?.blocked === true;

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content open={open} onOpenChange={onOpenChange} position="center" size="lg" showCloseButton dismissible backdrop="blur" className="flex flex-col gap-6">
				<Header className="gap-0">
					<Title className="font-heading text-[24px] leading-tight font-bold tracking-tight">{t("search.get.title")}</Title>
					<Description className="mt-3 w-full text-[15px] leading-relaxed text-muted-foreground">{t("search.get.body")}</Description>
				</Header>
				<div className="flex flex-col gap-3">
					<p className="truncate text-[14.5px] font-medium text-foreground">{title}</p>
					{blocked && (
						<p role="alert" className="text-[13px] text-destructive">
							{t("search.get.blocked")}
						</p>
					)}
					{warnings > 0 && <p className="text-[13px] text-amber-700 dark:text-amber-200/90">{t("search.get.warnings", { count: warnings })}</p>}
					{deselected > 0 && !blocked && <p className="text-[13px] text-muted-foreground">{t("search.get.deselected", { count: deselected })}</p>}
					{report && report.warnings.length > 0 && (
						<ul className="list-inside list-disc text-[12.5px] leading-relaxed text-muted-foreground">
							{report.warnings.slice(0, 4).map((warning) => (
								<li key={warning}>{warning}</li>
							))}
						</ul>
					)}
					{error && (
						<p role="alert" className="text-[12.5px] text-destructive">
							{error}
						</p>
					)}
				</div>
				<Footer className="items-center justify-between gap-3">
					<Close
						render={
							<Button type="button" variant="ghost" className="rounded-full px-3" disabled={busy}>
								{t("search.get.cancel")}
							</Button>
						}
					/>
					<Button type="button" size="lg" disabled={busy || blocked || report === null} className="h-11 rounded-full px-6" onClick={onConfirm}>
						{t("search.get.confirm")}
					</Button>
				</Footer>
			</Content>
		</Dialog>
	);
}
