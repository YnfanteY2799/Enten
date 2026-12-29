import { formatSizeBytes, isTauriRuntime } from "@/utils/functions/helpers.ts";
import SettingRow from "@/components/ui/settings/SettingRow.tsx";
import { diskStatus } from "@/api/Torrents/index.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useQuery } from "@tanstack/react-query";

import type { ReactNode } from "react";

/** They come in the background, so the number grows while it is looked at. */
const REFRESH_MS = 5_000;

/**
 * How much room the covers kept for when there is no internet take (D-88). Nothing to set: Enten can always fetch them again.
 *
 * @example
 * ```tsx
 * <PicturesRow />
 * ```
 */
export default function PicturesRow(): ReactNode {
	// Hooks
	const t = useT();
	const { data } = useQuery({
		queryKey: ["library-pictures"],
		queryFn: async () => (await diskStatus()).pictures ?? null,
		enabled: isTauriRuntime(),
		refetchInterval: REFRESH_MS,
	});

	return (
		<SettingRow title={t("settings.pictures.title")} hint={t("settings.pictures.hint")}>
			<span data-pictures-room className="text-[13px] text-foreground/80 tabular-nums">
				{data && t("settings.pictures.room", { count: data.files, size: formatSizeBytes(data.bytes) })}
			</span>
		</SettingRow>
	);
}
