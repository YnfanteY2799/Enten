import { removedOptions } from "@/api/Library/index.ts";
import SettingRow from "@/components/ui/settings/SettingRow.tsx";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";

import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

/**
 * How many series were taken out, and the way to *Recently removed* (D-96). Closing it comes back to the shelf.
 *
 * @example
 * ```tsx
 * <RemovedSetting mode="anime" />
 * ```
 */
export default function RemovedSetting({ mode }: { mode: Mode }): ReactNode {
	// Hooks
	const t = useT();
	const { data } = useQuery({ ...removedOptions(mode), enabled: isTauriRuntime() });

	// Constants
	const count = data?.length ?? 0;

	return (
		<SettingRow title={t("library.removed.title")} hint={t("library.removed.hint", { count })}>
			{count > 0 && (
				<Link
					data-see-removed
					to="/Library?removed=1"
					className="inline-flex h-8.5 items-center rounded-full border border-border px-4 text-[13px] font-medium transition-colors hover:bg-foreground/5"
				>
					{t("library.removed.see")}
				</Link>
			)}
		</SettingRow>
	);
}
