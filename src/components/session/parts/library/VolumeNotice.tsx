import useTauriEvent from "@/utils/hooks/useTauriEvent.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";

import type { LibraryChanged } from "@/api/Library/index.ts";

/**
 * Says when a volume arrived and the loose chapters it has inside went to the recycle bin (*Prefer volumes*, D-88). It draws nothing itself.
 *
 * @example
 * ```tsx
 * <VolumeNotice />
 * ```
 */
export default function VolumeNotice(): null {
	// Hooks
	const t = useT();

	useTauriEvent<LibraryChanged>("enten:library-changed", ({ binned }) => {
		if (!binned) return;
		const { seriesId, title, volume, chapters } = binned;
		showToast({
			key: `volume-${seriesId}-${volume}`,
			tone: "done",
			wrap: true,
			seconds: 10,
			text: t("library.volumeCame", { title, volume, count: chapters }),
		});
	});

	return null;
}
