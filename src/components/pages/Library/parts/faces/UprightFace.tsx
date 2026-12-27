import { isLatin, lengthOf, posterName } from "../../utils/face.ts";
import ShelfPicture from "../ShelfPicture.tsx";
import CountFlag from "./CountFlag.tsx";
import FaceLabel from "./FaceLabel.tsx";
import Track from "./Track.tsx";

import type { FaceProps } from "../ShelfFace.tsx";
import type { CSSProperties, ReactNode } from "react";

/** *Upright* 縦: the Japanese name as a poster, beside a strip of the cover. */
export default function UprightFace({ item, compact, show, badge }: FaceProps): ReactNode {
	// Constants
	const name = posterName(item);
	const length = Math.max(3, lengthOf(name));

	return (
		<>
			<span className="lib-upright">
				<ShelfPicture item={item} className="lib-strip absolute! inset-y-0 left-0 w-[44%]" />
				<b lang={isLatin(name) ? undefined : "ja"} style={{ "--n": Math.min(26, length) } as CSSProperties}>
					{name}
				</b>
				<CountFlag item={item} badge={badge} />
			</span>
			<Track progress={show.includes("progress")} />
			{!compact && <FaceLabel item={item} show={show} />}
		</>
	);
}
