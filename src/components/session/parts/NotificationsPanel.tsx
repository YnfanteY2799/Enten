import { Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import { useSessionStore } from "@/stores/sessionStore.ts";
import NotificationRow from "./NotificationRow.tsx";
import { pathForId } from "@/components/ui/sidebar/utils/utils.ts";
import { useNavigate } from "react-router";

import type { SidebarNotice } from "@/components/ui/sidebar/utils/utils.ts";
import type { ReactNode } from "react";

const TODAY = /\d\d:\d\d/;

/**
 * The bell's right-hand panel (RC-12's `$ae`): Mincho title with 通知, the last events
 * grouped Today / Earlier, then Settings and Mark all read.
 *
 * Built on the shared Dialog docked right, so it slides in from the edge on desktop and
 * becomes a bottom sheet on narrow windows. The quiet-hours text is placeholder copy.
 * An "update" event just closes the panel; the update dialog is not built yet.
 *
 * @example
 * ```tsx
 * <NotificationsPanel />
 * ```
 */
export default function NotificationsPanel(): ReactNode {
	// Hooks
	const navigate = useNavigate();
	const open = useSessionStore((state) => state.panelOpen);
	const setOpen = useSessionStore((state) => state.setPanelOpen);
	const notices = useSessionStore((state) => state.notices);
	const markAllRead = useSessionStore((state) => state.markAllRead);

	// Constants
	const groups: Array<[string, Array<SidebarNotice>]> = [
		["Today", notices.filter((notice) => TODAY.test(notice.at))],
		["Earlier", notices.filter((notice) => !TODAY.test(notice.at))],
	];

	// Functions
	function go(notice: SidebarNotice): void {
		setOpen(false);
		if (notice.to !== undefined) void navigate(pathForId(notice.to));
	}

	return (
		<Dialog open={open} onOpenChange={setOpen}>
			<Content open={open} onOpenChange={setOpen} position="right" size="lg" showCloseButton dismissible backdrop="blur" className="flex max-h-dvh flex-col">
				<Header>
					<Title className="flex items-baseline gap-2.5 font-heading text-[26px] font-bold">
						Notifications <span className="text-[12px] tracking-[0.25em] text-primary/80">通知</span>
					</Title>
					<Description>The last 50 events. Quiet hours 23:00–08:00. Incognito series never show their titles.</Description>
				</Header>
				<div className="min-h-0 flex-1 overflow-y-auto px-1 pb-3">
					{groups.map(([label, list]) =>
						list.length === 0 ? null : (
							<section key={label} className="mb-3">
								<h3 className="px-3 pb-1 text-[11px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">{label}</h3>
								{list.map((notice) => (
									<NotificationRow key={notice.id} notice={notice} onGo={(): void => go(notice)} />
								))}
							</section>
						),
					)}
				</div>
				<Footer>
					<button
						type="button"
						onClick={(): void => {
							setOpen(false);
							void navigate(pathForId("settings?g=notifications"));
						}}
						className="inline-flex h-9 items-center rounded-full px-4 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-foreground/5 hover:text-foreground"
					>
						Settings
					</button>
					<button
						type="button"
						onClick={markAllRead}
						className="inline-flex h-9 items-center rounded-full bg-primary px-4 text-[13px] font-medium text-primary-foreground transition-opacity hover:opacity-90"
					>
						Mark all read
					</button>
				</Footer>
			</Content>
		</Dialog>
	);
}
