import { Close, Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { ipcCode, ipcMessage } from "@/utils/functions/helpers.ts";
import { LIBRARY_KEY, shareCreate, type LibraryShare } from "@/api/Library/index.ts";
import FormError from "@/components/ui/FormError.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import useSharing from "@/components/pages/Library/utils/useSharing.ts";
import CopyLink from "@/components/pages/Library/parts/CopyLink.tsx";
import { useMutation, useMutationState, useQueryClient } from "@tanstack/react-query";
import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import { ShareLinkField, SharePoints } from "./ShareParts.tsx";
import ShareAll from "./ShareAll.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import Select from "@/components/ui/Select.tsx";
import { useEffect, useRef, useState, type ReactNode } from "react";

import type { ShareFile } from "../utils/share.ts";

type ShareDialogProps = {
	seriesId: number;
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

const KNOWN: ReadonlySet<string> = new Set(["share_private", "share_needs_dht", "file_missing", "share_failed", "guard_holding"]);

type ShareOneProps = Omit<ShareDialogProps, "seriesId" | "first" | "onClose"> & {
	/** Only where it starts. What is stopped here changes which file would be first, and the dialog stays on this one. */
	initialFileId: number;
	/** *One file* or *All of it*. */
	scope: ReactNode;
};

/** Which file, what to know, and then the link. */
function ShareOne({ name, files, shares, initialFileId, scope }: ShareOneProps): ReactNode {
	// State
	const [picked, setPicked] = useState<number>(initialFileId);

	// Hooks
	const t = useT();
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
		<div className="flex min-h-0 flex-1 flex-col gap-5">
			<Header className="gap-0">
				<Title className="font-heading text-[23px] leading-tight font-bold tracking-tight">
					{t(data ? "series.share.ready" : given ? "series.share.given" : "series.share.title")}
				</Title>
				<Description className="mt-2.5 text-[14px] leading-relaxed text-muted-foreground">
					{data ? t(`series.share.${data.kind}`) : <span className="break-all">{file?.name}</span>}
				</Description>
			</Header>
			{!data && scope}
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
				<ShareLinkField magnet={data.magnet} />
			) : given ? (
				<p className="text-[14px] leading-relaxed">
					{t(given.paused ? "series.share.givenPaused" : "series.share.givenBody", { count: given.fileIds.length })}
				</p>
			) : (
				<SharePoints />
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

type Scope = "one" | "all";

/** Starts with *All of it* when that is what is shared, or being made. */
function ShareBody({ seriesId, name, files, shares, first }: Omit<ShareDialogProps, "first" | "onClose"> & { first: number }): ReactNode {
	// Refs
	const bodyRef = useRef<HTMLDivElement>(null);
	const shownRef = useRef<Scope | null>(null);

	// Hooks
	const t = useT();
	const making = useMutationState({ filters: { mutationKey: ["share-all", seriesId], status: "pending" } }).length > 0;

	// State
	const [scope, setScope] = useState<Scope>(() => {
		const whole = files.length > 1 && shares.some(({ fileIds }) => files.every(({ file }) => fileIds.includes(file.id)));
		return making || whole ? "all" : "one";
	});

	// Constants
	const picker = files.length > 1 && (
		<Segmented<Scope>
			value={scope}
			className="self-start"
			onValueChange={setScope}
			aria-label={t("series.share.scope")}
			options={[
				{ value: "one", label: t("series.share.scope.one") },
				{ value: "all", label: t("series.share.scope.all") },
			]}
		/>
	);

	// Effects
	useEffect(() => {
		// The picker is part of what it changes. Who used the arrows stays on it.
		if (shownRef.current !== null && shownRef.current !== scope) bodyRef.current?.querySelector<HTMLElement>("[role=radio][aria-checked=true]")?.focus();
		shownRef.current = scope;
	}, [scope]);

	return (
		<div ref={bodyRef} className="contents">
			{scope === "all" ? (
				<ShareAll seriesId={seriesId} name={name} files={files} shares={shares} scope={picker} />
			) : (
				<ShareOne name={name} files={files} shares={shares} initialFileId={first} scope={picker} />
			)}
		</div>
	);
}

/**
 * *Share* (D-78): one file of the series or all of it (D-87), what sharing means, then a magnet link. Enten sends the link nowhere. What is
 * shared already has its link again, and *Stop sharing* (D-85).
 *
 * @example
 * ```tsx
 * <ShareDialog seriesId={4} name={title} files={shareFiles(detail, t)} shares={shares} first={sharing} onClose={() => setSharing(null)} />
 * ```
 */
export default function ShareDialog({ seriesId, name, files, shares, first, onClose }: ShareDialogProps): ReactNode {
	// Constants
	const open = first !== null;

	// Functions
	function onOpenChange(next: boolean): void {
		if (!next) onClose();
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content
				size="lg"
				open={open}
				dismissible
				backdrop="blur"
				position="center"
				onOpenChange={onOpenChange}
				className="flex max-h-[min(820px,92dvh)] flex-col"
			>
				{/* No key: what is stopped here must not move the dialog to another file. */}
				{first !== null && <ShareBody seriesId={seriesId} name={name} files={files} shares={shares} first={first} />}
			</Content>
		</Dialog>
	);
}
