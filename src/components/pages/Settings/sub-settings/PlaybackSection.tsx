import ExternalPlayerGroup from "../parts/ExternalPlayerGroup.tsx";
import OwnPlayerGroup from "../parts/OwnPlayerGroup.tsx";
import MediaKeysGroup from "../parts/MediaKeysGroup.tsx";
import AutoPlayGroup from "../parts/AutoPlayGroup.tsx";
import SubtitleGroup from "../parts/SubtitleGroup.tsx";
import SettingSection from "../parts/SettingSection.tsx";

import type { ReactNode } from "react";

type PlaybackSectionProps = {
	title: string;
	mark: string;
};

/**
 * Settings → Playback. The program episodes open in, when one counts as watched (M08), Enten's own player (M18), how its subtitles look (F44), and media keys (F99).
 *
 * @example
 * ```tsx
 * <PlaybackSection title="Playback" mark="再生" />
 * ```
 */
export default function PlaybackSection({ title, mark }: PlaybackSectionProps): ReactNode {
	return (
		<SettingSection title={title} mark={mark}>
			<ExternalPlayerGroup />
			<OwnPlayerGroup />
			<AutoPlayGroup />
			<SubtitleGroup />
			<MediaKeysGroup />
		</SettingSection>
	);
}
