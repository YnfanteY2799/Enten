import ShelfPicture from "../ShelfPicture.tsx";
import CountFlag from "./CountFlag.tsx";
import FaceLabel from "./FaceLabel.tsx";
import InkCover from "./InkCover.tsx";
import Plank from "./Plank.tsx";

import type { FaceProps } from "../ShelfFace.tsx";
import type { ReactNode } from "react";

/** *Print* 版: the cover in two inks. Its colour spreads from where you point. */
export default function PrintFace({ item, compact, show, badge }: FaceProps): ReactNode {
	return (
		<>
			<span className="lib-pic">
				<InkCover item={item} />
				<span className="lib-colour">
					<ShelfPicture item={item} className="size-full" />
				</span>
				<CountFlag item={item} badge={badge} />
			</span>
			<Plank progress={show.includes("progress")} />
			{!compact && <FaceLabel item={item} show={show} />}
		</>
	);
}
