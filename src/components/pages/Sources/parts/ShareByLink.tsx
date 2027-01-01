import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import ShareListDialog from "./ShareListDialog.tsx";
import { parseShareTab } from "../utils/index.ts";
import { useState, type ReactNode } from "react";

/**
 * Share, as the address says: `&share=export|import` opens it on that side, and closing it takes that out again.
 *
 * @example
 * ```tsx
 * <ShareByLink onApplied={refresh} />
 * ```
 */
export default function ShareByLink({ onApplied }: { onApplied: () => void }): ReactNode {
	// Hooks
	const [searchParams, patchParams] = useUrlParams();

	// Constants
	const shareTab = parseShareTab(searchParams.get("share"));

	// State
	// Each opening of Share starts afresh (a new key), and the key holds while it closes so it can animate out.
	const [shareEpoch, setShareEpoch] = useState<number>(0);
	const [lastShareTab, setLastShareTab] = useState(shareTab);
	if (shareTab !== lastShareTab) {
		setLastShareTab(shareTab);
		if (lastShareTab === null) setShareEpoch(shareEpoch + 1);
	}

	return (
		<ShareListDialog
			key={shareEpoch}
			open={shareTab !== null}
			initialTab={shareTab ?? "export"}
			onOpenChange={(open: boolean): void => {
				if (!open) patchParams({ share: null });
			}}
			onApplied={onApplied}
		/>
	);
}
