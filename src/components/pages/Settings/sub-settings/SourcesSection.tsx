import Button from "@/components/ui/animated/form/button/index.tsx";
import { useNavigate } from "react-router";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { ReactNode } from "react";

import SettingSection from "../parts/SettingSection.tsx";
import SettingRow from "@/components/ui/settings/SettingRow.tsx";

type SourcesSectionProps = {
	title: string;
	mark: string;
};

/**
 * Links to Sources (and later Sync). Settings themselves live on those screens.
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
		</SettingSection>
	);
}
