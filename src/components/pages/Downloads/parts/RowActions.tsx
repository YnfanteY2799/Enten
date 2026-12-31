import { PauseIcon, PlayIcon, ShieldCheckIcon } from "@phosphor-icons/react";
import { canPause, canResume, isHeld } from "../utils/index.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import RoundButton from "./RoundButton.tsx";

import type { Torrent, TorrentState } from "@/api/Torrents/index.ts";
import type { RowCommands } from "../utils/useRowCommands.ts";
import type { ReactNode } from "react";

type RowActionsProps = {
	torrent: Torrent;
	state: TorrentState;
	name: string;
	busy: boolean;
	commands: RowCommands;
	/** The menu button, last in the row. */
	children?: ReactNode;
};

/**
 * The round buttons at the end of a row.
 *
 * Why a queued row gets "Start now" and not "Pause": waiting is already quiet, and the next thing you want from it is that it starts.
 *
 * @example
 * ```tsx
 * <RowActions torrent={row} state="downloading" name="Dandadan · E19" busy={false} commands={commands} />
 * ```
 */
export default function RowActions({ torrent, state, name, busy, commands, children }: RowActionsProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { id } = torrent;
	const waits = state === "queued";

	return (
		// Room for two, also when there is one, so the numbers before it stand in one column.
		<div className="relative z-10 flex w-19 shrink-0 items-center justify-end gap-1">
			{waits && <RoundButton icon={PlayIcon} name={name} busy={busy} onClick={(): void => commands.startNow(id)} label={t("downloads.menu.startNow")} />}
			{!waits && canPause(state) && (
				<RoundButton icon={PauseIcon} name={name} busy={busy} onClick={(): void => commands.pause(id)} label={t("downloads.row.pause")} />
			)}
			{isHeld(torrent, state) && (
				<RoundButton icon={ShieldCheckIcon} name={name} busy={busy} onClick={(): void => commands.checkAgain(id)} label={t("downloads.held.again")} />
			)}
			{canResume(torrent, state) && (
				<RoundButton
					icon={PlayIcon}
					name={name}
					busy={busy}
					onClick={(): void => commands.resume(id)}
					label={t(state === "error" ? "downloads.row.retry" : "downloads.row.resume")}
				/>
			)}
			{children}
		</div>
	);
}
