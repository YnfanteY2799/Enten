import { Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import Switch from "@/components/ui/animated/form/switch/index.tsx";
import NumberStepper from "@/components/pages/Settings/parts/NumberStepper.tsx";
import SettingGroupTitle from "@/components/pages/Settings/parts/SettingGroupTitle.tsx";
import SettingRow from "@/components/pages/Settings/parts/SettingRow.tsx";
import { useSettingsSlice, type SeedAction, type StalledAction } from "@/components/pages/Settings/utils/netSettings.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useEffect, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import Button from "@/components/ui/animated/form/button/index.tsx";

const SEED_ACTION_OPTIONS: Array<{ value: SeedAction; labelKey: string }> = [
	{ value: "pause", labelKey: "settings.downloads.seedAction.pause" },
	{ value: "remove", labelKey: "settings.downloads.seedAction.remove" },
];

const STALLED_ACTION_OPTIONS: Array<{ value: StalledAction; labelKey: string }> = [
	{ value: "offer", labelKey: "settings.downloads.stalledAction.offer" },
	{ value: "auto", labelKey: "settings.downloads.stalledAction.auto" },
	{ value: "off", labelKey: "settings.downloads.stalledAction.off" },
];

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
	const [, setSearchParams] = useSearchParams();
	const { value: downloads, ready: downloadsReady, patch: patchDownloads } = useSettingsSlice("downloads");
	const { value: storage, ready: storageReady, patch: patchStorage } = useSettingsSlice("storage");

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
						<SettingRow title={t("downloads.settings.maxActive")} hint={t("downloads.settings.maxActiveHint")}>
							<NumberStepper
								min={1}
								max={99}
								step={1}
								disabled={!downloadsReady}
								value={downloads.maxActive}
								ariaLabel={t("downloads.settings.maxActive")}
								onChange={(maxActive): void => patchDownloads({ maxActive })}
							/>
						</SettingRow>
					</section>
					<section id="dl-settings-seeding">
						<SettingGroupTitle>{t("downloads.settings.group.seeding")}</SettingGroupTitle>
						<SettingRow title={t("settings.downloads.seedRatio")} hint={t("settings.downloads.seedRatioHint")}>
							<NumberStepper
								min={0}
								max={20}
								step={0.25}
								disabled={!downloadsReady}
								value={downloads.seedRatio}
								ariaLabel={t("settings.downloads.seedRatio")}
								onChange={(seedRatio): void => patchDownloads({ seedRatio })}
							/>
						</SettingRow>
						<SettingRow title={t("settings.downloads.seedHours")} hint={t("settings.downloads.seedHoursHint")}>
							<NumberStepper
								min={0}
								unit="h"
								step={1}
								max={8760}
								disabled={!downloadsReady}
								value={downloads.seedHours}
								ariaLabel={t("settings.downloads.seedHours")}
								onChange={(seedHours): void => patchDownloads({ seedHours })}
							/>
						</SettingRow>
						<SettingRow title={t("settings.downloads.stopWhenDone")} hint={t("settings.downloads.stopWhenDoneHint")}>
							<Switch
								disabled={!downloadsReady}
								checked={downloads.stopWhenDone}
								ariaLabel={t("settings.downloads.stopWhenDone")}
								onCheckedChange={(next): void => patchDownloads({ stopWhenDone: next })}
							/>
						</SettingRow>
						<SettingRow title={t("settings.downloads.seedAction")} hint={t("settings.downloads.seedActionHint")}>
							<Segmented
								aria-label={t("settings.downloads.seedAction")}
								value={downloads.seedAction}
								disabled={!downloadsReady}
								onValueChange={(next): void => patchDownloads({ seedAction: next })}
								options={SEED_ACTION_OPTIONS.map(({ value, labelKey }) => ({ value, label: t(labelKey) }))}
							/>
						</SettingRow>
						<SettingRow title={t("settings.downloads.seedPrivate")} hint={t("settings.downloads.seedPrivateHint")}>
							<Switch
								disabled={!downloadsReady}
								checked={downloads.seedPrivate}
								ariaLabel={t("settings.downloads.seedPrivate")}
								onCheckedChange={(next): void => patchDownloads({ seedPrivate: next })}
							/>
						</SettingRow>
					</section>
					<section id="dl-settings-stalled">
						<SettingGroupTitle>{t("settings.downloads.group.stalled")}</SettingGroupTitle>
						<SettingRow title={t("settings.downloads.stalledAfter")} hint={t("settings.downloads.stalledAfterHint")}>
							<NumberStepper
								min={5}
								max={720}
								step={5}
								unit="min"
								disabled={!downloadsReady}
								value={downloads.stalledAfterMin}
								ariaLabel={t("settings.downloads.stalledAfter")}
								onChange={(stalledAfterMin): void => patchDownloads({ stalledAfterMin })}
							/>
						</SettingRow>
						<SettingRow title={t("settings.downloads.stalledAction")} hint={t("settings.downloads.stalledActionHint")}>
							<Segmented
								aria-label={t("settings.downloads.stalledAction")}
								value={downloads.stalledAction}
								disabled={!downloadsReady}
								onValueChange={(next): void => patchDownloads({ stalledAction: next })}
								options={STALLED_ACTION_OPTIONS.map(({ value, labelKey }) => ({ value, label: t(labelKey) }))}
							/>
						</SettingRow>
					</section>
					<section id="dl-settings-disk">
						<SettingGroupTitle>{t("downloads.settings.group.disk")}</SettingGroupTitle>
						<SettingRow title={t("settings.downloads.reserveGb")} hint={t("settings.downloads.reserveGbHint")}>
							<NumberStepper
								ariaLabel={t("settings.downloads.reserveGb")}
								unit="GB"
								disabled={!storageReady}
								min={5}
								max={500}
								step={5}
								value={storage.reserveGb}
								onChange={(reserveGb): void => patchStorage({ reserveGb })}
							/>
						</SettingRow>
						<SettingRow title={t("settings.downloads.alertBelowGb")} hint={t("settings.downloads.alertBelowGbHint")}>
							<NumberStepper
								ariaLabel={t("settings.downloads.alertBelowGb")}
								unit="GB"
								disabled={!storageReady}
								min={1}
								max={500}
								step={1}
								value={storage.alertBelowGb}
								onChange={(alertBelowGb): void => patchStorage({ alertBelowGb })}
							/>
						</SettingRow>
						<SettingRow title={t("settings.downloads.pauseWhenLow")} hint={t("settings.downloads.pauseWhenLowHint")}>
							<Switch
								disabled={!storageReady}
								checked={storage.pauseWhenLow}
								ariaLabel={t("settings.downloads.pauseWhenLow")}
								onCheckedChange={(next): void => patchStorage({ pauseWhenLow: next })}
							/>
						</SettingRow>
						<SettingRow title={t("settings.downloads.preflight")} hint={t("settings.downloads.preflightHint")}>
							<Switch
								disabled={!storageReady}
								checked={storage.preflight}
								ariaLabel={t("settings.downloads.preflight")}
								onCheckedChange={(next): void => patchStorage({ preflight: next })}
							/>
						</SettingRow>
					</section>
					<section id="dl-settings-import">
						<SettingGroupTitle>{t("downloads.settings.group.import")}</SettingGroupTitle>
						<SettingRow title={t("downloads.qb.fromApp")} hint={t("downloads.qb.fromAppHint")}>
							<Button
								type="button"
								variant="outline"
								size="sm"
								className="rounded-full"
								onClick={(): void => {
									setSearchParams(
										(prev) => {
											const params = new URLSearchParams(prev);
											params.delete("settings");
											params.delete("group");
											params.set("qb", "1");
											return params;
										},
										{ replace: true },
									);
								}}
							>
								{t("downloads.qb.fromAppAction")}
							</Button>
						</SettingRow>
					</section>
					<section id="dl-settings-connection">
						<SettingGroupTitle>{t("downloads.settings.group.connection")}</SettingGroupTitle>
						<SettingRow title={t("settings.network.vpn.killSwitch")} hint={t("settings.network.vpn.killSwitchHint")}>
							<Switch
								disabled={!downloadsReady}
								checked={downloads.killSwitch}
								ariaLabel={t("settings.network.vpn.killSwitch")}
								onCheckedChange={(next): void => patchDownloads({ killSwitch: next })}
							/>
						</SettingRow>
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
