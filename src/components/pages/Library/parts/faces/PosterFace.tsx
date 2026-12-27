import ShelfPicture from "../ShelfPicture.tsx";
import CountFlag from "./CountFlag.tsx";
import FaceLabel from "./FaceLabel.tsx";
import Track from "./Track.tsx";

import type { FaceProps } from "../ShelfFace.tsx";
import type { ReactNode } from "react";

/** *Poster*: the cover with your progress under it. */
export default function PosterFace({ item, compact, show, badge }: FaceProps): ReactNode {
	return (
		<>
			<span className="lib-pic">
				<ShelfPicture item={item} className="size-full" />
				<CountFlag item={item} badge={badge} />
			</span>
			<Track progress={show.includes("progress")} />
			{!compact && <FaceLabel item={item} show={show} />}
		</>
	);
}
