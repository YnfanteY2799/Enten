import { Close, Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import { ClockIcon, CopyIcon, CheckIcon, EyeIcon, PlugsIcon, UserIcon } from "@phosphor-icons/react";
import useCopied from "@/components/pages/Search/utils/useCopied.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { ipcCode, ipcMessage } from "@/utils/functions/helpers.ts";
import { LIBRARY_KEY, shareCreate, type LibraryShare } from "@/api/Library/index.ts";
import FormError from "@/components/ui/FormError.tsx";
import { FIELD_CLASS } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import useSharing from "@/components/pages/Library/utils/useSharing.ts";
import CopyLink from "@/components/pages/Library/parts/CopyLink.tsx";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { cn } from "@/utils/functions/helpers.ts";
import Select from "@/components/ui/Select.tsx";
import { useState, type ReactNode } from "react";

import type { Icon } from "@phosphor-icons/react";
import type { ShareFile } from "../utils/share.ts";

type ShareDialogProps = {
	/** The series. */
	name: string;
	/** What of it is shared now. */
	shares: ReadonlyArray<LibraryShare>;
	/** Every file of the series that is here. */
	files: ReadonlyArray<ShareFile>;
	/** The id of the file it opens with. `null` closes it. */
	first: number | null;
	onClose: () => void;
};

/** What to know before the link is made. */
const POINTS: ReadonlyArray<{ name: string; icon: Icon }> = [
	{ name: "open", icon: ClockIcon },
	{ name: "port", icon: PlugsIcon },
	{ name: "seen", icon: EyeIcon },
	{ name: "you", icon: UserIcon },
];

const KNOWN: ReadonlySet<string> = new Set(["share_private", "share_needs_dht", "file_missing", "share_failed", "guard_holding"]);

/** Which file, what to know, and then the link. */
function ShareBody({ name, files, shares, first }: Omit<ShareDialogProps, "first" | "onClose"> & { first: number }): ReactNode {
	// State
	const [picked, setPicked] = useState<number>(first);

	// Hooks
	const t = useT();
	const [copied, copy] = useCopied();
	const client = useQueryClient();
	const { setShared, busy, problem: stuck } = useSharing();
	const { mutate, data, error, isPending, reset } = useMutation({
		mutationFn: (fileId: number) => shareCreate(fileId),
		onSuccess: () => client.invalidateQueries({ queryKey: [LIBRARY_KEY] }),
	});

	// Constants
	const file = (files.find((one) => one.file.id === picked) ?? files[0])?.file ?? null;
	/** It is shared already, from before this dialog. */
	const given = !data && file ? shares.find(({ fileIds }) => fileIds.includes(file.id)) : undefined;
	const torrentId = data?.torrentId ?? given?.torrentId ?? null;
	const code = error ? ipcCode(error) : null;
	const problem = error ? (code && KNOWN.has(code) ? t(`series.share.${code}`) : ipcMessage(error, t("series.share.share_failed"))) : null;

	// Functions
	function pick(id: string): void {
		setPicked(Number(id));
		reset();
	}

	async function onStop(id: number): Promise<void> {
		await setShared([id], false);
		reset();
	}

	return (
		<div className="flex flex-col gap-5">
			<Header className="gap-0">
				<Title className="font-heading text-[23px] leading-tight font-bold tracking-tight">
					{t(data ? "series.share.ready" : given ? "series.share.given" : "series.share.title")}
				</Title>
				<Description className="mt-2.5 text-[14px] leading-relaxed text-muted-foreground">
					{data ? t(`series.share.${data.kind}`) : <span className="break-all">{file?.name}</span>}
				</Description>
			</Header>
			{!data && files.length > 1 && file && (
				<label className="flex items-center gap-3 text-[14px] font-medium">
					{t("series.share.which")}
					<Select
						size="md"
						onChange={pick}
						disabled={isPending}
						value={String(file.id)}
						className="min-w-0 flex-1"
						options={files.map((one) => ({ value: String(one.file.id), label: one.label }))}
					/>
				</label>
			)}
			{data ? (
				<div className="flex gap-2">
					<input
						readOnly
						value={data.magnet}
						aria-label={t("series.share.link")}
						onFocus={(event): void => event.target.select()}
						className={cn(FIELD_CLASS, "h-10 min-w-0 flex-1 font-mono text-[12.5px]")}
					/>
					<Button type="button" className="h-10 rounded-full px-5" onClick={(): void => void copy(data.magnet)}>
						{copied ? <CheckIcon aria-hidden weight="bold" className="size-4" /> : <CopyIcon aria-hidden weight="bold" className="size-4" />}
						{t(copied ? "series.share.copied" : "series.share.copy")}
					</Button>
				</div>
			) : given ? (
				<p className="text-[14px] leading-relaxed">
					{t(given.paused ? "series.share.givenPaused" : "series.share.givenBody", { count: given.fileIds.length })}
				</p>
			) : (
				<ul className="m-0 flex list-none flex-col gap-3 p-0 text-[14px] leading-relaxed">
					{POINTS.map(({ name, icon: Glyph }) => (
						<li key={name} className="flex gap-3">
							<Glyph aria-hidden weight="duotone" className="mt-0.5 size-5 shrink-0 text-primary" />
							{t(`series.share.point.${name}`)}
						</li>
					))}
				</ul>
			)}
			<FormError>{problem ?? stuck ?? (file ? null : t("series.share.file_missing"))}</FormError>
			<Footer className="items-center justify-end gap-2">
				{torrentId !== null && (
					<Button
						type="button"
						data-stop-share
						disabled={busy}
						variant={data ? "ghost" : "default"}
						onClick={(): void => void onStop(torrentId)}
						className={cn("mr-auto h-9 rounded-full px-4 text-[13px]", data && "border border-border/70")}
					>
						{t("library.shared.stop")}
					</Button>
				)}
				{given && <CopyLink torrentId={given.torrentId} name={name} />}
				{data && files.length > 1 && (
					<Button type="button" variant="ghost" className="h-9 rounded-full px-4 text-[13px]" onClick={reset}>
						{t("series.share.another")}
					</Button>
				)}
				<Close
					render={
						<Button type="button" variant="ghost" className="h-9 rounded-full px-4 text-[13px]">
							{t(data ? "dialog.close" : "series.cancel")}
						</Button>
					}
				/>
				{!data && !given && (
					<Button type="button" disabled={isPending || !file} className="h-9 rounded-full px-5 text-[13px]" onClick={(): void => file && mutate(file.id)}>
						{t(isPending ? "series.share.making" : "series.share.make")}
					</Button>
				)}
			</Footer>
		</div>
	);
}

/**
 * *Share* (D-78): which file of the series, what sharing it means, then a magnet link for it. Enten sends the link nowhere. A file that is
 * shared already has its link again, and *Stop sharing* (D-85).
 *
 * @example
 * ```tsx
 * <ShareDialog name={title} files={shareFiles(detail, t)} shares={shares} first={sharing} onClose={() => setSharing(null)} />
 * ```
 */
export default function ShareDialog({ name, files, shares, first, onClose }: ShareDialogProps): ReactNode {
	// Constants
	const open = first !== null;

	// Functions
	function onOpenChange(next: boolean): void {
		if (!next) onClose();
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content open={open} onOpenChange={onOpenChange} position="center" size="lg" dismissible backdrop="blur">
				{/* No key: what is stopped here must not move the dialog to another file. */}
				{first !== null && <ShareBody name={name} files={files} shares={shares} first={first} />}
			</Content>
		</Dialog>
	);
}
