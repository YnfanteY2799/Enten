import { useSessionStore } from "@/stores/sessionStore.ts";
import { AnimatePresence, m } from "motion/react";
import { BellSimpleIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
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
	const t = useT();

	return (
		<SidebarIconButton
			label={t("sidebar.notifications", { count: unread })}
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
						className="absolute -top-1 -right-0.5 grid min-w-3.5 place-items-center rounded-full bg-primary px-0.75 text-[9px] leading-3.5 font-bold text-primary-foreground tabular-nums group-data-[collapsed]/sidebar:top-1 group-data-[collapsed]/sidebar:right-1"
					>
						{unread}
					</m.span>
				)}
			</AnimatePresence>
		</SidebarIconButton>
	);
}
