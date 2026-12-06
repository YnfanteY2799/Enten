import TransferDetailList from "./TransferDetailList.tsx";
import FlyoutFollowingBody from "./FlyoutFollowingBody.tsx";
import FlyoutSourcesBody from "./FlyoutSourcesBody.tsx";
import FlyoutLibraryBody from "./FlyoutLibraryBody.tsx";
import FlyoutSearchBody from "./FlyoutSearchBody.tsx";
import TransferGlance from "./TransferGlance.tsx";
import FlyoutSyncBody from "./FlyoutSyncBody.tsx";

import type { FlyoutKind, SidebarData } from "../utils/types.ts";
import type { ReactNode } from "react";

type FlyoutBodyProps = { kind: FlyoutKind; data: SidebarData };

/**
 * Kind-specific rows inside a rail flyout. The header already carries the
 * summary line, so bodies only list things. Plain `tooltip` items have no body.
 *
 * Trap: every row is a `FlyoutRow` so the stagger replays when the card swaps items.
 *
 * @example
 * ```tsx
 * <FlyoutBody kind={item.flyout ?? "tooltip"} data={data} />
 * ```
 */
export default function FlyoutBody({ kind, data }: FlyoutBodyProps): ReactNode {
	switch (kind) {
		case "downloads":
			return <TransferGlance transfers={data.transfers} />;
		case "transfer-detail":
			return <TransferDetailList transfers={data.transfers} />;
		case "search":
			return <FlyoutSearchBody data={data} />;
		case "following":
			return <FlyoutFollowingBody data={data} />;
		case "library":
			return <FlyoutLibraryBody data={data} />;
		case "sources":
			return <FlyoutSourcesBody data={data} />;
		case "sync":
			return <FlyoutSyncBody data={data} />;
		default:
			return null;
	}
}
