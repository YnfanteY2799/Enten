import { Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import { CAPTURES_KEY, captureNote, captureRemove, type Capture } from "@/api/Player/captures.ts";
import { FolderOpenIcon, PlayIcon, TelevisionIcon, TrashIcon } from "@phosphor-icons/react";
import revealFiles from "@/components/pages/Downloads/utils/revealFiles.ts";
import useOpenVideo from "@/components/session/utils/useOpenVideo.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import NoteField from "@/components/pages/Library/parts/NoteField.tsx";
import usePlay from "@/components/session/utils/usePlay.ts";
import { ipcMessage } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useQueryClient } from "@tanstack/react-query";
import { showToast } from "@/stores/undoStore.ts";
import { hiddenKey } from "./CapturesRow.tsx";
import { targetOf } from "../utils/play.ts";

import type { SeriesDetail } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

type CaptureDialogProps = { detail: SeriesDetail; capture: Capture | null; name: string; onClose: () => void };

const BUTTON = "h-9 gap-1.5 rounded-full px-4 text-[13px]";

/**
 * One capture (F45): the picture itself, a note, where its file is, and back to that moment in the episode.
 *
 * @example
 * ```tsx
 * <CaptureDialog detail={detail} capture={open} name="Clip · Episode 5 · 14:32" onClose={close} />
 * ```
 */
export default function CaptureDialog({ detail, capture, name, onClose }: CaptureDialogProps): ReactNode {
	// Hooks
	const t = useT();
	const play = usePlay();
	const video = useOpenVideo();
	const client = useQueryClient();

	// Constants
	const open = capture !== null;
	const episode = detail.units.find(({ kind, number }) => kind === capture?.unit?.kind && number === capture.unit.number) ?? null;
	const target = targetOf(detail, episode?.file ?? null, episode);

	// Functions
	function failed(cause: unknown): void {
		showToast({ key: "capture", tone: "error", text: ipcMessage(cause, t("undo.failed")) });
	}

	function refresh(): Promise<void> {
		return client.invalidateQueries({ queryKey: [CAPTURES_KEY] });
	}

	function onOpenChange(next: boolean): void {
		if (!next) onClose();
	}

	function save(id: number, note: string | null): void {
		captureNote(id, note ?? "").then(refresh, failed);
	}

	function remove(id: number): void {
		onClose();
		showToast({
			hides: [hiddenKey(id)],
			key: `capture-remove-${String(id)}`,
			text: t("series.captures.removed"),
			undo: () => undefined,
			commit: () => captureRemove(id).then(refresh, failed),
		});
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content open={open} onOpenChange={onOpenChange} position="center" size="lg" dismissible backdrop="blur">
				{capture && capture.id !== null && (
					<div data-capture className="flex flex-col gap-4">
						<Header className="gap-0">
							<Title className="font-heading text-[20px] leading-tight font-bold">{name}</Title>
							<Description className="mt-1.5 truncate text-[13px] text-muted-foreground" title={capture.path}>
								{capture.missing ? t("series.captures.missing") : capture.path}
							</Description>
						</Header>
						{capture.picture && (
							<img
								alt={name}
								src={capture.kind === "clip" || capture.missing ? capture.picture : `${capture.picture}/whole`}
								className="max-h-[52vh] w-full rounded-2xl bg-black object-contain"
							/>
						)}
						<NoteField key={capture.id} note={capture.note} onSave={(note): void => save(capture.id ?? 0, note)} />
						<Footer className="flex-wrap items-center justify-end gap-2">
							<Button type="button" variant="ghost" className={`${BUTTON} me-auto`} onClick={(): void => remove(capture.id ?? 0)}>
								<TrashIcon aria-hidden className="size-4" />
								{t("series.captures.remove")}
							</Button>
							<Button
								type="button"
								variant="outline"
								className={BUTTON}
								disabled={capture.missing}
								onClick={(): void => void revealFiles(capture.path, t("watch.capture.gone"))}
							>
								<FolderOpenIcon aria-hidden className="size-4" />
								{t("watch.capture.show")}
							</Button>
							{target && (
								<Button type="button" variant="outline" className={BUTTON} onClick={(): void => play({ ...target, startS: capture.positionS })}>
									<TelevisionIcon aria-hidden className="size-4" />
									{t("series.captures.there")}
								</Button>
							)}
							{capture.kind === "clip" && !capture.missing && (
								<Button type="button" className={BUTTON} onClick={(): void => video.play(capture.path)}>
									<PlayIcon aria-hidden weight="fill" className="size-4" />
									{t("series.captures.play")}
								</Button>
							)}
						</Footer>
					</div>
				)}
			</Content>
		</Dialog>
	);
}
