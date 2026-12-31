import PanelSlider from "@/components/pages/Watch/parts/panels/PanelSlider.tsx";
import PanelSwitch from "@/components/pages/Watch/parts/panels/PanelSwitch.tsx";
import PanelPills from "@/components/pages/Watch/parts/panels/PanelPills.tsx";
import { PanelTitle } from "@/components/pages/Watch/parts/WatchPanel.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { NOVEL_CHOICES } from "../../utils/look.ts";

import type { NovelPrefs, ReaderPrefs } from "@/stores/settingsStore.ts";
import type { ReaderLook } from "@/api/Reader/index.ts";
import type { ReactNode } from "react";

type TextPanelProps = {
	novel: NovelPrefs;
	prefs: ReaderPrefs;
	look: ReaderLook;
	onNovel: (change: Partial<NovelPrefs>) => void;
	onPrefs: (change: Partial<ReaderPrefs>) => void;
	/** For this series. */
	onLook: (change: Partial<ReaderLook>) => void;
};

/**
 * *Text*: how a novel looks. It counts for every novel, but how fast it goes on by itself is kept for the series.
 *
 * @example
 * ```tsx
 * <TextPanel novel={prefs.novel} prefs={prefs} look={look} onNovel={change} onPrefs={patch} onLook={setLook} />
 * ```
 */
export default function TextPanel({ novel, prefs, look, onNovel, onPrefs, onLook }: TextPanelProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const pages = novel.flow === "pages";

	return (
		<>
			{NOVEL_CHOICES.map(([key, values]) => (
				<div key={key} className="mt-5 first:mt-0">
					<PanelTitle>{t(`reader.novel.${key}`)}</PanelTitle>
					<PanelPills<string>
						value={novel[key]}
						label={t(`reader.novel.${key}`)}
						onChange={(value): void => onNovel({ [key]: value })}
						options={values.map((value) => ({ value, label: t(`reader.novel.${key}.${value}`) }))}
					/>
				</div>
			))}
			<PanelTitle>{t("reader.auto")}</PanelTitle>
			{pages ? (
				<PanelSlider
					name={t("reader.auto.turn")}
					range={{ min: 3, max: 120, step: 1 }}
					text={(seconds): string => t("reader.auto.seconds", { seconds })}
					value={look.turnSeconds ?? prefs.autoTurnSeconds}
					onChange={(turnSeconds): void => onLook({ turnSeconds })}
				/>
			) : (
				<PanelSlider
					name={t("reader.novel.auto.speed")}
					range={{ min: 1, max: 40, step: 1 }}
					value={look.scrollSpeed ?? prefs.autoScrollSpeed}
					onChange={(scrollSpeed): void => onLook({ scrollSpeed })}
				/>
			)}
			<p className="mt-1 mb-0 text-[12.5px] text-pretty text-white/75">{t("reader.auto.hint")}</p>
			{pages && (
				<div className="mt-4">
					<PanelSwitch checked={prefs.edges} label={t("reader.edges")} hint={t("reader.edges.hint")} onChange={(edges): void => onPrefs({ edges })} />
				</div>
			)}
		</>
	);
}
