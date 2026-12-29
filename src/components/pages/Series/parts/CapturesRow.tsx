import { clockText } from "@/components/session/utils/players.ts";
import useShelfKeys from "@/components/pages/Library/utils/useShelfKeys.ts";
import { isTauriRuntime, cn } from "@/utils/functions/helpers.ts";
import { capturesOptions, type Capture } from "@/api/Player/captures.ts";
import SectionTitle from "@/components/ui/SectionTitle.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useHiddenKeys } from "@/stores/undoStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { ImageIcon } from "@phosphor-icons/react";
import CaptureDialog from "./CaptureDialog.tsx";
import { useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { unitLabel } from "../utils/words.ts";

import type { SeriesDetail } from "@/api/Library/index.ts";

/** Lists leave it out while its removal can be undone. */
export function hiddenKey(id: number | null): string {
	return `capture-${String(id)}`;
}

/**
 * *Captures* (F45): the stills, clips and GIFs taken of this series, the newest first. Nothing until there is one.
 *
 * @example
 * ```tsx
 * <CapturesRow detail={detail} />
 * ```
 */
export default function CapturesRow({ detail }: { detail: SeriesDetail }): ReactNode {
	const id = detail.series.seriesId ?? 0;

	// State
	const [openId, setOpenId] = useState<number | null>(null);

	// Hooks
	const t = useT();
	const hidden = useHiddenKeys();
	const { data } = useQuery({ ...capturesOptions(id), enabled: detail.mode === "anime" && id > 0 && isTauriRuntime() });

	// Constants
	const captures = (data ?? []).filter((capture) => !hidden.has(hiddenKey(capture.id)));
	const open = captures.find((capture) => capture.id === openId) ?? null;

	// Dependant Hooks
	const keys = useShelfKeys(captures.length);

	if (captures.length === 0) return null;

	// Functions
	function nameOf({ kind, unit, positionS }: Capture): string {
		return [t(`watch.capture.${kind}`), unit && unitLabel(unit, t), clockText(positionS)].filter(Boolean).join(" · ");
	}

	return (
		<section data-captures aria-labelledby="series-captures" className="min-w-0">
			<SectionTitle id="series-captures" icon={ImageIcon} mark="写真">
				{t("series.captures")}
			</SectionTitle>
			<ul
				ref={keys.ref}
				onKeyDown={keys.onKeyDown}
				aria-labelledby="series-captures"
				className="-mx-1 mt-3 mb-0 flex [scrollbar-width:thin] [scrollbar-color:var(--border)_transparent] list-none gap-3 overflow-x-auto overscroll-x-contain px-1 pt-1 pb-3"
			>
				{captures.map((capture, index) => (
					<li key={capture.id} className="shrink-0">
						<button
							type="button"
							data-shelf-link
							tabIndex={index === keys.stop ? 0 : -1}
							onFocus={(): void => keys.onStop(index)}
							onClick={(): void => setOpenId(capture.id)}
							className={cn(FOCUS_RING, "block w-52 rounded-2xl p-1.5 text-left transition-colors hover:bg-foreground/5")}
						>
							<span className="relative grid aspect-video place-items-center overflow-hidden rounded-xl bg-foreground/8 text-muted-foreground">
								<ImageIcon aria-hidden className="size-6" />
								{capture.picture && (
									<img
										alt=""
										loading="lazy"
										src={capture.picture}
										onError={(event): void => event.currentTarget.remove()}
										className={cn("absolute inset-0 size-full object-cover", capture.missing && "opacity-45 grayscale")}
									/>
								)}
								{capture.kind !== "still" && (
									<span className="absolute right-1.5 bottom-1.5 rounded-md bg-black/75 px-1.5 py-0.5 text-[11.5px] font-semibold text-white tabular-nums">
										{capture.kind === "gif" ? "GIF" : clockText(capture.durationS ?? 0)}
									</span>
								)}
							</span>
							<span className="mt-1.5 block truncate px-0.5 text-[13px] font-semibold">{nameOf(capture)}</span>
							<span className="block min-h-4.5 truncate px-0.5 text-[12.5px] text-muted-foreground">
								{capture.missing ? t("series.captures.missing") : capture.note}
							</span>
						</button>
					</li>
				))}
			</ul>
			<CaptureDialog detail={detail} capture={open} name={open ? nameOf(open) : ""} onClose={(): void => setOpenId(null)} />
		</section>
	);
}
