import { Close, Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import useQueue, { firstOf, targetOfQueued } from "@/components/session/utils/useQueue.ts";
import { clockText } from "@/components/session/utils/players.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import usePlay from "@/components/session/utils/usePlay.ts";
import { longText, unitName } from "../../utils/words.ts";
import { minutesOf } from "../../utils/queue.ts";
import useShield from "@/utils/hooks/useShield.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { PlayIcon, XIcon } from "@phosphor-icons/react";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { cn } from "@/utils/functions/helpers.ts";
import SortLines from "../SortLines.tsx";

import type { Queued } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

const SMALL = cn(
	FOCUS_RING,
	"grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/8 hover:text-foreground",
);

function QueueBody({ onClose }: { onClose: () => void }): ReactNode {
	// Hooks
	const { t, intl } = useIntl();
	const play = usePlay();
	const { queue, order, remove, clear } = useQueue();
	const shield = useShield("anime");

	// Constants
	const minutes = minutesOf(queue);
	const first = firstOf(queue, null);

	// Functions
	function start(one: Queued): void {
		const target = targetOfQueued(one);
		if (!target) return;
		play(target);
		onClose();
	}

	function nameOf(one: Queued): string {
		return `${one.series} ${unitName(one, t)}`;
	}

	function factsOf({ seriesId, kind, number, title: own, fraction, durationS, positionS, fileId }: Queued): string {
		const title = shield.titleOf({ seriesId, kind, number, title: own, seen: fraction > 0 });
		const left = positionS !== null && positionS >= 5 ? t("queue.from", { at: clockText(positionS) }) : null;
		return [unitName({ kind, number }, t), title, fileId === null ? t("queue.away") : durationS && longText(Math.round(durationS / 60), t), left]
			.filter(Boolean)
			.join(" · ");
	}

	return (
		<>
			<Header className="shrink-0 gap-0">
				<Title className="font-heading text-[24px] leading-tight font-bold tracking-tight">{t("queue.title")}</Title>
				<Description className="mt-2 text-[14px] leading-relaxed text-pretty text-muted-foreground">{t("queue.body")}</Description>
			</Header>
			<div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1 pt-4">
				{queue.length === 0 ? (
					<p className="pb-4 text-[14px] text-pretty text-muted-foreground">{t("queue.empty")}</p>
				) : (
					<SortLines
						onReorder={order}
						label={t("queue.title")}
						hint={
							minutes > 0
								? t("queue.long", {
										count: queue.length,
										long: longText(minutes, t),
										at: intl.formatTime(Date.now() + minutes * 60_000, { hour: "numeric", minute: "2-digit" }),
									})
								: t("queue.count", { count: queue.length })
						}
						lines={queue.map((one) => ({
							id: one.unitId,
							title: one.series,
							facts: factsOf(one),
							picture: (
								<span
									style={{ backgroundColor: one.coverColor ?? undefined }}
									className="h-14 w-10 shrink-0 overflow-hidden rounded-[7px] bg-primary/12 ring-1 ring-foreground/10"
								>
									{one.cover && (
										<img src={one.cover} alt="" decoding="async" draggable={false} referrerPolicy="no-referrer" className="size-full object-cover" />
									)}
								</span>
							),
							actions: (
								<>
									{one.fileId !== null && (
										<button
											type="button"
											onClick={(): void => start(one)}
											title={t("queue.play")}
											aria-label={t("queue.play.label", { name: nameOf(one) })}
											className={SMALL}
										>
											<PlayIcon aria-hidden weight="fill" className="size-4" />
										</button>
									)}
									<button
										type="button"
										title={t("queue.remove")}
										aria-label={t("queue.remove.label", { name: nameOf(one) })}
										onClick={(): void => remove(one.unitId, nameOf(one))}
										className={SMALL}
									>
										<XIcon aria-hidden weight="bold" className="size-4" />
									</button>
								</>
							),
						}))}
					/>
				)}
			</div>
			<Footer className="shrink-0 items-center justify-end gap-2 pt-4">
				{queue.length > 0 && (
					<Button type="button" variant="ghost" data-queue-clear onClick={clear} className="me-auto h-9 rounded-full px-4 text-[13px]">
						{t("queue.clear")}
					</Button>
				)}
				<Close
					render={
						<Button type="button" variant="ghost" className="h-9 rounded-full px-4 text-[13px]">
							{t("dialog.close")}
						</Button>
					}
				/>
				{first && (
					<Button type="button" data-queue-start onClick={(): void => start(first)} className="h-9 rounded-full px-5 text-[13px]">
						{t("queue.start")}
					</Button>
				)}
			</Footer>
		</>
	);
}

/**
 * The play queue (D-93): what plays, one after the other, whatever series it is of. Drag it into order, take one out, or start.
 *
 * @example
 * ```tsx
 * <QueueDialog open={open} onOpenChange={setOpen} />
 * ```
 */
export default function QueueDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }): ReactNode {
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content
				size="lg"
				open={open}
				dismissible
				backdrop="blur"
				position="center"
				onOpenChange={onOpenChange}
				className="flex max-h-[min(760px,88dvh)] flex-col"
			>
				{open && <QueueBody onClose={(): void => onOpenChange(false)} />}
			</Content>
		</Dialog>
	);
}
