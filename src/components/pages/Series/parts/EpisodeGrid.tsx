import useShelfKeys from "@/components/pages/Library/utils/useShelfKeys.ts";
import EpisodeCard from "./EpisodeCard.tsx";
import useFlow from "../utils/useFlow.ts";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { LibraryFile, Unit } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

type EpisodeGridProps = {
	page: SeriesPageModel;
	units: ReadonlyArray<Unit>;
	label: string;
	onShare: (file: LibraryFile) => void;
};

/**
 * Episodes or chapters as cards. They glide to their new places when the page gets wider or narrower. One tab stop, then the arrows.
 *
 * @example
 * ```tsx
 * <EpisodeGrid page={page} units={shown} label="Episodes" onShare={setSharing} />
 * ```
 */
export default function EpisodeGrid({ page, units, label, onShare }: EpisodeGridProps): ReactNode {
	// Hooks
	const keys = useShelfKeys(units.length);
	useFlow(keys.ref);

	return (
		<ul
			ref={keys.ref}
			aria-label={label}
			onKeyDown={keys.onKeyDown}
			className="relative m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-x-4 gap-y-5 p-0"
		>
			{units.map((unit, index) => (
				<EpisodeCard key={unit.id} page={page} unit={unit} index={index} stop={index === keys.stop} onStop={keys.onStop} onShare={onShare} />
			))}
		</ul>
	);
}
