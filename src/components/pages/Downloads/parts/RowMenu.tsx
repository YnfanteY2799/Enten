import {
	ArrowLineDownIcon,
	ArrowLineUpIcon,
	BookOpenIcon,
	CopyIcon,
	FolderOpenIcon,
	InfoIcon,
	LightningIcon,
	MagnetIcon,
	PauseIcon,
	PlayIcon,
	ProhibitIcon,
	ShieldCheckIcon,
	TrashIcon,
} from "@phosphor-icons/react";
import { TRANSFER_PRIORITIES, canResume, isHeld } from "../utils/index.ts";
import { MenuItem, MenuRule, MoreButton, RightClickMenu } from "./RowMenuKit.tsx";
import useCanWatch from "../utils/useCanWatch.ts";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { Menu } from "@base-ui/react/menu";

import type { Torrent, TorrentState, TransferPriority } from "@/api/Torrents/index.ts";
import type { RowCommands } from "../utils/useRowCommands.ts";
import type { ReactElement, ReactNode } from "react";

type RowMenuProps = {
	torrent: Torrent;
	state: TorrentState;
	/** What the row is called, for the button's name. */
	name: string;
	/** Torrents that start before this one, while it is queued. */
	ahead: number | undefined;
	busy: boolean;
	commands: RowCommands;
};

/** Only for one that waits for its turn: take it out of the line, or move it in it. */
function QueuedItems({ id, ahead, commands }: Pick<RowMenuProps, "ahead" | "commands"> & { id: number }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<>
			<MenuItem icon={PauseIcon} onClick={(): void => commands.pause(id)}>
				{t("downloads.row.pause")}
			</MenuItem>
			{ahead !== 0 && (
				<MenuItem icon={ArrowLineUpIcon} onClick={(): void => commands.moveToEnd(id, "front")}>
					{t("downloads.row.front")}
				</MenuItem>
			)}
			<MenuItem icon={ArrowLineDownIcon} onClick={(): void => commands.moveToEnd(id, "back")}>
				{t("downloads.menu.back")}
			</MenuItem>
		</>
	);
}

function MenuItems({ torrent, state, ahead, commands }: Omit<RowMenuProps, "name" | "busy">): ReactNode {
	// Hooks
	const t = useT();
	const canWatch = useCanWatch();
	const { value: safety } = useSettingsSlice("safety");

	// Constants
	const { id, options } = torrent;
	const opens = canWatch(torrent, state);
	const isHere = torrent.completedAt !== null && !isHeld(torrent, state);
	const waits = state === "queued" || (canResume(torrent, state) && torrent.completedAt === null);

	return (
		<>
			{opens && (
				<MenuItem icon={opens === "read" ? BookOpenIcon : PlayIcon} onClick={(): void => commands.watchNow(id, opens)}>
					{t(`downloads.menu.${opens}`)}
				</MenuItem>
			)}
			<MenuItem icon={InfoIcon} onClick={(): void => commands.open(id)}>
				{t("downloads.menu.details")}
			</MenuItem>
			{isHeld(torrent, state) && (
				<MenuItem icon={ShieldCheckIcon} onClick={(): void => commands.checkAgain(id)}>
					{t("downloads.held.again")}
				</MenuItem>
			)}
			{waits && state !== "error" && (
				<MenuItem icon={LightningIcon} onClick={(): void => commands.startNow(id)}>
					{t("downloads.menu.startNow")}
				</MenuItem>
			)}
			{state === "queued" && <QueuedItems id={id} ahead={ahead} commands={commands} />}
			{(waits || state === "downloading") && (
				<>
					<MenuRule />
					<Menu.RadioGroup value={options.priority} onValueChange={(next: TransferPriority): void => commands.setPriority(id, next)}>
						<Menu.Group>
							<Menu.GroupLabel className="px-2.5 pt-0.5 pb-1 text-[11.5px] font-medium text-muted-foreground">
								{t("downloads.options.priority")}
							</Menu.GroupLabel>
							<div className="flex gap-1 px-1 pb-1">
								{TRANSFER_PRIORITIES.map((priority) => (
									<Menu.RadioItem
										key={priority}
										value={priority}
										closeOnClick
										className="flex h-7.5 flex-1 cursor-default items-center justify-center rounded-full px-2.5 text-[12.5px] font-medium outline-none select-none data-highlighted:not-data-checked:bg-foreground/8 data-checked:bg-foreground data-checked:text-background"
									>
										{t(`downloads.options.priority.${priority}`)}
									</Menu.RadioItem>
								))}
							</div>
						</Menu.Group>
					</Menu.RadioGroup>
				</>
			)}
			<MenuRule />
			{isHere && (
				<MenuItem icon={FolderOpenIcon} onClick={(): void => commands.openFolder(id)}>
					{t("downloads.menu.folder")}
				</MenuItem>
			)}
			<MenuItem icon={MagnetIcon} onClick={(): void => commands.copyMagnet(id)}>
				{t("downloads.menu.copyMagnet")}
			</MenuItem>
			<MenuItem icon={CopyIcon} onClick={(): void => commands.copyName(id)}>
				{t("downloads.menu.copyName")}
			</MenuItem>
			<MenuRule />
			{safety.hashList && isHere && (
				<MenuItem icon={ProhibitIcon} onClick={(): void => commands.markBad(id)}>
					{t("safety.bad.action")}
				</MenuItem>
			)}
			<MenuItem icon={TrashIcon} onClick={(): void => commands.remove(id)} className="text-destructive">
				{t("downloads.menu.remove")}
			</MenuItem>
		</>
	);
}

/**
 * The three dots at the end of a row: what it can do besides pause and resume.
 *
 * @example
 * ```tsx
 * <RowMenuButton torrent={row} state="queued" name="Dandadan · E20" ahead={0} busy={false} commands={commands} />
 * ```
 */
export function RowMenuButton({ name, busy, ...items }: RowMenuProps): ReactNode {
	return (
		<MoreButton name={name} busy={busy}>
			<MenuItems {...items} />
		</MoreButton>
	);
}

/**
 * The same menu on a right click, or a long press, anywhere on the row.
 *
 * @example
 * ```tsx
 * <RowContextMenu torrent={row} state={state} ahead={0} commands={commands} row={<div className="…" />}>{content}</RowContextMenu>
 * ```
 */
export function RowContextMenu({ row, children, ...items }: Omit<RowMenuProps, "name" | "busy"> & { row: ReactElement; children: ReactNode }): ReactNode {
	return (
		<RightClickMenu row={row} items={<MenuItems {...items} />}>
			{children}
		</RightClickMenu>
	);
}
