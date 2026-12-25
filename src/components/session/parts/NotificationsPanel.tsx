import { Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import { pathForId } from "@/utils/functions/helpers.ts";
import { useSessionStore } from "@/stores/sessionStore.ts";
import KaomojiEmpty from "@/components/ui/KaomojiEmpty.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import NotificationRow from "./NotificationRow.tsx";
import { useNavigate } from "react-router";

import type { SidebarNotice } from "@/types/common.ts";
import type { ReactNode } from "react";

const TODAY = /\d\d:\d\d/;
const FACES: ReadonlyArray<string> = ["( ˘▽˘)", "(・ω・)", "(￣ω￣)", "(－ω－)", "( ´ ▽ ` )"];

/**
 * The bell's right-hand panel (RC-12's `$ae`): Mincho title with 通知, the last events
 * grouped Today / Earlier, then Settings and Mark all read. Nothing writes notifications before M13 (F10), so it is empty until then.
 *
 * Built on the shared Dialog docked right, so it slides in from the edge on desktop and
 * becomes a bottom sheet on narrow windows. *Settings* opens Downloads, where the one built notification switch is.
 * An "update" event just closes the panel; the update dialog is not built yet.
 *
 * @example
 * ```tsx
 * <NotificationsPanel />
 * ```
 */
export default function NotificationsPanel(): ReactNode {
	// Hooks
	const t = useT();
	const navigate = useNavigate();
	const open = useSessionStore((state) => state.panelOpen);
	const setOpen = useSessionStore((state) => state.setPanelOpen);
	const notices = useSessionStore((state) => state.notices);
	const markAllRead = useSessionStore((state) => state.markAllRead);

	// Constants
	const groups: Array<[string, Array<SidebarNotice>]> = [
		[t("session.notices.today"), notices.filter((notice) => TODAY.test(notice.at))],
		[t("session.notices.earlier"), notices.filter((notice) => !TODAY.test(notice.at))],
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
						{t("session.notices.title")} <span className="text-[12px] tracking-[0.25em] text-primary/80">通知</span>
					</Title>
					<Description>{t("session.notices.about")}</Description>
				</Header>
				<div className="min-h-0 flex-1 overflow-y-auto px-1 pb-3">
					{notices.length === 0 && <KaomojiEmpty kind="notices" faces={FACES} line={t("session.notices.empty")} hint={t("session.notices.emptyHint")} />}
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
							void navigate(pathForId("settings?g=downloads"));
						}}
						className="inline-flex h-9 items-center rounded-full px-4 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-foreground/5 hover:text-foreground"
					>
						{t("settings.title")}
					</button>
					<button
						type="button"
						onClick={markAllRead}
						disabled={!notices.some((notice) => !notice.read)}
						className="inline-flex h-9 items-center rounded-full bg-primary px-4 text-[13px] font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:pointer-events-none disabled:opacity-45"
					>
						{t("session.notices.markAll")}
					</button>
				</Footer>
			</Content>
		</Dialog>
	);
}
