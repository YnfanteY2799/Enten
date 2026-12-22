import Segmented, { type SegmentedOption } from "@/components/ui/animated/form/segmented/index.tsx";
import { useSettingsSlice, type GetFrom } from "@/stores/settingsStore.ts";
import { FileArrowDownIcon, MagnetIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useId, type ReactNode } from "react";

/**
 * Which link the rows' Get starts from (`downloads.getFrom`), in the filters' second row: it shapes what a click on a result does, so it sits
 * with the other choices about the results. A `.torrent` file starts at once, a magnet waits for peers. The same key is in Settings → Downloads.
 * As tall as a filter chip (`xs`), so the row keeps one height.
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
		<div title={t("settings.downloads.getFromHint")} className="flex items-center gap-2">
			<span id={labelId} className="text-[13px] text-muted-foreground">
				{t("search.hero.getFrom")}
			</span>
			<Segmented
				aria-labelledby={labelId}
				value={downloads.getFrom}
				options={options}
				size="xs"
				disabled={!ready}
				className="border-border/70 bg-card/75"
				onValueChange={(getFrom): void => patch({ getFrom })}
			/>
		</div>
	);
}
