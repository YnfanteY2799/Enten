import { drawnProgress } from "../../utils/shelf.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { countText } from "../../utils/words.ts";
import ShelfPicture from "../ShelfPicture.tsx";
import CountFlag from "./CountFlag.tsx";
import FaceLabel from "./FaceLabel.tsx";

import type { LibraryItem } from "@/api/Library/index.ts";
import type { ComponentType, ReactNode } from "react";
import type { FaceProps } from "../ShelfFace.tsx";

/** `level`: how high the water stands, 0 to 1. */
export type WaterProps = { item: LibraryItem; level: number };

/**
 * A cover that stands in water: dry when you have not started, under it whole when you are done. `Water` paints it.
 *
 * @example
 * ```tsx
 * <WetFace {...props} Water={Sea} />
 * ```
 */
export default function WetFace({ item, compact, show, badge, Water }: FaceProps & { Water: ComponentType<WaterProps> }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const level = drawnProgress(item);
	const told = show.includes("progress");

	return (
		<>
			<span className="lib-pic isolate">
				<ShelfPicture item={item} className="size-full" />
				{level > 0 && told && <Water item={item} level={level} />}
				<CountFlag item={item} badge={badge} />
				{level < 1 && !compact && told && countText(item, t) !== "" && (
					<span className="absolute right-2 bottom-2 rounded-full bg-black/60 px-2 py-0.5 text-[12px] font-bold text-white tabular-nums">
						{countText(item, t)}
					</span>
				)}
			</span>
			{!compact && <FaceLabel item={item} show={show} />}
		</>
	);
}
