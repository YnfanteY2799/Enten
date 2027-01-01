import {
	ArrowLineUpIcon,
	CheckCircleIcon,
	CopyIcon,
	FolderOpenIcon,
	LightningIcon,
	LinkSimpleIcon,
	PauseIcon,
	PlayIcon,
	ProhibitIcon,
	ShieldCheckIcon,
	TrashIcon,
} from "@phosphor-icons/react";
import { MenuItem, MenuRule, MoreButton, RightClickMenu } from "./RowMenuKit.tsx";
import { directCopy, directProgress } from "../utils/directCopy.ts";
import { canPause, canResume, isHeld } from "../utils/index.ts";
import { useDirectStats } from "../utils/liveStats.ts";
import { fullTitle, type ReleaseName } from "../utils/queueOrder.ts";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import DitherProgress from "./DitherProgress.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import RoundButton from "./RoundButton.tsx";
import SeriesTile from "./SeriesTile.tsx";
import Chip from "@/components/ui/Chip.tsx";

import type { DirectTransfer } from "@/api/Direct/index.ts";
import type { DirectCommands } from "../utils/useDirectCommands.ts";
import type { InkMotion } from "../utils/ditherLine.ts";
import type { ReactNode } from "react";

type DirectRowProps = {
	transfer: DirectTransfer;
	/** `undefined` while the file name is being read. */
	name: ReleaseName | undefined;
	/** Files that start before this one, while it is queued. */
	ahead: number | undefined;
	/** Pause all, the VPN guard or the battery keeps every one of them waiting. */
	held: boolean;
	/** Files at once from one host. */
	perHost: number;
	commands: DirectCommands;
};

function DirectMenuItems({ transfer, title, ahead, commands }: Pick<DirectRowProps, "transfer" | "ahead" | "commands"> & { title: string }): ReactNode {
	// Hooks
	const t = useT();
	const { value: safety } = useSettingsSlice("safety");

	return (
		<>
			{transfer.state === "queued" && ahead !== 0 && (
				<MenuItem icon={ArrowLineUpIcon} onClick={(): void => commands.moveFirst(transfer.id)}>
					{t("downloads.row.front")}
				</MenuItem>
			)}
			{transfer.state === "completed" && (
				<MenuItem icon={FolderOpenIcon} onClick={(): void => commands.openFolder(transfer)}>
					{t("downloads.menu.folder")}
				</MenuItem>
			)}
			<MenuItem icon={LinkSimpleIcon} onClick={(): void => commands.copy(transfer.url)}>
				{t("downloads.direct.menu.copyLink")}
			</MenuItem>
			<MenuItem icon={CopyIcon} onClick={(): void => commands.copy(transfer.name)}>
				{t("downloads.menu.copyName")}
			</MenuItem>
			<MenuRule />
			{safety.hashList && transfer.state === "completed" && (
				<MenuItem icon={ProhibitIcon} onClick={(): void => commands.markBad(transfer.id, title)}>
					{t("safety.bad.action")}
				</MenuItem>
			)}
			<MenuItem icon={TrashIcon} onClick={(): void => commands.askRemove(transfer.id)} className="text-destructive">
				{t("downloads.menu.remove")}
			</MenuItem>
		</>
	);
}

/** The line of ink, while not all of it is here. One that waits and has nothing yet gets none. */
function DirectInk({ transfer, fraction, label }: { transfer: DirectTransfer; fraction: number | null; label: string }): ReactNode {
	// Constants
	const { state } = transfer;
	const isArriving = state === "downloading" || state === "scanning";
	const moving: InkMotion = state === "downloading" && fraction !== null ? "flow" : "scan";
	const motion = isArriving ? moving : "still";

	if (state === "completed" || isHeld(transfer, state) || (!isArriving && (fraction ?? 0) <= 0)) return null;

	return (
		<DitherProgress
			label={label}
			motion={motion}
			fraction={fraction}
			rows={motion === "still" ? 5 : 8}
			className={cn("my-0.5", motion === "still" ? "text-muted-foreground" : "text-primary")}
		/>
	);
}

/**
 * One file that comes straight from a host: what it is, which host, and its line of ink.
 *
 * @example
 * ```tsx
 * <DirectRow transfer={row} name={{ series: "Frieren", unit: "E29" }} ahead={undefined} held={false} perHost={1} commands={commands} />
 * ```
 */
export default function DirectRow({ transfer, name, ahead, held, perHost, commands }: DirectRowProps): ReactNode {
	// Hooks
	const t = useT();
	const stats = useDirectStats(transfer.id);

	// Constants
	const { id, state, host } = transfer;
	const busy = commands.busyId === id;
	const title = fullTitle(name, transfer.name);
	const { fraction } = directProgress(transfer, stats);
	const { sentence, facts } = directCopy({ transfer, stats, ahead, held, perHost, t });
	const items = <DirectMenuItems transfer={transfer} title={title} ahead={ahead} commands={commands} />;

	return (
		<RightClickMenu
			items={items}
			row={
				<div
					data-state={state}
					className="flex items-center gap-4 rounded-2xl px-2.5 py-3.5 transition-colors hover:bg-foreground/3 data-popup-open:bg-foreground/5"
				/>
			}
		>
			<span className="relative shrink-0">
				<SeriesTile id={`direct-${id}`} />
				<span
					aria-hidden
					className="absolute -end-1.5 -bottom-1.5 grid size-6 place-items-center rounded-full bg-foreground text-background ring-2 ring-background"
				>
					<LinkSimpleIcon weight="bold" className="size-3.5" />
				</span>
			</span>
			<div className="flex min-w-0 flex-1 flex-col gap-1.5">
				<div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
					<h3 title={transfer.name} className="max-w-full min-w-0 truncate font-heading text-[17.5px] leading-snug font-bold tracking-tight">
						{title}
					</h3>
					<span className="max-w-full truncate text-[12.5px] text-muted-foreground">{t("downloads.direct.row.from", { host })}</span>
					{transfer.boosted && (
						<Chip className="inline-flex items-center gap-1 self-center bg-primary/12 text-primary">
							<LightningIcon aria-hidden weight="fill" className="size-3" />
							{t("downloads.chip.boosted")}
						</Chip>
					)}
				</div>
				<p className="text-[13.5px] leading-snug text-foreground/85">{sentence}</p>
				<DirectInk transfer={transfer} fraction={fraction} label={title} />
				{facts.length > 0 && <p className="text-[12.5px] leading-snug text-muted-foreground tabular-nums">{facts.join(" · ")}</p>}
			</div>
			{state === "completed" && <CheckCircleIcon aria-hidden weight="fill" className="size-5.5 shrink-0 text-emerald-700 dark:text-emerald-400" />}
			<div className="flex shrink-0 items-center gap-1">
				{state !== "scanning" && canPause(state) && (
					<RoundButton icon={PauseIcon} name={title} busy={busy} onClick={(): void => commands.pause(id)} label={t("downloads.row.pause")} />
				)}
				{isHeld(transfer, state) && (
					<RoundButton icon={ShieldCheckIcon} name={title} busy={busy} onClick={(): void => commands.checkAgain(id)} label={t("downloads.held.again")} />
				)}
				{canResume(transfer, state) && (
					<RoundButton
						icon={PlayIcon}
						name={title}
						busy={busy}
						onClick={(): void => commands.resume(id)}
						label={t(state === "error" ? "downloads.row.retry" : "downloads.row.resume")}
					/>
				)}
				<MoreButton name={title} busy={busy}>
					{items}
				</MoreButton>
			</div>
		</RightClickMenu>
	);
}
