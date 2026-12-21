import { useSessionStore } from "@/stores/sessionStore.ts";
import { LockKeyIcon } from "@phosphor-icons/react";
import { shortcutLabel } from "../utils/utils.ts";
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
	const enabled = useSessionStore((state) => state.lockEnabled);
	const lock = useSessionStore((state) => state.lock);

	return (
		enabled && (
			<SidebarIconButton label="Lock now" shortcut={shortcutLabel("L")} onClick={lock}>
				<LockKeyIcon className="size-4.5" />
			</SidebarIconButton>
		)
	);
}
