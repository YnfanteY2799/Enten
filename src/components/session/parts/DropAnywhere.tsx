import { dropMessage, ipcCode, isTauriRuntime } from "@/utils/functions/helpers.ts";
import GetConfirmDialog from "@/components/ui/safety/GetConfirmDialog.tsx";
import { dismissToast, showToast } from "@/stores/undoStore.ts";
import { useSessionStore } from "@/stores/sessionStore.ts";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { TrayArrowDownIcon } from "@phosphor-icons/react";
import useTorrentAdd from "@/utils/hooks/useTorrentAdd.ts";
import useFileDrop from "@/utils/hooks/useFileDrop.ts";
import { addToLibrary, offerSubtitles } from "@/stores/addStore.ts";
import { isSubtitlePath, isVideoPath } from "@/utils/consts/video.ts";
import useOpenVideo from "../utils/useOpenVideo.ts";
import { useLayout } from "@/utils/hooks/useLayout.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { m, AnimatePresence } from "motion/react";
import { useNavigate } from "react-router";

import type { TorrentSource } from "@/utils/functions/addTorrent.ts";
import type { ReactNode } from "react";

// Constants
const MAGNET = /^magnet:\?/i;
/** One notice for drops: a new one takes the old one's place. */
const TOAST = "drop";

/** The Watch page is open. */
function watches(): boolean {
	return window.location.hash.startsWith("#/Watch");
}

/**
 * Drop something anywhere on the window to add it (F171, `intake.dropAnywhere`): a .torrent or a magnet goes to Downloads, and any other file or
 * folder to the dialog that brings it into the library (D-88). A video dropped on the Watch page plays there. Subtitles
 * dropped there go to the video, and those dropped on a series to its episodes.
 *
 * A torrent goes through Safety like any other add: a report with warnings or skipped files opens the confirm dialog.
 * An open dialog that takes drops (Add magnet) wins over this one. What happened shows in the shared toasts.
 *
 * @example
 * ```tsx
 * <DropAnywhere />
 * ```
 */
export default function DropAnywhere(): ReactNode {
	// Hooks
	const t = useT();
	const video = useOpenVideo();
	const { mode } = useLayout();
	const navigate = useNavigate();
	const torrent = useTorrentAdd(mode);
	const { value: intake } = useSettingsSlice("intake");

	const dragging = useFileDrop({
		extensions: ["torrent"],
		enabled: intake.dropAnywhere,
		busy: torrent.busy,
		onDrop: (path): void => void add({ torrentPath: path }),
		onPlaces: (paths): void => {
			if (useSessionStore.getState().locked) return;
			// Over a video that plays, another one is meant to be watched.
			if (paths.length === 1 && isVideoPath(paths[0]) && watches()) video.play(paths[0]);
			else if (!(paths.every(isSubtitlePath) && offerSubtitles(paths))) addToLibrary(paths);
		},
		onText: (text): void => {
			if (MAGNET.test(text)) void add({ magnet: text });
			else fail(t("drop.notMagnet"));
		},
		onError: (cause): void => fail(ipcCode(cause) === "drop_place" ? t("drop.noPlace") : dropMessage(cause, t("drop.wrongTorrent"), t("drop.error"))),
	});

	// Constants
	const place = dragging && watches() ? "drop.watch" : "drop";

	// Functions
	function fail(text: string): void {
		showToast({ key: TOAST, tone: "error", text });
	}

	function added(): void {
		showToast({ key: TOAST, tone: "done", text: t("drop.added"), action: { label: t("drop.open"), run: () => void navigate("/Downloads") } });
	}

	async function add(source: TorrentSource): Promise<void> {
		if (!isTauriRuntime()) {
			fail(t("downloads.add.needTauri"));
			return;
		}
		showToast({ key: TOAST, tone: "busy", text: t("drop.adding"), seconds: null });
		const outcome = await torrent.begin(source);
		if (outcome.kind === "failed") fail(outcome.message);
		else if (outcome.kind === "added") added();
		else dismissToast(TOAST);
	}

	async function confirmAdd(): Promise<void> {
		if (await torrent.confirm()) added();
	}

	return (
		<>
			<AnimatePresence>
				{dragging && (
					<m.div
						data-dropzone
						aria-hidden
						initial={{ opacity: 0 }}
						animate={{ opacity: 1 }}
						exit={{ opacity: 0 }}
						transition={{ duration: 0.16 }}
						className="pointer-events-none fixed inset-0 z-70 flex items-center justify-center bg-background/75 p-6 backdrop-blur-sm"
					>
						<m.div
							initial={{ scale: 0.96 }}
							animate={{ scale: 1 }}
							exit={{ scale: 0.98 }}
							transition={{ type: "spring", stiffness: 420, damping: 30 }}
							className="flex w-[min(30rem,100%)] flex-col items-center gap-3 rounded-[28px] border-2 border-dashed border-primary/60 bg-card/90 px-8 py-12 text-center shadow-xl"
						>
							<span className="grid size-14 place-items-center rounded-full bg-primary/12 text-primary">
								<TrayArrowDownIcon size={28} weight="duotone" />
							</span>
							<p className="font-heading text-[22px] leading-tight font-bold tracking-tight text-foreground">
								{t(`${place}.title`)} <span className="ms-1 text-[15px] font-medium text-muted-foreground">落とす</span>
							</p>
							<p className="max-w-88 text-[14px] leading-relaxed text-muted-foreground">{t(`${place}.body`)}</p>
							<p className="mt-1 text-[13px] text-muted-foreground/80">(ﾉ◕ヮ◕)ﾉ*:･ﾟ✧</p>
						</m.div>
					</m.div>
				)}
			</AnimatePresence>
			<GetConfirmDialog pending={torrent.pending} busy={torrent.busy} error={torrent.confirmError} onConfirm={confirmAdd} onCancel={torrent.cancelPending} />
		</>
	);
}
