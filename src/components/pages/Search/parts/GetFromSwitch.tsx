import Segmented, { type SegmentedOption } from "@/components/ui/animated/form/segmented/index.tsx";
import { useSettingsSlice, type GetFrom } from "@/stores/settingsStore.ts";
import { FileArrowDownIcon, MagnetIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useId, type ReactNode } from "react";
import { SMALL_TEXT_WASH } from "@/components/ui/cards/ink/utils/textWash.ts";

/**
 * Which link the rows' Get starts from (`downloads.getFrom`), where Get is: a `.torrent` file starts at once, a magnet waits for peers.
 * The same key is in Settings → Downloads.
 *
 * @example
 * ```tsx
 * <GetFromSwitch />
 * ```
 */
export default function GetFromSwitch(): ReactNode {
	// Hooks
	const t = useT();
	const labelId = useId();
	const { value: downloads, ready, patch } = useSettingsSlice("downloads");

	// Constants
	const options: Array<SegmentedOption<GetFrom>> = [
		{
			value: "torrentFile",
			label: (
				<span className="inline-flex items-center gap-1.5">
					<FileArrowDownIcon aria-hidden weight="bold" className="size-3.5" />
					{t("search.hero.getFrom.torrentFile")}
				</span>
			),
		},
		{
			value: "magnet",
			label: (
				<span className="inline-flex items-center gap-1.5">
					<MagnetIcon aria-hidden weight="bold" className="size-3.5" />
					{t("search.hero.getFrom.magnet")}
				</span>
			),
		},
	];

	return (
		<div title={t("settings.downloads.getFromHint")} className="flex items-center gap-2.5">
			<span id={labelId} className={`${SMALL_TEXT_WASH} text-[13px] text-foreground/75`}>
				{t("search.hero.getFrom")}
			</span>
			<Segmented
				aria-labelledby={labelId}
				value={downloads.getFrom}
				options={options}
				disabled={!ready}
				onValueChange={(getFrom): void => patch({ getFrom })}
			/>
		</div>
	);
}
