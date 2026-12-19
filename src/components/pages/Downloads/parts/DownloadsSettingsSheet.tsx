import { Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import DownloadSettingRows from "@/components/ui/settings/DownloadSettingRows.tsx";
import SettingGroupTitle from "@/components/ui/settings/SettingGroupTitle.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import SettingRow from "@/components/ui/settings/SettingRow.tsx";
import StepperRow from "@/components/ui/settings/StepperRow.tsx";
import SwitchRow from "@/components/ui/settings/SwitchRow.tsx";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useEffect, type ReactNode } from "react";
import { Link } from "react-router";

type DownloadsSettingsSheetProps = {
	open: boolean;
	group: string | null;
	onOpenChange: (open: boolean) => void;
};

/**
 * Right sheet for the download settings you reach while something is arriving.
 * Same keys as Settings → Downloads. `#/Downloads?settings=1&group=` scrolls that group into view.
 *
 * Trap: `maxActive` is clamped to 1–99 here. The backend only requires ≥ 1.
 *
 * @example
 * ```tsx
 * <DownloadsSettingsSheet open={settingsOpen} group={settingsGroup} onOpenChange={setSettingsOpen} />
 * ```
 */
export default function DownloadsSettingsSheet({ open, group, onOpenChange }: DownloadsSettingsSheetProps): ReactNode {
	// Hooks
	const t = useT();
	const [, patchParams] = useUrlParams();
	const { value: downloads, ready, patch } = useSettingsSlice("downloads");

	// Effects — after the dialog's own focus, so a deep-linked group stays in view.
	useEffect(() => {
		if (!open || !group) return;
		const timer = window.setTimeout(() => {
			const node = document.getElementById(`dl-settings-${group}`);
			const target = node?.querySelector<HTMLElement>("button, input, [role='switch']");
			(target ?? node)?.focus();
		}, 50);
		return (): void => window.clearTimeout(timer);
	}, [open, group]);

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
				<div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-1 pb-3">
					<section id="dl-settings-transfers">
						<SettingGroupTitle>{t("downloads.settings.group.transfers")}</SettingGroupTitle>
						<StepperRow
							min={1}
							max={99}
							step={1}
							disabled={!ready}
							value={downloads.maxActive}
							title={t("downloads.settings.maxActive")}
							hint={t("downloads.settings.maxActiveHint")}
							onChange={(maxActive): void => patch({ maxActive })}
						/>
					</section>
					<section id="dl-settings-seeding">
						<SettingGroupTitle>{t("downloads.settings.group.seeding")}</SettingGroupTitle>
						<DownloadSettingRows show={["seedRatio", "seedHours", "stopWhenDone", "seedAction", "seedPrivate"]} />
					</section>
					<section id="dl-settings-stalled">
						<SettingGroupTitle>{t("settings.downloads.group.stalled")}</SettingGroupTitle>
						<DownloadSettingRows show={["stalledAfter", "stalledAction"]} />
					</section>
					<section id="dl-settings-disk">
						<SettingGroupTitle>{t("downloads.settings.group.disk")}</SettingGroupTitle>
						<DownloadSettingRows show={["reserveGb", "alertBelowGb", "pauseWhenLow", "preflight"]} />
					</section>
					<section id="dl-settings-import">
						<SettingGroupTitle>{t("downloads.settings.group.import")}</SettingGroupTitle>
						<SettingRow title={t("downloads.qb.fromApp")} hint={t("downloads.qb.fromAppHint")}>
							<Button
								type="button"
								variant="outline"
								size="sm"
								className="rounded-full"
								onClick={(): void => patchParams({ settings: null, group: null, qb: "1" })}
							>
								{t("downloads.qb.fromAppAction")}
							</Button>
						</SettingRow>
					</section>
					<section id="dl-settings-connection">
						<SettingGroupTitle>{t("downloads.settings.group.connection")}</SettingGroupTitle>
						<SwitchRow
							disabled={!ready}
							checked={downloads.killSwitch}
							title={t("settings.network.vpn.killSwitch")}
							hint={t("settings.network.vpn.killSwitchHint")}
							onChange={(killSwitch): void => patch({ killSwitch })}
						/>
					</section>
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
