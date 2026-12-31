import Button from "@/components/ui/animated/form/button/index.tsx";
import { useNavigate } from "react-router";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { ReactNode } from "react";

import SearchGroup from "../parts/SearchGroup.tsx";
import TrackersGroup from "../parts/trackers/TrackersGroup.tsx";
import SettingSection from "../parts/SettingSection.tsx";
import SettingRow from "@/components/ui/settings/SettingRow.tsx";
import SettingGroupTitle from "@/components/ui/settings/SettingGroupTitle.tsx";
import SourceSettingRows from "@/components/ui/settings/SourceSettingRows.tsx";

type SourcesSectionProps = {
	title: string;
	mark: string;
};

/**
 * Links to Sources (and later Sync), who tells Enten about series, what the Search page shows, then the six `sources.*` keys under *Also on the Sources page*: the same rows as that page's gear sheet.
 *
 * @example
 * ```tsx
 * <SourcesSection title="Sources & sync" mark="源" />
 * ```
 */
export default function SourcesSection({ title, mark }: SourcesSectionProps): ReactNode {
	// Hooks
	const t = useT();
	const navigate = useNavigate();

	return (
		<SettingSection title={title} mark={mark}>
			<SettingRow title={t("settings.sources.sources")} hint={t("settings.sources.sourcesHint")}>
				<Button type="button" variant="outline" size="sm" className="rounded-full" onClick={(): void => void navigate("/Sources")}>
					{t("settings.sources.open")}
				</Button>
			</SettingRow>
			{/* ponytail: Sync route lands with F13; keep the row so the nav shape matches the spec. */}
			<SettingRow title={t("settings.sources.sync")} hint={t("settings.sources.syncHint")}>
				<Button type="button" variant="outline" size="sm" className="rounded-full" disabled>
					{t("settings.sources.soon")}
				</Button>
			</SettingRow>
			<TrackersGroup />
			<SearchGroup />
			<SettingGroupTitle>{t("settings.sources.alsoOnPage")}</SettingGroupTitle>
			<SourceSettingRows show={["searchMode", "timeout", "checkEvery", "lang", "rate", "autoUpdate"]} />
		</SettingSection>
	);
}
