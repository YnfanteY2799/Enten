import { AS_IN_THE_FILE, isAsInTheFile, LINES, SHAPES, ZOOMS } from "../../utils/picture.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import PanelSlider from "./PanelSlider.tsx";
import PanelSwitch from "./PanelSwitch.tsx";
import PanelPills from "./PanelPills.tsx";
import { PanelTitle } from "../WatchPanel.tsx";
import { PILL } from "../RoundButton.tsx";

import type { Picture, PlayerAction, WatchState } from "@/api/Player/index.ts";
import type { ReactNode } from "react";

type PictureRowsProps = {
	state: WatchState;
	act: (action: PlayerAction) => void;
};

/**
 * How the picture is shown (F37): filling the window, larger, in another shape, and without the stripes of old recordings. The series keeps it.
 *
 * @example
 * ```tsx
 * <PictureRows state={state} act={act} />
 * ```
 */
export default function PictureRows({ state: { picture, seriesId }, act }: PictureRowsProps): ReactNode {
	const { cleaned, ...now } = picture;

	// Hooks
	const t = useT();

	// Functions
	function change(part: Partial<Picture>): void {
		act({ do: "picture", picture: { ...now, ...part } });
	}

	return (
		<>
			<PanelSwitch label={t("watch.picture.fill")} hint={t("watch.picture.fill.hint")} checked={now.fill} onChange={(fill): void => change({ fill })} />
			<PanelSlider name={t("watch.picture.zoom")} value={now.zoom} range={ZOOMS} onChange={(zoom): void => change({ zoom })} />
			<PanelTitle>{t("watch.picture.shape")}</PanelTitle>
			<PanelPills
				value={now.shape}
				label={t("watch.picture.shape")}
				onChange={(shape): void => change({ shape })}
				options={SHAPES.map((value) => ({ value, label: value === "file" ? t("watch.picture.shape.file") : value }))}
			/>
			<p className="mt-2 mb-0 text-[12.5px] text-pretty text-white/70">{t("watch.picture.shape.hint")}</p>
			<PanelTitle>{t("watch.picture.lines")}</PanelTitle>
			<PanelPills
				value={now.lines}
				label={t("watch.picture.lines")}
				onChange={(lines): void => change({ lines })}
				options={LINES.map((value) => ({ value, label: t(`watch.picture.lines.${value}`) }))}
			/>
			<p className="mt-2 mb-0 text-[12.5px] text-pretty text-white/70">{t(cleaned ? "watch.picture.lines.cleaned" : "watch.picture.lines.hint")}</p>
			<p className="mt-4 mb-0 text-[12.5px] text-pretty text-white/70">{t(seriesId === null ? "watch.picture.video" : "watch.picture.series")}</p>
			{!isAsInTheFile(now) && (
				<button type="button" className={cn(PILL, "mt-3")} onClick={(): void => change(AS_IN_THE_FILE)}>
					{t("watch.picture.usual")}
				</button>
			)}
		</>
	);
}
