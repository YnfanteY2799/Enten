import { EyeSlashIcon } from "@phosphor-icons/react";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { ReactNode } from "react";

/**
 * In the place of a synopsis that the spoiler shield holds back (F46).
 *
 * @example
 * ```tsx
 * <HiddenSynopsis onShow={() => shield.show(seriesId, true)} />
 * ```
 */
export default function HiddenSynopsis({ onShow }: { onShow: () => void }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<p data-synopsis-hidden className="m-0 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[14.5px] text-muted-foreground">
			<EyeSlashIcon aria-hidden className="size-4.5 shrink-0" />
			{t("series.shield.synopsis")}
			<button type="button" onClick={onShow} className={cn(FOCUS_RING, "rounded-md font-semibold text-primary")}>
				{t("series.shield.synopsis.show")}
			</button>
		</p>
	);
}
