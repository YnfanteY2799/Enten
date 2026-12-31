import PanelSwitch from "@/components/pages/Watch/parts/panels/PanelSwitch.tsx";
import PanelSlider from "@/components/pages/Watch/parts/panels/PanelSlider.tsx";
import PanelPills from "@/components/pages/Watch/parts/panels/PanelPills.tsx";
import PanelChoices from "@/components/pages/Watch/parts/PanelChoices.tsx";
import { PanelTitle } from "@/components/pages/Watch/parts/WatchPanel.tsx";
import { PILL } from "@/components/pages/Watch/parts/RoundButton.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { ReaderDirection, ReaderLook, ReaderMode, ReaderSession } from "@/api/Reader/index.ts";
import type { ReaderPrefs } from "@/stores/settingsStore.ts";
import type { ReactNode } from "react";

type ModePanelProps = {
	mode: ReaderMode;
	direction: ReaderDirection;
	look: ReaderLook;
	found: ReaderSession["found"];
	prefs: ReaderPrefs;
	/** For this series. */
	onLook: (change: Partial<ReaderLook>) => void;
	/** For every book. */
	onPrefs: (change: Partial<ReaderPrefs>) => void;
};

/**
 * *Reading mode*: what is picked for this series, and below it what counts for all of them.
 *
 * @example
 * ```tsx
 * <ModePanel mode="paged" direction="rtl" look={look} found={session.found} prefs={prefs} onLook={setLook} onPrefs={patch} />
 * ```
 */
export default function ModePanel({ mode, direction, look, found, prefs, onLook, onPrefs }: ModePanelProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const paged = mode === "paged";
	const picked = look.mode !== null || look.direction !== null || look.firstAlone !== null;

	return (
		<>
			<PanelTitle>{t("reader.panel.series")}</PanelTitle>
			{paged && (
				<>
					<PanelPills
						value={direction}
						label={t("reader.direction")}
						onChange={(next): void => onLook({ direction: next })}
						options={(["rtl", "ltr"] as const).map((value) => ({ value, label: t(`reader.direction.${value}`) }))}
					/>
					<div className="mt-2">
						<PanelSwitch
							checked={look.firstAlone ?? true}
							label={t("reader.firstAlone")}
							hint={t("reader.firstAlone.hint")}
							onChange={(firstAlone): void => onLook({ firstAlone })}
						/>
					</div>
				</>
			)}
			<p className="mt-2 mb-0 text-[12.5px] text-pretty text-white/70">{t(picked ? "reader.picked" : `reader.found.${found.from}`)}</p>
			{picked && (
				<button type="button" onClick={(): void => onLook({ mode: null, direction: null, firstAlone: null })} className={`${PILL} mt-2`}>
					{t("reader.picked.forget")}
				</button>
			)}
			{paged ? (
				<>
					<PanelTitle>{t("reader.fit")}</PanelTitle>
					<PanelChoices
						value={prefs.fit}
						label={t("reader.fit")}
						onChange={(fit): void => onPrefs({ fit })}
						options={(["smart", "page", "width", "original"] as const).map((value) => ({ value, label: t(`reader.fit.${value}`) }))}
					/>
				</>
			) : (
				<>
					<PanelTitle>{t("reader.gap")}</PanelTitle>
					<PanelPills
						value={prefs.gap}
						label={t("reader.gap")}
						onChange={(gap): void => onPrefs({ gap })}
						options={(["none", "small", "large"] as const).map((value) => ({ value, label: t(`reader.gap.${value}`) }))}
					/>
					<div className="mt-3">
						<PanelSlider
							value={prefs.stripWidth}
							name={t("reader.width")}
							range={{ min: 40, max: 100, step: 5 }}
							onChange={(stripWidth): void => onPrefs({ stripWidth })}
						/>
					</div>
				</>
			)}
			<PanelTitle>{t("reader.auto")}</PanelTitle>
			{paged ? (
				<PanelSlider
					name={t("reader.auto.turn")}
					range={{ min: 3, max: 120, step: 1 }}
					text={(seconds): string => t("reader.auto.seconds", { seconds })}
					value={look.turnSeconds ?? prefs.autoTurnSeconds}
					onChange={(turnSeconds): void => onLook({ turnSeconds })}
				/>
			) : (
				<PanelSlider
					name={t("reader.auto.speed")}
					range={{ min: 1, max: 40, step: 1 }}
					value={look.scrollSpeed ?? prefs.autoScrollSpeed}
					onChange={(scrollSpeed): void => onLook({ scrollSpeed })}
				/>
			)}
			<p className="mt-1 mb-0 text-[12.5px] text-pretty text-white/70">{t("reader.auto.hint")}</p>
			<PanelTitle>{t("reader.background")}</PanelTitle>
			<PanelChoices
				value={prefs.background}
				label={t("reader.background")}
				onChange={(background): void => onPrefs({ background })}
				options={(["black", "ink", "paper", "white", "theme"] as const).map((value) => ({ value, label: t(`reader.background.${value}`) }))}
			/>
			{paged && (
				<div className="mt-4">
					<PanelSwitch checked={prefs.edges} label={t("reader.edges")} hint={t("reader.edges.hint")} onChange={(edges): void => onPrefs({ edges })} />
				</div>
			)}
		</>
	);
}
