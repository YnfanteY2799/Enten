import { useRef, type ReactNode } from "react";
import useUnitFlow from "../utils/useUnitFlow.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import ReleaseRow from "./ReleaseRow.tsx";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { Release } from "../utils/releases.ts";

type ReleaseListProps = {
	page: SeriesPageModel;
	/** The ones to show, in their order. */
	shown: ReadonlyArray<Release>;
	/** All of them: what the bars are measured against, and which one is the best. */
	releases: ReadonlyArray<Release>;
	/** The unit they are of. */
	name: string;
};

const STAGE = "releases";

/**
 * The rows of the release picker. They glide when their order changes, and others come in from below.
 *
 * @example
 * ```tsx
 * <ReleaseList page={page} shown={shown} releases={releases} name="Episode 28" />
 * ```
 */
export default function ReleaseList({ page, shown, releases, name }: ReleaseListProps): ReactNode {
	// Refs
	const boxRef = useRef<HTMLDivElement>(null);

	// Hooks
	const t = useT();
	useUnitFlow(boxRef, STAGE, shown.map(({ key }) => key).join(" "));

	// Constants
	const [best] = releases;
	const most = releases.reduce((top, { hit }) => Math.max(top, hit.seeders ?? 0), 0);

	return (
		<div ref={boxRef} data-stage={STAGE} className="relative">
			<ul aria-label={t("series.releases.of", { unit: name })} className="m-0 flex list-none flex-col gap-0.5 p-0">
				{shown.map((release) => (
					<ReleaseRow
						page={page}
						most={most}
						key={release.key}
						release={release}
						file={page.mine.get(release.key)}
						best={release === best && releases.length > 1 && (release.hit.seeders ?? 0) > 0}
					/>
				))}
			</ul>
		</div>
	);
}
