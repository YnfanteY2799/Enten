import ShelfPicture from "../ShelfPicture.tsx";
import CountFlag from "./CountFlag.tsx";
import FaceLabel from "./FaceLabel.tsx";
import Track from "./Track.tsx";

import type { FaceProps } from "../ShelfFace.tsx";
import type { ReactNode } from "react";

/** *Depth* 奥: the art, the cover and the name at three distances. They shift as you move. */
export default function DepthFace({ item, compact, show, badge }: FaceProps): ReactNode {
	return (
		<>
			<span className="lib-depth">
				<span>
					<span className="lib-far">
						<ShelfPicture wide item={item} className="absolute!" />
					</span>
					<span className="lib-near">
						<ShelfPicture item={item} className="size-full" />
						<CountFlag item={item} badge={badge} />
					</span>
					<span title={item.title} className="lib-name line-clamp-2">
						{item.title}
					</span>
				</span>
			</span>
			<Track progress={show.includes("progress")} />
			{!compact && <FaceLabel bare item={item} show={show} />}
		</>
	);
}
