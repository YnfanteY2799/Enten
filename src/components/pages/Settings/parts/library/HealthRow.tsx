import HealthDialog from "@/components/pages/Library/parts/health/HealthDialog.tsx";
import { cn, isTauriRuntime } from "@/utils/functions/helpers.ts";
import SettingRow from "@/components/ui/settings/SettingRow.tsx";
import SwitchRow from "@/components/ui/settings/SwitchRow.tsx";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { healthOptions } from "@/api/Library/index.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";

import type { Mode } from "@/types/common.ts";

/**
 * *Check files* (D-93): how many were looked at and how many have something wrong, and whether Enten looks at new ones by itself.
 *
 * @example
 * ```tsx
 * <HealthRow mode={mode} />
 * ```
 */
export default function HealthRow({ mode }: { mode: Mode }): ReactNode {
	// State
	const [open, setOpen] = useState<boolean>(false);

	// Hooks
	const t = useT();
	const { value: library, ready, patch } = useSettingsSlice("library");
	const { data } = useQuery({ ...healthOptions(mode), enabled: isTauriRuntime() });

	// Constants
	const bad = data?.files.filter(({ fine }) => !fine).length ?? 0;
	const looking = data !== undefined && data.running && data.checked < data.total;

	return (
		<>
			<SettingRow title={t("settings.health.title")} hint={t("settings.health.hint", { mode })}>
				<div className="flex shrink-0 items-center gap-3">
					<span role="status" className="text-right text-[13px] text-foreground/80 tabular-nums">
						{data &&
							t(looking ? "library.health.looking" : bad > 0 ? "settings.health.bad" : "settings.health.good", {
								done: data.checked,
								total: data.total,
								count: bad,
							})}
					</span>
					<button
						type="button"
						data-health-open
						onClick={(): void => setOpen(true)}
						className={cn(FOCUS_RING, "h-8 shrink-0 rounded-full border border-border px-4 text-[13px] font-medium transition-colors hover:bg-foreground/5")}
					>
						{t("settings.health.open")}
					</button>
				</div>
			</SettingRow>
			<SwitchRow
				disabled={!ready}
				checked={library.checkFiles}
				title={t("settings.health.auto")}
				hint={t("settings.health.autoHint")}
				onChange={(checkFiles): void => patch({ checkFiles })}
			/>
			<HealthDialog mode={mode} open={open} onOpenChange={setOpen} />
		</>
	);
}
