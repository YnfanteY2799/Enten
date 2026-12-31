import { knownBadOptions, safetyScannerOptions } from "@/api/Safety/index.ts";
import { cn, isTauriRuntime } from "@/utils/functions/helpers.ts";
import SettingRow from "@/components/ui/settings/SettingRow.tsx";
import { usePlatform } from "@/utils/hooks/useBlurPx.ts";
import SettingSection from "../parts/SettingSection.tsx";
import KnownBadDialog from "../parts/KnownBadDialog.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import SegmentedRow from "@/components/ui/settings/SegmentedRow.tsx";
import SwitchRow from "@/components/ui/settings/SwitchRow.tsx";
import { safetyLevelOptions } from "@/components/ui/settings/safetyLevels.tsx";

import type { ReactNode } from "react";

type SafetySectionProps = { title: string; mark: string };

/**
 * Safety (F31, F121): the policy, the antivirus, the mark of Windows, and what was held back before. Bound to `settings.safety`.
 *
 * Trap: Off still never lets a program in. That rule is in Rust.
 *
 * @example
 * ```tsx
 * <SafetySection title="Safety" mark="安全" />
 * ```
 */
export default function SafetySection({ title, mark }: SafetySectionProps): ReactNode {
	// State
	const [open, setOpen] = useState<boolean>(false);

	// Hooks
	const t = useT();
	const platform = usePlatform();
	const { value: safety, ready, patch: patchSafety } = useSettingsSlice("safety");
	const { data: scanner } = useQuery({ ...safetyScannerOptions, enabled: isTauriRuntime() });
	const { data: known } = useQuery({ ...knownBadOptions, enabled: isTauriRuntime() });

	// Constants
	const count = known?.length ?? 0;
	const noScan = safety.level === "strict" ? "settings.safety.scanNoneStrict" : "settings.safety.scanNone";
	const scanHint = scanner && t(scanner.name === null ? noScan : "settings.safety.scanHint", { name: scanner.name ?? "" });

	return (
		<SettingSection title={title} mark={mark}>
			<SegmentedRow
				title={t("settings.safety.level")}
				hint={t("settings.safety.levelHint")}
				value={safety.level}
				disabled={!ready}
				onChange={(next): void => patchSafety({ level: next })}
				options={safetyLevelOptions(t)}
			/>

			<SwitchRow
				title={t("settings.safety.scan")}
				hint={scanHint}
				disabled={!ready}
				checked={safety.scanEnabled}
				onChange={(next): void => patchSafety({ scanEnabled: next })}
			/>

			{platform === "windows" && (
				<SwitchRow
					title={t("settings.safety.mark")}
					hint={t("settings.safety.markHint")}
					disabled={!ready}
					checked={safety.markOfTheWeb}
					onChange={(next): void => patchSafety({ markOfTheWeb: next })}
				/>
			)}

			<SwitchRow
				title={t("settings.safety.remember")}
				hint={t("settings.safety.rememberHint")}
				disabled={!ready}
				checked={safety.hashList}
				onChange={(next): void => patchSafety({ hashList: next })}
			/>

			<SettingRow title={t("settings.safety.known.title")} hint={t("settings.safety.known.count", { count })}>
				<button
					type="button"
					data-known-open
					onClick={(): void => setOpen(true)}
					className={cn(FOCUS_RING, "h-8 shrink-0 rounded-full border border-border px-4 text-[13px] font-medium transition-colors hover:bg-foreground/5")}
				>
					{t("settings.safety.known.open")}
				</button>
			</SettingRow>
			<KnownBadDialog open={open} onOpenChange={setOpen} />

			<p className="py-3 text-[12.5px] leading-relaxed text-muted-foreground">{t("settings.safety.note")}</p>
		</SettingSection>
	);
}
