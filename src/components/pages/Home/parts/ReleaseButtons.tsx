import { FolderAction, GetAction, Yours, type ReleaseGet } from "./ReleaseActions.tsx";
import type useOnDisk from "../utils/useOnDisk.ts";

import type { HomeBlockItem } from "@/api/Home/index.ts";
import type { ReactNode } from "react";

type ReleaseButtonsProps = {
	item: HomeBlockItem;
	/** For a release a source lists. */
	get: ReleaseGet | undefined;
	onDisk: ReturnType<typeof useOnDisk>;
	small?: boolean;
	/** The folder button says so in words. */
	named?: boolean;
};

/**
 * What can be done with a release: get it, or see that it is yours; and open the folder of a download, unless it did not pass its check.
 *
 * @example
 * ```tsx
 * <ReleaseButtons small item={item} get={get} onDisk={onDisk} />
 * ```
 */
export default function ReleaseButtons({ item, get, onDisk, small, named }: ReleaseButtonsProps): ReactNode {
	// Constants
	const { release, torrentId, title } = item;

	return (
		<>
			{onDisk ? <Yours small={small} onDisk={onDisk} title={title} /> : release && get && <GetAction small={small} item={item} get={get} />}
			{torrentId !== undefined && item.safetyBadge !== "blocked" && <FolderAction small={small} named={named} torrentId={torrentId} title={title} />}
		</>
	);
}
