import { isLatin, posterName } from "../../utils/face.ts";
import { countText, nextText } from "../../utils/words.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import ShelfPicture from "../ShelfPicture.tsx";
import CountFlag from "./CountFlag.tsx";
import Plank from "./Plank.tsx";

import type { FaceProps } from "../ShelfFace.tsx";
import type { ReactNode } from "react";

/** *Obi* 帯: the cover with the paper band of a Japanese book, which says it all. */
export default function ObiFace({ item, compact, show, badge }: FaceProps): ReactNode {
	// Hooks
	const words = useIntl();

	// Constants
	const native = posterName(item);
	const next = show.includes("next") ? nextText(item, words) : "";
	const count = show.includes("count") ? countText(item, words.t) : "";

	return (
		<>
			<span className="lib-pic">
				<ShelfPicture item={item} className="size-full rounded-[3px]" />
				<CountFlag item={item} badge={badge} />
				<span className="lib-obi" style={compact ? { height: "30%" } : undefined}>
					<b title={item.title} className={compact ? "line-clamp-1" : "line-clamp-2"}>
						{item.title}
					</b>
					{/* Five signs is what a band has room for. */}
					<span lang="ja">{show.includes("native") && !isLatin(native) ? [...native].slice(0, compact ? 3 : 5).join("") : ""}</span>
					<em>
						<span className="truncate">{next}</span>
						<span className="shrink-0">{count}</span>
					</em>
					{show.includes("progress") && <hr />}
				</span>
			</span>
			<Plank progress={show.includes("progress")} />
		</>
	);
}
