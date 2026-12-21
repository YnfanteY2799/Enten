import { useSessionStore } from "@/stores/sessionStore.ts";
import { AnimatePresence, m } from "motion/react";
import { BellSimpleIcon } from "@phosphor-icons/react";
import SidebarIconButton from "./SidebarIconButton.tsx";
import { loadNotificationsPanel } from "@/components/session/utils/loaders.ts";

import type { ReactNode } from "react";

/**
 * Bell with the unread count (RC-12's `s5`). It always opens the notifications panel,
 * never a page. The count pops in and out with a scale, and hides at zero.
 *
 * @example
 * ```tsx
 * <NotificationsBell />
 * ```
 */
export default function NotificationsBell(): ReactNode {
	// Hooks
	const unread = useSessionStore((state) => state.notices.filter((notice) => !notice.read).length);
	const setPanelOpen = useSessionStore((state) => state.setPanelOpen);

	return (
		<SidebarIconButton
			label={unread > 0 ? `Notifications, ${String(unread)} unread` : "Notifications"}
			onIntent={(): void => void loadNotificationsPanel()}
			onClick={(): void => setPanelOpen(true)}
		>
			<BellSimpleIcon className="size-4.5" />
			<AnimatePresence initial={false}>
				{unread > 0 && (
					<m.span
						key="count"
						initial={{ opacity: 0, scale: 0.6 }}
						animate={{ opacity: 1, scale: 1 }}
						exit={{ opacity: 0, scale: 0.6 }}
						transition={{ duration: 0.16 }}
						className="absolute top-1 right-1 grid min-w-4 place-items-center rounded-full bg-primary px-1 text-[9.5px] leading-4 font-bold text-primary-foreground tabular-nums"
					>
						{unread}
					</m.span>
				)}
			</AnimatePresence>
		</SidebarIconButton>
	);
}
