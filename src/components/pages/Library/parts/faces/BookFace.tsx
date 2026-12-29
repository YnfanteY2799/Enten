import { countText, factsText, genresText, unitName } from "../../utils/words.ts";
import { drawnProgress, shelfName } from "../../utils/shelf.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import ShelfPicture from "../ShelfPicture.tsx";
import CountFlag from "./CountFlag.tsx";
import FaceLabel from "./FaceLabel.tsx";

import type { FaceProps } from "../ShelfFace.tsx";
import type { ReactNode } from "react";

/** *Book* 本: in 3D, and as thick as the series is long. It turns to you and opens on a page with the next episode. */
export default function BookFace({ item, compact, show, badge }: FaceProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { title, studio, next } = item;

	return (
		<>
			<span className="lib-book">
				<span className="lib-volume">
					<span className="lib-backside" />
					<span className="lib-paper-edge" />
					<span className="lib-page">
						<b className="line-clamp-3">{title}</b>
						<span className="line-clamp-2">{[factsText(item, t), studio].filter(Boolean).join(" · ")}</span>
						<span className="line-clamp-2">{genresText(item, t)}</span>
						<strong>{drawnProgress(item) === 1 ? "済" : next ? unitName({ kind: next.kind, number: next.number }, t) : ""}</strong>
						<span>{countText(item, t)}</span>
					</span>
					<span className="lib-binding">
						<b lang="ja">{shelfName(item)}</b>
					</span>
					<span className="lib-front">
						<span>
							<ShelfPicture item={item} className="size-full rounded-r-[3px]" />
							<CountFlag item={item} badge={badge} />
						</span>
						<span className="lib-inside" />
					</span>
				</span>
			</span>
			{!compact && <FaceLabel item={item} show={show} />}
		</>
	);
}
