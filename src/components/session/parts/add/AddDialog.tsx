import { Close, Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { libraryAddLook } from "@/api/Library/index.ts";
import { closeAdding, useAddStore } from "@/stores/addStore.ts";
import { formatSizeBytes, isTauriRuntime } from "@/utils/functions/helpers.ts";
import FormError from "@/components/ui/FormError.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import AddLooking from "./AddLooking.tsx";
import useAdding from "./useAdding.ts";
import useOpenVideo from "../../utils/useOpenVideo.ts";
import { WINDOWS } from "../../utils/players.ts";
import { isVideoPath } from "@/utils/consts/video.ts";

import { PlayIcon } from "@phosphor-icons/react";
import AddFound from "./AddFound.tsx";
import type { ReactNode } from "react";

/** One video alone may only be meant to be watched. */
function PlayOnly({ busy }: { busy: boolean }): ReactNode {
	// Hooks
	const t = useT();
	const video = useOpenVideo();
	const dropped = useAddStore(({ paths }) => paths);

	// Constants
	const alone = WINDOWS && dropped.length === 1 && isVideoPath(dropped[0]) ? dropped[0] : null;

	if (!alone) return null;
	return (
		<Button
			type="button"
			data-add-play
			variant="ghost"
			disabled={busy}
			className="me-auto h-9 rounded-full px-4 text-[13px]"
			onClick={(): void => {
				closeAdding();
				video.play(alone);
			}}
		>
			<PlayIcon aria-hidden weight="fill" className="size-3.5" />
			{t("watch.open.only")}
		</Button>
	);
}

/** *Add*, with how much it is, or *Save* when only another series was picked for what is here already. */
function AddNow({ adding }: { adding: ReturnType<typeof useAdding> }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { files, bytes, changed, busy } = adding;

	return (
		<Button
			type="button"
			data-add-now
			disabled={busy || files + changed === 0}
			onClick={(): void => void adding.add()}
			className="h-9 rounded-full px-5 text-[13px] tabular-nums"
		>
			{files === 0 && changed > 0 ? t("library.add.save", { count: changed }) : t("library.add.now", { count: files, size: formatSizeBytes(bytes) })}
		</Button>
	);
}

function AddBody(): ReactNode {
	// Hooks
	const t = useT();
	const adding = useAdding(closeAdding);

	// Constants
	const { mode, look, loading, unread, how, busy, problem } = adding;
	const ready = loading ? null : look;
	const fresh = ready?.groups.some(({ inLibrary }) => !inLibrary) === true;
	const none = ready !== null && ready.groups.length === 0;

	return (
		<>
			<Header className="shrink-0 gap-0">
				<Title className="font-heading text-[24px] leading-tight font-bold tracking-tight">{t("library.add.title", { mode })}</Title>
				<Description className="mt-2 pb-4 text-[14px] leading-relaxed text-pretty text-muted-foreground">
					{t(none ? "library.add.none" : "library.add.body")}
				</Description>
			</Header>
			<div data-add-list className="min-h-0 flex-1 overflow-y-auto border-y border-border/60">
				{loading && <AddLooking />}
				{!loading && unread && (
					<div className="flex flex-wrap items-center justify-between gap-3 px-3 py-6">
						<p role="alert" className="min-w-0 text-[14px] text-pretty">
							{unread}
						</p>
						<Button type="button" variant="outline" onClick={adding.again} className="h-8 rounded-full px-4 text-[13px]">
							{t("library.add.again")}
						</Button>
					</div>
				)}
				{ready && <AddFound look={ready} adding={adding} />}
			</div>
			<FormError className="shrink-0 pt-3">{none ? null : problem}</FormError>
			{fresh && (
				<div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 px-1 pt-4">
					<Segmented
						size="xs"
						value={how}
						disabled={busy}
						onValueChange={adding.setHow}
						aria-label={t("library.add.how")}
						options={[
							{ value: "copy", label: t("library.add.copy") },
							{ value: "move", label: t("library.add.move") },
						]}
					/>
					<p aria-live="polite" className="min-w-0 flex-1 basis-64 text-[13px] text-pretty text-muted-foreground">
						{t(`library.add.${how}Hint`)}
					</p>
				</div>
			)}
			<Footer className="shrink-0 items-center justify-end gap-2">
				<PlayOnly busy={busy} />
				<Close
					render={
						<Button type="button" variant="ghost" className="h-9 rounded-full px-4 text-[13px]">
							{t(none ? "dialog.close" : "library.add.cancel")}
						</Button>
					}
				/>
				{ready && !none && <AddNow adding={adding} />}
			</Footer>
		</>
	);
}

/**
 * *Drop to add* (D-88): what was dropped on the window, by series, before any of it goes into the library.
 *
 * @example
 * ```tsx
 * <AddDialog />
 * ```
 */
export default function AddDialog(): ReactNode {
	// Hooks
	const open = useAddStore(({ paths }) => paths.length > 0);

	// Functions
	function onOpenChange(next: boolean): void {
		if (next) return;
		closeAdding();
		// What AniList is still being asked is of no use now.
		if (isTauriRuntime()) void libraryAddLook("anime", []).catch(() => undefined);
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content
				size="xl"
				open={open}
				dismissible
				backdrop="blur"
				position="center"
				onOpenChange={onOpenChange}
				className="flex max-h-[min(820px,88dvh)] flex-col"
			>
				{open && <AddBody />}
			</Content>
		</Dialog>
	);
}
