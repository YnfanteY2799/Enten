import { drawnProgress } from "../../utils/shelf.ts";
import ShelfPicture from "../ShelfPicture.tsx";
import CountFlag from "./CountFlag.tsx";
import FaceLabel from "./FaceLabel.tsx";
import Track from "./Track.tsx";

import type { FaceProps } from "../ShelfFace.tsx";
import type { CSSProperties, ReactNode } from "react";

/** *Foil* 箔: a trading card with waves of foil that catch the light. Its edge is silver, and gold once you finished it. */
export default function FoilFace({ item, compact, show, badge }: FaceProps): ReactNode {
	return (
		<>
			<span className="lib-foil" style={{ "--foil": drawnProgress(item) === 1 ? "#c9a24e" : "#b9bcc4" } as CSSProperties}>
				<span>
					<ShelfPicture item={item} className="size-full" />
					<span aria-hidden className="lib-sheen" />
					<span aria-hidden className="lib-glare" />
					<CountFlag item={item} badge={badge} />
				</span>
			</span>
			<Track progress={show.includes("progress")} />
			{!compact && <FaceLabel item={item} show={show} />}
		</>
	);
}
