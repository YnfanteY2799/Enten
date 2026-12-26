import { CheckIcon, DownloadSimpleIcon, HardDriveIcon } from "@phosphor-icons/react";
import { RightClickMenu } from "@/components/pages/Downloads/parts/RowMenuKit.tsx";
import useShelfKeys from "@/components/pages/Library/utils/useShelfKeys.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { unitLabel } from "../utils/words.ts";
import { cn } from "@/utils/functions/helpers.ts";
import UnitMenu from "./UnitMenu.tsx";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { LibraryFile, Unit, UnitState } from "@/api/Library/index.ts";
import type { Icon } from "@phosphor-icons/react";
import type { ReactNode } from "react";

type VolumeShelfProps = { page: SeriesPageModel; units: ReadonlyArray<Unit>; onShare: (file: LibraryFile) => void };

const MARKS: Partial<Record<UnitState, Icon>> = { watched: CheckIcon, on_disk: HardDriveIcon, downloading: DownloadSimpleIcon };

/**
 * The volumes as spines on a shelf, in reading order. What you have stands in the cover's colour, the rest is an outline.
 *
 * @example
 * ```tsx
 * <VolumeShelf page={page} units={page.volumes} onShare={setSharing} />
 * ```
 */
export default function VolumeShelf({ page, units, onShare }: VolumeShelfProps): ReactNode {
	// Hooks
	const t = useT();
	const keys = useShelfKeys(units.length);

	// Constants
	const { detail, selected, select } = page;
	const { series, mode } = detail;
	const color = series.coverColor ?? "var(--primary)";
	const spine = { backgroundImage: `linear-gradient(to bottom, color-mix(in oklab, ${color} 50%, black), color-mix(in oklab, ${color} 30%, black))` };

	return (
		<ul ref={keys.ref} aria-label={t("series.tab.volumes")} onKeyDown={keys.onKeyDown} className="m-0 flex list-none flex-wrap gap-x-1.5 gap-y-5 p-0">
			{units.map((unit, index) => {
				const { id, number, state } = unit;
				const current = selected?.id === id;
				const here = (unit.file && !unit.file.missing) || state === "watched";
				const Mark = MARKS[state];
				return (
					<RightClickMenu key={id} row={<li />} items={<UnitMenu page={page} unit={unit} onShare={onShare} />}>
						<button
							type="button"
							data-shelf-link
							aria-pressed={current}
							tabIndex={index === keys.stop ? 0 : -1}
							onFocus={(): void => keys.onStop(index)}
							onClick={(): void => select(unit, true)}
							aria-label={[unitLabel(unit, t), t(`series.state.${state}`, { mode })].join(", ")}
							style={here ? spine : undefined}
							className={cn(
								FOCUS_RING,
								"flex h-44 w-12 flex-col items-center justify-between rounded-[5px] py-3 transition-[translate] duration-200 ease-out hover:-translate-y-1.5 focus-visible:-translate-y-1.5 motion-reduce:transition-none",
								here
									? "text-white shadow-[inset_2px_0_0_rgb(255_255_255/0.16),inset_-3px_0_5px_rgb(0_0_0/0.35)]"
									: "border border-dashed border-foreground/35 bg-card/50 text-foreground/75",
								current && "-translate-y-1.5 outline-3 outline-offset-2 outline-primary outline-solid",
							)}
						>
							<span aria-hidden className="font-heading text-[19px] leading-none font-bold tabular-nums">
								{number}
							</span>
							<span aria-hidden className="max-h-24 overflow-hidden font-heading text-[12.5px] leading-tight [writing-mode:vertical-rl]">
								{series.titleNative ?? series.title}
							</span>
							<span aria-hidden className="grid size-4 place-items-center">
								{Mark && <Mark weight="bold" className="size-3.5" />}
							</span>
						</button>
					</RightClickMenu>
				);
			})}
		</ul>
	);
}
