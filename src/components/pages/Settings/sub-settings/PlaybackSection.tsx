import ExternalPlayerGroup from "../parts/ExternalPlayerGroup.tsx";
import MediaKeysGroup from "../parts/MediaKeysGroup.tsx";
import SettingSection from "../parts/SettingSection.tsx";

import type { ReactNode } from "react";

type PlaybackSectionProps = {
	title: string;
	mark: string;
};

/**
 * Settings → Playback. The program episodes open in, when one counts as watched (M08), and media keys (F99).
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
			<MediaKeysGroup />
		</SettingSection>
	);
}
