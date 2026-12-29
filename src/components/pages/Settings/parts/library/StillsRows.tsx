import SwitchRow from "@/components/ui/settings/SwitchRow.tsx";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { ReactNode } from "react";

/**
 * Pictures out of the videos (D-93): on the episodes of a series, blurred or not, and along the bar of the player. Only anime has them.
 *
 * @example
 * ```tsx
 * <StillsRows />
 * ```
 */
export default function StillsRows(): ReactNode {
	// Hooks
	const t = useT();
	const { value: library, ready, patch } = useSettingsSlice("library");

	return (
		<>
			<SwitchRow
				disabled={!ready}
				checked={library.stills}
				title={t("settings.stills.title")}
				hint={t("settings.stills.hint")}
				onChange={(stills): void => patch({ stills })}
			/>
			<SwitchRow
				checked={library.blurStills}
				disabled={!ready || !library.stills}
				title={t("settings.stills.blur")}
				hint={t("settings.stills.blurHint")}
				onChange={(blurStills): void => patch({ blurStills })}
			/>
			<SwitchRow
				disabled={!ready}
				checked={library.seekPreviews}
				title={t("settings.stills.seek")}
				hint={t("settings.stills.seekHint")}
				onChange={(seekPreviews): void => patch({ seekPreviews })}
			/>
		</>
	);
}
