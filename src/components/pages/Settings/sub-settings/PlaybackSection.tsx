import { useT } from "@/utils/i18n/IntlProvider.tsx";

import MediaKeysGroup from "../parts/MediaKeysGroup.tsx";
import SettingSection from "../parts/SettingSection.tsx";

import type { ReactNode } from "react";

type PlaybackSectionProps = {
	title: string;
	mark: string;
};

/**
 * Settings → Playback. Media keys (F99) ship with M06c; external player / threshold land later.
 *
 * @example
 * ```tsx
 * <PlaybackSection title="Playback" mark="再生" />
 * ```
 */
export default function PlaybackSection({ title, mark }: PlaybackSectionProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<SettingSection title={title} mark={mark}>
			<MediaKeysGroup />
			<p className="py-3 text-[12.5px] leading-relaxed text-muted-foreground">{t("settings.playback.stub")}</p>
		</SettingSection>
	);
}
