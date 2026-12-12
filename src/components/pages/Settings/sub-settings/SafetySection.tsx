import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import { Switch } from "@/components/ui/animated/form/switch/index.tsx";
import { fetchSettings, syncSettingsPatch, type SafetyLevel, type SafetyPrefs } from "@/utils/uiPrefs.ts";
import { ShieldCheckIcon, ScalesIcon, ProhibitIcon } from "@phosphor-icons/react";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import SettingSection from "../parts/SettingSection.tsx";
import SettingRow from "../parts/SettingRow.tsx";

type SafetySectionProps = {
	title: string;
	mark: string;
};

const DEFAULT_SAFETY: SafetyPrefs = { level: "balanced", scanEnabled: true };

const LEVEL_OPTIONS: Array<{ value: SafetyLevel; labelKey: string; Icon: typeof ScalesIcon }> = [
	{ value: "strict", labelKey: "settings.safety.level.strict", Icon: ShieldCheckIcon },
	{ value: "balanced", labelKey: "settings.safety.level.balanced", Icon: ScalesIcon },
	{ value: "off", labelKey: "settings.safety.level.off", Icon: ProhibitIcon },
];

function isSafetyLevel(value: unknown): value is SafetyLevel {
	return value === "strict" || value === "balanced" || value === "off";
}

function readSafety(raw: unknown): SafetyPrefs {
	if (!raw || typeof raw !== "object") return DEFAULT_SAFETY;
	const bag = raw as { level?: unknown; scanEnabled?: unknown };
	return {
		level: isSafetyLevel(bag.level) ? bag.level : DEFAULT_SAFETY.level,
		scanEnabled: typeof bag.scanEnabled === "boolean" ? bag.scanEnabled : DEFAULT_SAFETY.scanEnabled,
	};
}

/**
 * Safety (F31): policy level + scan-when-available, bound to `settings.safety`.
 *
 * Trap: Off still never auto-opens non-media — that rule is server-side. This pane only
 * edits `level` and `scanEnabled`; blocklists stay out until that UI exists.
 *
 * @example
 * ```tsx
 * <SafetySection title="Safety" mark="安全" />
 * ```
 */
export default function SafetySection({ title, mark }: SafetySectionProps): ReactNode {
	// State
	const [safety, setSafety] = useState<SafetyPrefs>(DEFAULT_SAFETY);
	const [ready, setReady] = useState<boolean>(false);

	// Hooks
	const t = useT();

	// Memoized Functions
	const patchSafety = useCallback((patch: Partial<SafetyPrefs>): void => {
		setSafety((prev) => {
			const next = { ...prev, ...patch };
			syncSettingsPatch({ safety: next });
			return next;
		});
	}, []);

	// Effects
	useEffect(() => {
		let cancelled = false;
		void fetchSettings().then((settings) => {
			if (cancelled) return;
			setSafety(readSafety(settings?.safety));
			setReady(true);
		});
		return (): void => {
			cancelled = true;
		};
	}, []);

	return (
		<SettingSection title={title} mark={mark}>
			<SettingRow title={t("settings.safety.level")} hint={t("settings.safety.levelHint")}>
				<Segmented
					aria-label={t("settings.safety.level")}
					value={safety.level}
					disabled={!ready}
					onValueChange={(next): void => patchSafety({ level: next })}
					options={LEVEL_OPTIONS.map(({ value, labelKey, Icon }) => ({
						value,
						label: (
							<span className="inline-flex items-center gap-1.5">
								<Icon weight="bold" className="size-3.5" aria-hidden />
								{t(labelKey)}
							</span>
						),
					}))}
				/>
			</SettingRow>

			<SettingRow title={t("settings.safety.scan")} hint={t("settings.safety.scanHint")}>
				<Switch
					disabled={!ready}
					checked={safety.scanEnabled}
					ariaLabel={t("settings.safety.scan")}
					onCheckedChange={(next): void => patchSafety({ scanEnabled: next })}
				/>
			</SettingRow>

			<p className="py-3 text-[12.5px] leading-relaxed text-muted-foreground">{t("settings.safety.note")}</p>
		</SettingSection>
	);
}
