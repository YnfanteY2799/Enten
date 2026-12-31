import DownloadSettingRows from "@/components/ui/settings/DownloadSettingRows.tsx";
import SettingGroupTitle from "@/components/ui/settings/SettingGroupTitle.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import SettingRow from "@/components/ui/settings/SettingRow.tsx";
import SettingSection from "../parts/SettingSection.tsx";
import GamingIdleGroup from "../parts/GamingIdleGroup.tsx";
import FollowingGroup from "../parts/FollowingGroup.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useNavigate } from "react-router";

import type { ReactNode } from "react";

type DownloadsSectionProps = { title: string; mark: string };

/**
 * Downloads (M04b slice): the queue order, per-download limits, what a followed series does by itself and Sharing rules on `downloads.*`, Gaming mode and idle on `bandwidth.*`,
 * direct downloads on `directSources.*`, Disk guard on `storage.*` and the finished notification on `notifications.*`.
 * Folders and the weekly schedule are not here yet.
 *
 * @example
 * ```tsx
 * <DownloadsSection title="Downloads" mark="取得" />
 * ```
 */
export default function DownloadsSection({ title, mark }: DownloadsSectionProps): ReactNode {
	// Hooks
	const t = useT();
	const navigate = useNavigate();

	return (
		<SettingSection title={title} mark={mark}>
			<SettingGroupTitle>{t("settings.downloads.group.queue")}</SettingGroupTitle>
			<DownloadSettingRows show={["queueOrder", "getFrom", "perTransferLimits"]} />

			<FollowingGroup />

			<GamingIdleGroup />

			<SettingGroupTitle>{t("settings.downloads.group.sharing")}</SettingGroupTitle>
			<DownloadSettingRows show={["shareWhenDone", "seedRatio", "seedHours", "seedAction", "seedPrivate"]} />

			<SettingGroupTitle>{t("settings.downloads.group.stalled")}</SettingGroupTitle>
			<DownloadSettingRows show={["stalledAfter", "stalledAction"]} />

			<SettingGroupTitle>{t("settings.downloads.group.direct")}</SettingGroupTitle>
			<DownloadSettingRows show={["directParallel", "directPerHost"]} />

			<SettingGroupTitle>{t("settings.downloads.group.disk")}</SettingGroupTitle>
			<DownloadSettingRows show={["reserveGb", "preflight", "alertBelowGb", "pauseWhenLow"]} />

			<SettingGroupTitle>{t("settings.downloads.group.finished")}</SettingGroupTitle>
			<DownloadSettingRows show={["notifyFinished"]} />

			<SettingGroupTitle>{t("settings.downloads.group.import")}</SettingGroupTitle>

			<SettingRow title={t("downloads.qb.fromApp")} hint={t("downloads.qb.fromAppHint")}>
				<Button type="button" variant="outline" size="sm" className="rounded-full" onClick={(): void => void navigate("/Downloads?qb=1")}>
					{t("downloads.qb.fromAppAction")}
				</Button>
			</SettingRow>
		</SettingSection>
	);
}
