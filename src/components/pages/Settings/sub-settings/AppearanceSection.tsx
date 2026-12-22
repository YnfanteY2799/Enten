import { applyAccessibilityPrefs, applyOledPref, readUiPrefs, syncSettingsPatch, writeUiPrefs, type AccessibilityPrefs } from "@/utils/uiPrefs.ts";
import { useLayout } from "@/utils/hooks/useLayout.ts";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import PaletteSwatches from "@/components/ui/theme/PaletteSwatches.tsx";
import useResolvedDark from "@/components/ui/theme/useResolvedDark.ts";
import { useTheme } from "@/components/providers/ThemeProvider.tsx";
import SidebarStartRow from "../parts/SidebarStartRow.tsx";
import SceneCards from "../parts/SceneCards.tsx";
import SettingSection from "../parts/SettingSection.tsx";
import MiniApp from "@/components/ui/theme/MiniApp.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import SegmentedRow from "@/components/ui/settings/SegmentedRow.tsx";
import SwitchRow from "@/components/ui/settings/SwitchRow.tsx";
import { useSettingsSlice, type BlurEffects, type BlurLevel } from "@/stores/settingsStore.ts";
import { blurOn, usePlatform } from "@/utils/hooks/useBlurPx.ts";
import { useReducedMotion } from "motion/react";
import { useQuery } from "@tanstack/react-query";
import { platformInfoOptions } from "@/api/Platform/index.ts";

import type { Theme } from "@/types/index.ts";

type AppearanceSectionProps = { title: string; mark: string };

const BASE_OPTIONS: Array<{ value: Theme; labelKey: string }> = [
	{ value: "system", labelKey: "settings.appearance.base.system" },
	{ value: "light", labelKey: "settings.appearance.base.light" },
	{ value: "dark", labelKey: "settings.appearance.base.dark" },
];

const CONTRAST_OPTIONS: Array<{ value: NonNullable<AccessibilityPrefs["contrast"]>; labelKey: string }> = [
	{ value: "system", labelKey: "settings.appearance.contrast.system" },
	{ value: "normal", labelKey: "settings.appearance.contrast.normal" },
	{ value: "high", labelKey: "settings.appearance.contrast.high" },
];

const BLUR_EFFECTS: ReadonlyArray<BlurEffects> = ["auto", "on", "off"];

const BLUR_LEVELS: ReadonlyArray<BlurLevel> = ["small", "medium", "high"];

const SCALE_OPTIONS: Array<{ value: string; scale: number; labelKey: string }> = [
	{ value: "160", scale: 1.6, labelKey: "settings.appearance.scale.xxl" },
	{ value: "115", scale: 1.15, labelKey: "settings.appearance.scale.lg" },
	{ value: "130", scale: 1.3, labelKey: "settings.appearance.scale.xl" },
	{ value: "85", scale: 0.85, labelKey: "settings.appearance.scale.sm" },
	{ value: "100", scale: 1, labelKey: "settings.appearance.scale.md" },
];

function clampScale(value: number | undefined): number {
	return value === undefined || Number.isNaN(value) ? 1 : Math.min(1.6, Math.max(0.85, value));
}

function scaleToken(scale: number): string {
	return SCALE_OPTIONS.find((option) => Math.abs(option.scale - scale) < 0.001)?.value ?? "100";
}

/**
 * Appearance: base theme, OLED, live MiniApp preview, palette swatches, sidebar scene and start, and F36 a11y.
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
	const [a11y, setA11y] = useState<AccessibilityPrefs>(() => readUiPrefs().accessibility ?? {});
	const [oled, setOledState] = useState<boolean>(() => Boolean(readUiPrefs().oled));

	// Hooks
	const { theme, setTheme, palette, setPalette } = useTheme();
	const { mode, scene, setScene } = useLayout();
	const resolvedDark = useResolvedDark(theme);
	const t = useT();
	const reduced = Boolean(useReducedMotion());
	const { value: blur, patch: patchBlur } = useSettingsSlice("theme");
	const platform = usePlatform();
	const { data: device } = useQuery(platformInfoOptions);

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
	// Blur draws only when its setting resolves on here and the system does not ask for reduced motion (D-59, D-60 d).
	const blurDrawn = !reduced && blurOn(blur.blurEffects, platform);
	// On Linux the loaded WebKitGTK version is shown as a hint; it never switches blur on by itself (D-59 b).
	const webkit = device?.webkitgtk;
	const blurHint = [
		t("settings.appearance.blurEffectsHint"),
		webkit ? t("settings.appearance.blurEffectsWebkit", { version: `${webkit.major}.${webkit.minor}.${webkit.micro}` }) : null,
		reduced ? t("settings.appearance.blurEffectsReduced") : null,
	]
		.filter(Boolean)
		.join(" ");

	return (
		<SettingSection title={title} mark={mark}>
			<SegmentedRow
				title={t("settings.appearance.base")}
				hint={t("settings.appearance.baseHint")}
				value={theme}
				onChange={(next): void => setTheme(next)}
				options={BASE_OPTIONS.map((option) => ({ value: option.value, label: t(option.labelKey) }))}
			/>

			<SwitchRow title={t("settings.appearance.oled")} hint={t("settings.appearance.oledHint")} checked={oled} onChange={setOled} />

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

			<SceneCards palette={palette} onChange={setScene} value={scene === "theme" || scene === "off" ? scene : "auto"} />

			<SidebarStartRow />

			<SegmentedRow
				title={t("settings.appearance.blurEffects")}
				hint={blurHint}
				value={blur.blurEffects}
				onChange={(next): void => patchBlur({ blurEffects: next })}
				options={BLUR_EFFECTS.map((value) => ({ value, label: t(`settings.appearance.blurEffects.${value}`) }))}
			/>

			<SegmentedRow
				title={t("settings.appearance.blurLevel")}
				hint={t(blurDrawn ? "settings.appearance.blurLevelHint" : "settings.appearance.blurLevelOff")}
				value={blur.blurLevel}
				onChange={(next): void => patchBlur({ blurLevel: next })}
				options={BLUR_LEVELS.map((value) => ({ value, label: t(`settings.appearance.blurLevel.${value}`) }))}
			/>

			<div className="border-b border-border/50 py-1 last:border-b-0">
				<div className="pt-3 pb-1">
					<div className="text-[11px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">{t("settings.appearance.a11y")}</div>
				</div>

				<SegmentedRow
					title={t("settings.appearance.scale")}
					hint={t("settings.appearance.scaleHint")}
					value={scaleToken(textScale)}
					onChange={(token): void => {
						const option = SCALE_OPTIONS.find((entry) => entry.value === token);
						patchA11y({ textScale: option?.scale ?? 1 });
					}}
					options={SCALE_OPTIONS.map((option) => ({ value: option.value, label: t(option.labelKey) }))}
				/>

				<SegmentedRow
					title={t("settings.appearance.contrast")}
					hint={t("settings.appearance.contrastHint")}
					value={contrast}
					onChange={(next): void => patchA11y({ contrast: next })}
					options={CONTRAST_OPTIONS.map((option) => ({ value: option.value, label: t(option.labelKey) }))}
				/>

				<SwitchRow
					title={t("settings.appearance.strongFocus")}
					hint={t("settings.appearance.strongFocusHint")}
					checked={Boolean(a11y.strongFocus)}
					onChange={(next): void => patchA11y({ strongFocus: next })}
				/>

				<SwitchRow
					title={t("settings.appearance.reduceTransparency")}
					hint={t("settings.appearance.reduceTransparencyHint")}
					checked={Boolean(a11y.reduceTransparency)}
					onChange={(next): void => patchA11y({ reduceTransparency: next })}
				/>
			</div>
		</SettingSection>
	);
}
