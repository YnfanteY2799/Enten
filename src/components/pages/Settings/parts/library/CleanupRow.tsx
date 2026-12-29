import CleanupDialog from "@/components/pages/Library/parts/cleanup/CleanupDialog.tsx";
import { ruleText } from "@/components/pages/Library/utils/cleanup.ts";
import { cn, isTauriRuntime } from "@/utils/functions/helpers.ts";
import SettingRow from "@/components/ui/settings/SettingRow.tsx";
import { cleanupOptions } from "@/api/Library/index.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";

import type { Mode } from "@/types/common.ts";

/**
 * *Cleanup rules* (D-93): the one for everything or how many there are, and the list of them.
 *
 * @example
 * ```tsx
 * <CleanupRow mode={mode} />
 * ```
 */
export default function CleanupRow({ mode }: { mode: Mode }): ReactNode {
	// State
	const [open, setOpen] = useState<boolean>(false);

	// Hooks
	const t = useT();
	const { data } = useQuery({ ...cleanupOptions(mode), enabled: isTauriRuntime() });

	// Constants
	const rules = data?.rules ?? [];
	const only = rules.length === 1 && rules[0]?.name === null ? rules[0] : null;

	return (
		<>
			<SettingRow title={t("library.cleanup.title")} hint={t("settings.cleanup.hint", { mode })}>
				<div className="flex shrink-0 items-center gap-3">
					<span role="status" className="max-w-56 text-right text-[13px] text-pretty text-foreground/80 tabular-nums">
						{data && (only ? ruleText(only, mode, t) : t("settings.cleanup.count", { count: rules.length }))}
					</span>
					<button
						type="button"
						data-cleanup-open
						onClick={(): void => setOpen(true)}
						className={cn(FOCUS_RING, "h-8 shrink-0 rounded-full border border-border px-4 text-[13px] font-medium transition-colors hover:bg-foreground/5")}
					>
						{t("settings.health.open")}
					</button>
				</div>
			</SettingRow>
			<CleanupDialog mode={mode} open={open} onOpenChange={setOpen} />
		</>
	);
}
