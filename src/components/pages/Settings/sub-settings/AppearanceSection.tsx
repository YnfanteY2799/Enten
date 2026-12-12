import { applyAccessibilityPrefs, applyOledPref, readUiPrefs, syncSettingsPatch, writeUiPrefs, type AccessibilityPrefs } from "@/utils/uiPrefs.ts";
import { useLayout } from "@/components/providers/MainAppProvider/utils/useLayout.ts";
import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Switch } from "@/components/ui/animated/form/switch/index.tsx";
import PaletteSwatches from "@/components/ui/theme/PaletteSwatches.tsx";
import useResolvedDark from "@/components/ui/theme/useResolvedDark.ts";
import { useTheme } from "@/components/providers/ThemeProvider.tsx";
import MiniApp from "@/components/ui/theme/MiniApp.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { Theme } from "@/types/index.ts";

import SettingSection from "../parts/SettingSection.tsx";
import SettingRow from "../parts/SettingRow.tsx";

type AppearanceSectionProps = {
	title: string;
	mark: string;
};

const BASE_OPTIONS: Array<{ value: Theme; labelKey: string }> = [
	{ value: "light", labelKey: "settings.appearance.base.light" },
	{ value: "dark", labelKey: "settings.appearance.base.dark" },
	{ value: "system", labelKey: "settings.appearance.base.system" },
];

const CONTRAST_OPTIONS: Array<{ value: NonNullable<AccessibilityPrefs["contrast"]>; labelKey: string }> = [
	{ value: "system", labelKey: "settings.appearance.contrast.system" },
	{ value: "normal", labelKey: "settings.appearance.contrast.normal" },
	{ value: "high", labelKey: "settings.appearance.contrast.high" },
];

const SCALE_OPTIONS: Array<{ value: string; scale: number; labelKey: string }> = [
	{ value: "85", scale: 0.85, labelKey: "settings.appearance.scale.sm" },
	{ value: "100", scale: 1, labelKey: "settings.appearance.scale.md" },
	{ value: "115", scale: 1.15, labelKey: "settings.appearance.scale.lg" },
	{ value: "130", scale: 1.3, labelKey: "settings.appearance.scale.xl" },
	{ value: "160", scale: 1.6, labelKey: "settings.appearance.scale.xxl" },
];

function clampScale(value: number | undefined): number {
	if (value === undefined || Number.isNaN(value)) return 1;
	return Math.min(1.6, Math.max(0.85, value));
}

function scaleToken(scale: number): string {
	const match = SCALE_OPTIONS.find((option) => Math.abs(option.scale - scale) < 0.001);
	return match?.value ?? "100";
}

/**
 * Appearance: base theme, OLED, live MiniApp preview, palette swatches, sidebar start, and F36 a11y.
 *
 * Trap: OLED only paints when the resolved base is dark (CSS `.dark.oled`). Rust `theme` still
 * denies unknown fields — OLED stays in `enten.ui` until the backend schema grows.
 *
 * @example
 * ```tsx
 * <AppearanceSection title="Appearance" mark="外見" />
 * ```
 */
export default function AppearanceSection({ title, mark }: AppearanceSectionProps): ReactNode {
	// State
	const [oled, setOledState] = useState<boolean>(() => Boolean(readUiPrefs().oled));
	const [a11y, setA11y] = useState<AccessibilityPrefs>(() => readUiPrefs().accessibility ?? {});

	// Hooks
	const t = useT();
	const { theme, setTheme, palette, setPalette } = useTheme();
	const { mode, collapsed, setCollapsed } = useLayout();
	const resolvedDark = useResolvedDark(theme);

	// Memoized Functions
	const setOled = useCallback((next: boolean): void => {
		writeUiPrefs({ oled: next });
		applyOledPref(next);
		setOledState(next);
	}, []);

	const patchA11y = useCallback((patch: AccessibilityPrefs): void => {
		setA11y((prev) => {
			const next = { ...prev, ...patch };
			writeUiPrefs({ accessibility: next });
			syncSettingsPatch({ accessibility: next });
			applyAccessibilityPrefs(next);
			return next;
		});
	}, []);

	// Effects
	useEffect(() => {
		applyOledPref(oled);
		applyAccessibilityPrefs(a11y);
	}, [oled, a11y]);

	// Constants
	const textScale = clampScale(a11y.textScale);
	const contrast = a11y.contrast ?? "system";

	return (
		<SettingSection title={title} mark={mark}>
			<SettingRow title={t("settings.appearance.base")} hint={t("settings.appearance.baseHint")}>
				<Segmented
					aria-label={t("settings.appearance.base")}
					value={theme}
					onValueChange={(next): void => setTheme(next)}
					options={BASE_OPTIONS.map((option) => ({ value: option.value, label: t(option.labelKey) }))}
				/>
			</SettingRow>

			<SettingRow title={t("settings.appearance.oled")} hint={t("settings.appearance.oledHint")}>
				<Switch checked={oled} onCheckedChange={setOled} ariaLabel={t("settings.appearance.oled")} />
			</SettingRow>

			<div className="border-b border-border/50 py-4 last:border-b-0">
				<div className="mb-3">
					<div className="text-[13.5px] font-medium text-foreground">{t("settings.appearance.preview")}</div>
					<p className="mt-0.5 text-[12px] leading-snug text-muted-foreground">{t("settings.appearance.previewHint")}</p>
				</div>
				<MiniApp palette={palette} mode={mode} dark={resolvedDark} oled={oled} label={t("settings.appearance.preview")} className="mb-5" />
				<div className="mb-3">
					<div className="text-[13.5px] font-medium text-foreground">{t("settings.appearance.palette")}</div>
					<p className="mt-0.5 text-[12px] leading-snug text-muted-foreground">{t("settings.appearance.paletteHint")}</p>
				</div>
				<PaletteSwatches value={palette} onValueChange={setPalette} mode={mode} dark={resolvedDark} oled={oled} aria-label={t("settings.appearance.palette")} />
			</div>

			<SettingRow title={t("settings.appearance.sidebar")} hint={t("settings.appearance.sidebarHint")}>
				<Switch checked={collapsed} onCheckedChange={(next): void => setCollapsed(next)} ariaLabel={t("settings.appearance.sidebar")} />
			</SettingRow>

			<div className="border-b border-border/50 py-1 last:border-b-0">
				<div className="pt-3 pb-1">
					<div className="text-[11px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">{t("settings.appearance.a11y")}</div>
				</div>

				<SettingRow title={t("settings.appearance.scale")} hint={t("settings.appearance.scaleHint")}>
					<Segmented
						aria-label={t("settings.appearance.scale")}
						value={scaleToken(textScale)}
						onValueChange={(token): void => {
							const option = SCALE_OPTIONS.find((entry) => entry.value === token);
							patchA11y({ textScale: option?.scale ?? 1 });
						}}
						options={SCALE_OPTIONS.map((option) => ({ value: option.value, label: t(option.labelKey) }))}
					/>
				</SettingRow>

				<SettingRow title={t("settings.appearance.contrast")} hint={t("settings.appearance.contrastHint")}>
					<Segmented
						aria-label={t("settings.appearance.contrast")}
						value={contrast}
						onValueChange={(next): void => patchA11y({ contrast: next })}
						options={CONTRAST_OPTIONS.map((option) => ({ value: option.value, label: t(option.labelKey) }))}
					/>
				</SettingRow>

				<SettingRow title={t("settings.appearance.strongFocus")} hint={t("settings.appearance.strongFocusHint")}>
					<Switch
						checked={Boolean(a11y.strongFocus)}
						onCheckedChange={(next): void => patchA11y({ strongFocus: next })}
						ariaLabel={t("settings.appearance.strongFocus")}
					/>
				</SettingRow>

				<SettingRow title={t("settings.appearance.reduceTransparency")} hint={t("settings.appearance.reduceTransparencyHint")}>
					<Switch
						checked={Boolean(a11y.reduceTransparency)}
						onCheckedChange={(next): void => patchA11y({ reduceTransparency: next })}
						ariaLabel={t("settings.appearance.reduceTransparency")}
					/>
				</SettingRow>
			</div>
		</SettingSection>
	);
}
