import TidyDialog from "@/components/pages/Library/parts/tidy/TidyDialog.tsx";
import SettingRow from "@/components/ui/settings/SettingRow.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useState, type ReactNode } from "react";
import { cn } from "@/utils/functions/helpers.ts";

import type { Mode } from "@/types/common.ts";

/**
 * *Tidy names* of a whole mode (D-88), from the settings. The dialog lists every name before anything changes.
 *
 * @example
 * ```tsx
 * <TidyNamesRow mode={mode} />
 * ```
 */
export default function TidyNamesRow({ mode }: { mode: Mode }): ReactNode {
	// State
	const [open, setOpen] = useState<boolean>(false);

	// Hooks
	const t = useT();

	return (
		<>
			<SettingRow title={t("settings.tidy.title", { mode })} hint={t("settings.tidy.hint")}>
				<button
					type="button"
					data-tidy-open
					onClick={(): void => setOpen(true)}
					className={cn(FOCUS_RING, "h-8 shrink-0 rounded-full border border-border px-4 text-[13px] font-medium transition-colors hover:bg-foreground/5")}
				>
					{t("settings.tidy.open")}
				</button>
			</SettingRow>
			<TidyDialog mode={mode} open={open} onClose={(): void => setOpen(false)} />
		</>
	);
}
