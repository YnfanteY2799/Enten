import { BookOpenIcon, FolderOpenIcon, PauseIcon, PlayIcon, ShieldCheckIcon } from "@phosphor-icons/react";
import { Footer } from "@/components/ui/animated/overlay/dialog/index.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { canPause, canResume, isHeld } from "../utils/index.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import useCanWatch from "../utils/useCanWatch.ts";

import type { RowCommands } from "../utils/useRowCommands.ts";
import type { Torrent, TorrentState } from "@/api/Torrents/index.ts";
import type { ReactNode } from "react";

const BUTTON = "h-9 rounded-full px-4 text-[13px]";

type DetailActionsProps = {
	torrent: Torrent;
	state: TorrentState;
	busy: boolean;
	commands: RowCommands;
};

/**
 * What can be done with the download that is open, along the foot of its sheet.
 *
 * @example
 * ```tsx
 * <DetailActions torrent={torrent} state="paused" busy={false} commands={commands} />
 * ```
 */
export default function DetailActions({ torrent, state, busy, commands }: DetailActionsProps): ReactNode {
	// Hooks
	const t = useT();
	const canWatch = useCanWatch();

	// Constants
	const opens = canWatch(torrent, state);

	return (
		<Footer className="flex-row items-center justify-between gap-3 px-1">
			<Button
				type="button"
				variant="ghost"
				className="-ms-3 h-9 rounded-full px-3 text-[13px] text-destructive"
				disabled={busy}
				onClick={(): void => commands.remove(torrent.id)}
			>
				{t("downloads.menu.remove")}
			</Button>
			<div className="flex gap-2">
				{torrent.completedAt !== null && !isHeld(torrent, state) && (
					<Button type="button" variant="outline" className={BUTTON} onClick={(): void => commands.openFolder(torrent.id)}>
						<FolderOpenIcon weight="fill" />
						{t("downloads.menu.folder")}
					</Button>
				)}
				{opens && (
					<Button type="button" variant="outline" className={BUTTON} onClick={(): void => commands.watchNow(torrent.id, opens)}>
						{opens === "read" ? <BookOpenIcon weight="fill" /> : <PlayIcon weight="fill" />}
						{t(`downloads.menu.${opens}`)}
					</Button>
				)}
				{isHeld(torrent, state) && (
					<Button type="button" disabled={busy} className={BUTTON} onClick={(): void => commands.checkAgain(torrent.id)}>
						<ShieldCheckIcon weight="fill" />
						{t("downloads.held.again")}
					</Button>
				)}
				{canPause(state) && (
					<Button
						type="button"
						disabled={busy}
						className={BUTTON}
						variant={state === "queued" ? "outline" : "default"}
						onClick={(): void => commands.pause(torrent.id)}
					>
						<PauseIcon weight="fill" />
						{t("downloads.row.pause")}
					</Button>
				)}
				{state === "queued" && (
					<Button type="button" className={BUTTON} disabled={busy} onClick={(): void => commands.startNow(torrent.id)}>
						<PlayIcon weight="fill" />
						{t("downloads.menu.startNow")}
					</Button>
				)}
				{canResume(torrent, state) && (
					<Button type="button" className={BUTTON} disabled={busy} onClick={(): void => commands.resume(torrent.id)}>
						<PlayIcon weight="fill" />
						{t(state === "error" ? "downloads.row.retry" : "downloads.row.resume")}
					</Button>
				)}
			</div>
		</Footer>
	);
}
