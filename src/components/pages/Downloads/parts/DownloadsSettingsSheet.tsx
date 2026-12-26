import { Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import DownloadSettingRows from "@/components/ui/settings/DownloadSettingRows.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import SettingRow from "@/components/ui/settings/SettingRow.tsx";
import StepperRow from "@/components/ui/settings/StepperRow.tsx";
import SwitchRow from "@/components/ui/settings/SwitchRow.tsx";
import useUndoableSlice from "@/utils/hooks/useUndoableSlice.ts";
import { useLayout } from "@/utils/hooks/useLayout.ts";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { quarantineFolder } from "@/api/Safety/index.ts";
import revealFiles from "../utils/revealFiles.ts";
import DownloadsControls from "./DownloadsControls.tsx";
import { useEffect, type ReactNode } from "react";
import { Link } from "react-router";

type DownloadsSettingsSheetProps = {
	/** A small window: the page shows the compact bar, so the speed controls open the sheet. */
	compact: boolean;
	open: boolean;
	group: string | null;
	onOpenChange: (open: boolean) => void;
};

type SheetGroupProps = { id: string; title: string; summary: string; children: ReactNode };

/** One kind of setting: a heading, one sentence on what it is for, and its rows on a card of their own. */
function SheetGroup({ id, title, summary, children }: SheetGroupProps): ReactNode {
	return (
		<section id={`dl-settings-${id}`} aria-labelledby={`dl-settings-${id}-title`} className="scroll-mt-2">
			<h3 id={`dl-settings-${id}-title`} className="px-1 font-heading text-[16px] leading-snug font-bold tracking-tight">
				{title}
			</h3>
			<p className="mt-0.5 mb-2.5 px-1 text-[12.5px] leading-snug text-muted-foreground">{summary}</p>
			<div className="rounded-2xl border border-border/70 bg-card/60 px-4.5">{children}</div>
		</section>
	);
}

/** The small round button of a row that opens something. */
const ROW_BUTTON = "h-8.5 rounded-full bg-transparent px-4 text-[13px]";

/**
 * Right sheet for the download settings you reach while something is arriving.
 * Same keys as Settings → Downloads and Settings → Network. Here each change shows an undo toast (F82). `#/Downloads?settings=1&group=` scrolls that
 * group into view: speed (small windows only), transfers, seeding, stalled, direct, disk, safety, finished, connection or import.
 * Below 1024 px the dialog is a bottom sheet; its content is longer than the window, so it fills the height and scrolls inside.
 *
 * Trap: `maxActive` is clamped to 1–99 here. The backend only requires ≥ 1. Where finished files go, and the unfinished-files folder, wait
 * for library filing (M08): until then everything stays in Enten's own folder.
 *
 * @example
 * ```tsx
 * <DownloadsSettingsSheet open={settingsOpen} group={settingsGroup} onOpenChange={setSettingsOpen} />
 * ```
 */
export default function DownloadsSettingsSheet({ compact, open, group, onOpenChange }: DownloadsSettingsSheetProps): ReactNode {
	// Hooks
	const t = useT();
	const { mode } = useLayout();
	const [, patchParams] = useUrlParams();
	const { value: downloads, ready, patch } = useUndoableSlice("downloads", true);

	// Functions
	async function openQuarantine(): Promise<void> {
		const path = await quarantineFolder().catch(() => null);
		await revealFiles(path, t("downloads.settings.quarantineMissing"));
	}

	function handleRowSwitch(autoPriorityNext: boolean): void {
		patch({ autoPriorityNext }, { name: t("downloads.boost.toggle"), value: t(autoPriorityNext ? "undo.on" : "undo.off") });
	}

	function handleStepperRowChange(maxActive: number): void {
		patch({ maxActive }, { name: t("downloads.settings.maxActive"), value: String(maxActive) });
	}

	// Effects — after the dialog's own focus, which lands on a button far down. Without a group the sheet starts at its top.
	useEffect(() => {
		if (!open) return;
		const timer = window.setTimeout(() => {
			const node = document.getElementById(`dl-settings-${group ?? (compact ? "speed" : "transfers")}`);
			const target = node?.querySelector<HTMLElement>("button, input, [role='switch']");
			(target ?? node)?.focus();
		}, 50);
		return (): void => window.clearTimeout(timer);
	}, [open, group, compact]);

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content
				size="lg"
				open={open}
				dismissible
				backdrop="blur"
				showCloseButton
				position="right"
				onOpenChange={onOpenChange}
				className="flex max-h-dvh flex-col"
			>
				<Header>
					<Title className="font-heading text-[24px] leading-tight font-bold tracking-tight">{t("downloads.settings.title")}</Title>
					<Description className="mt-2 text-[13.5px] text-muted-foreground">{t("downloads.settings.body")}</Description>
				</Header>
				<div className="-mx-2 mt-4 flex min-h-0 flex-1 flex-col gap-8 overflow-y-auto px-2 pt-2 pb-6">
					{compact && (
						<SheetGroup id="speed" title={t("downloads.settings.group.speed")} summary={t("downloads.settings.summary.speed")}>
							<DownloadsControls layout="sheet" />
						</SheetGroup>
					)}
					<SheetGroup id="transfers" title={t("downloads.settings.group.transfers")} summary={t("downloads.settings.summary.transfers")}>
						<StepperRow
							min={1}
							max={99}
							step={1}
							disabled={!ready}
							value={downloads.maxActive}
							onChange={handleStepperRowChange}
							title={t("downloads.settings.maxActive")}
							hint={t("downloads.settings.maxActiveHint")}
						/>
						<DownloadSettingRows undoable show={["queueOrder"]} />
						<SwitchRow
							disabled={!ready}
							onChange={handleRowSwitch}
							title={t("downloads.boost.toggle")}
							checked={downloads.autoPriorityNext}
							hint={t(`downloads.boost.hint.${mode}`)}
						/>
						<DownloadSettingRows undoable show={["perTransferLimits"]} />
					</SheetGroup>
					<SheetGroup id="seeding" title={t("downloads.settings.group.seeding")} summary={t("downloads.settings.summary.seeding")}>
						<DownloadSettingRows undoable show={["shareWhenDone", "seedRatio", "seedHours", "seedAction", "seedPrivate"]} />
					</SheetGroup>
					<SheetGroup id="stalled" title={t("settings.downloads.group.stalled")} summary={t("downloads.settings.summary.stalled")}>
						<DownloadSettingRows undoable show={["stalledAfter", "stalledAction"]} />
					</SheetGroup>
					<SheetGroup id="direct" title={t("settings.downloads.group.direct")} summary={t("downloads.settings.summary.direct")}>
						<DownloadSettingRows undoable show={["directParallel", "directPerHost"]} />
					</SheetGroup>
					<SheetGroup id="disk" title={t("downloads.settings.group.disk")} summary={t("downloads.settings.summary.disk")}>
						<DownloadSettingRows undoable show={["reserveGb", "alertBelowGb", "pauseWhenLow", "preflight"]} />
					</SheetGroup>
					<SheetGroup id="safety" title={t("downloads.settings.group.safety")} summary={t("downloads.settings.summary.safety")}>
						<DownloadSettingRows undoable show={["safetyLevel"]} />
						<SettingRow title={t("downloads.settings.quarantine")} hint={t("downloads.settings.quarantineHint")}>
							<Button type="button" variant="outline" className={ROW_BUTTON} onClick={(): void => void openQuarantine()}>
								{t("downloads.settings.quarantineOpen")}
							</Button>
						</SettingRow>
					</SheetGroup>
					<SheetGroup id="finished" title={t("downloads.settings.group.finished")} summary={t("downloads.settings.summary.finished")}>
						<DownloadSettingRows undoable show={["notifyFinished"]} />
					</SheetGroup>
					<SheetGroup id="connection" title={t("downloads.settings.group.connection")} summary={t("downloads.settings.summary.connection")}>
						<DownloadSettingRows undoable show={["port", "upnp", "dht", "maxPeers", "bindInterface", "killSwitch"]} />
						<SettingRow title={t("downloads.settings.moreNetwork")} hint={t("downloads.settings.moreNetworkHint")}>
							<Link to="/Settings?g=network" className="text-[13px] font-medium text-primary underline-offset-4 hover:underline">
								{t("downloads.settings.moreNetworkAction")}
							</Link>
						</SettingRow>
					</SheetGroup>
					<SheetGroup id="import" title={t("downloads.settings.group.import")} summary={t("downloads.settings.summary.import")}>
						<SettingRow title={t("downloads.qb.fromApp")} hint={t("downloads.qb.fromAppHint")}>
							<Button type="button" variant="outline" className={ROW_BUTTON} onClick={(): void => patchParams({ settings: null, group: null, qb: "1" })}>
								{t("downloads.qb.fromAppAction")}
							</Button>
						</SettingRow>
					</SheetGroup>
				</div>
				<Footer>
					<Link to="/Settings?g=downloads" className="text-[13px] font-medium text-primary underline-offset-4 hover:underline">
						{t("downloads.settings.all")}
					</Link>
				</Footer>
			</Content>
		</Dialog>
	);
}
