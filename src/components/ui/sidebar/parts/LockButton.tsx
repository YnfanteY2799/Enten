import { useSessionStore } from "@/stores/sessionStore.ts";
import { LockKeyIcon } from "@phosphor-icons/react";
import { shortcutLabel } from "../utils/utils.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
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
	const t = useT();

	return (
		enabled && (
			<SidebarIconButton label={t("settings.security.lockNow")} shortcut={shortcutLabel("L")} onClick={lock}>
				<LockKeyIcon className="size-4.5" />
			</SidebarIconButton>
		)
	);
}
