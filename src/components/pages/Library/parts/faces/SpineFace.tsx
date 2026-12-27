import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { drawnProgress, shelfName } from "../../utils/shelf.ts";
import { cn } from "@/utils/functions/helpers.ts";
import GoldSeam from "./GoldSeam.tsx";
import NoteSlip from "./NoteSlip.tsx";
import Track from "./Track.tsx";

import type { FaceProps } from "../ShelfFace.tsx";
import type { ReactNode } from "react";

/** *Spine* 背: the back of a book, as wide as the series is long. A band when something waits, 済 when it is finished. */
export default function SpineFace({ item, compact, show, badge }: FaceProps): ReactNode {
	// Hooks
	const { t, intl } = useIntl();

	// Constants
	const { waiting, done, totalUnits } = item;
	const finished = drawnProgress(item) === 1;
	const count = show.includes("count") && !finished ? intl.formatNumber(totalUnits ?? done) : "";

	return (
		<>
			<span className="lib-spine">
				<GoldSeam on={item.favorite !== null} />
				<NoteSlip note={item.note} />
				<b lang="ja" className={cn(compact && "text-[11.5px]!")}>
					{shelfName(item)}
				</b>
				{badge && waiting > 0 ? (
					<span data-unwatched={waiting} className="lib-band">
						<span>
							{waiting > 999 ? "999+" : waiting}
							<br />
							{t("library.spine.new")}
						</span>
					</span>
				) : finished ? (
					<span lang="ja" className="lib-seal">
						済
					</span>
				) : (
					count !== "" && count !== "0" && <span className="lib-foot">{count}</span>
				)}
			</span>
			<Track progress={show.includes("progress")} />
		</>
	);
}
