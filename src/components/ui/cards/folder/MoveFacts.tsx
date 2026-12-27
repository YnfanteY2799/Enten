import type { DriveFacts } from "@/utils/hooks/useDriveFacts.ts";
import { formatSizeBytes } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { WarningIcon } from "@phosphor-icons/react";

import type { ReactNode } from "react";

/**
 * What a move will be like, before it starts: quick or a copy, and whether the files fit.
 *
 * @example
 * ```tsx
 * <MoveFacts facts={useDriveFacts(from, to, bytes)} />
 * ```
 */
export default function MoveFacts({ facts }: { facts: DriveFacts | null | undefined }): ReactNode {
	// Hooks
	const t = useT();

	if (facts === undefined) return <p className="text-[13px] leading-relaxed text-muted-foreground">{t("library.move.looking")}</p>;
	if (facts !== null && facts.fits)
		return (
			<p className="text-[13px] leading-relaxed text-pretty">
				{facts.same ? t("library.move.quick") : t("library.move.copy", { free: formatSizeBytes(facts.freeBytes) })}
			</p>
		);
	return (
		<p role="alert" className="flex items-start gap-2 text-[13px] leading-relaxed text-pretty">
			<WarningIcon aria-hidden weight="fill" className="mt-0.75 size-4 shrink-0 text-amber-700 dark:text-amber-400" />
			{facts === null
				? t("settings.folders.folder_offline")
				: t("library.move.full", { free: formatSizeBytes(facts.freeBytes), reserve: formatSizeBytes(facts.reserveBytes) })}
		</p>
	);
}
