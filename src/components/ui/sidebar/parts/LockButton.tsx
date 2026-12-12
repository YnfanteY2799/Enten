import { useSidebarSession } from "../utils/sidebarPlaceholders.ts";
import { LockKeyIcon } from "@phosphor-icons/react";
import SidebarIconButton from "./SidebarIconButton.tsx";

import type { ReactNode } from "react";

/**
 * "Lock now" button (RC-12's `coe`). RC-12 renders it only while the app lock is on,
 * and so does this.
 *
 * @example
 * ```tsx
 * <LockButton />
 * ```
 */
export default function LockButton(): ReactNode {
	// Hooks
	const enabled = useSidebarSession((state) => state.lockEnabled);
	const lock = useSidebarSession((state) => state.lock);

	return (
		enabled && (
			<SidebarIconButton label="Lock now" shortcut="⌘L" onClick={lock}>
				<LockKeyIcon className="size-4.5" />
			</SidebarIconButton>
		)
	);
}
