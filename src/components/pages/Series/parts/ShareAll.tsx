import { Close, Description, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import DitherProgress from "@/components/pages/Downloads/parts/DitherProgress.tsx";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import useSharing from "@/components/pages/Library/utils/useSharing.ts";
import CopyLink from "@/components/pages/Library/parts/CopyLink.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { cn, formatSizeBytes } from "@/utils/functions/helpers.ts";
import { ShareLinkField, SharePoints } from "./ShareParts.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import FormError from "@/components/ui/FormError.tsx";
import useShareAll from "../utils/useShareAll.ts";
import ShareAllList from "./ShareAllList.tsx";

import type { LibraryShare } from "@/api/Library/index.ts";
import type { ShareFile } from "../utils/share.ts";

type ShareAllProps = {
	seriesId: number;
	name: string;
	files: ReadonlyArray<ShareFile>;
	shares: ReadonlyArray<LibraryShare>;
	/** *One file* or *All of it*. */
	scope: ReactNode;
};

/**
 * *All of it* (D-87): one link for every file of the series that stays ticked, how far the reading is, and then the link. A series that is
 * shared whole already has its link again, and *Stop sharing*.
 *
 * @example
 * ```tsx
 * <ShareAll seriesId={4} name={title} files={files} shares={shares} scope={<Scope … />} />
 * ```
 */
export default function ShareAll({ seriesId, name, files, shares, scope }: ShareAllProps): ReactNode {
	// Refs
	const titleRef = useRef<HTMLHeadingElement>(null);
	const shownRef = useRef<string | null>(null);

	// State
	const [left, setLeft] = useState<ReadonlySet<number>>(new Set());

	// Hooks
	const t = useT();
	const { setShared, busy, problem: stuck } = useSharing();
	const { link, making, progress, stopped, problem, make, stop, reset } = useShareAll(seriesId, name);

	// Constants
	const picked = files.filter(({ file }) => !left.has(file.id));
	/** All of it is shared already, from before this dialog. */
	const given = !link && !making ? shares.find(({ fileIds }) => files.every(({ file }) => fileIds.includes(file.id))) : undefined;
	const phase = link ? "ready" : making ? "making" : given ? "given" : "ask";
	const torrentId = link?.torrentId ?? given?.torrentId ?? null;

	// Functions
	const toggle = useCallback((id: number): void => {
		setLeft((old) => {
			const next = new Set(old);
			if (!next.delete(id)) next.add(id);
			return next;
		});
	}, []);

	function toggleAll(): void {
		setLeft(new Set(left.size === 0 ? files.map(({ file }) => file.id) : []));
	}

	async function onStop(id: number): Promise<void> {
		await setShared([id], false);
		reset();
	}

	// Effects
	useEffect(() => {
		// The button that was pressed is gone with what was there before. The first one keeps the focus the dialog gave.
		if (shownRef.current !== null && shownRef.current !== phase) titleRef.current?.focus();
		shownRef.current = phase;
	}, [phase]);

	return (
		<div className="flex min-h-0 flex-1 flex-col gap-5">
			<Header className="shrink-0 gap-0">
				<Title ref={titleRef} tabIndex={-1} className="font-heading text-[23px] leading-tight font-bold tracking-tight outline-none">
					{t({ ready: "series.share.ready", making: "series.share.all.making", given: "series.share.all.given", ask: "series.share.all.title" }[phase])}
				</Title>
				<Description className="mt-2.5 text-[14px] leading-relaxed text-pretty text-muted-foreground">
					{phase === "ask" ? t("series.share.all.body") : link ? t(`series.share.all.${link.kind}`) : name}
				</Description>
			</Header>
			{phase !== "making" && phase !== "ready" && scope}
			{phase === "ask" && (
				<div className="-mx-1 flex min-h-0 [scrollbar-width:thin] [scrollbar-color:var(--border)_transparent] flex-col gap-5 overflow-y-auto px-1">
					<ShareAllList left={left} files={files} onToggle={toggle} onAll={toggleAll} />
					<SharePoints className="shrink-0" />
				</div>
			)}
			{phase === "making" && (
				<div className="flex flex-col gap-3 py-2">
					<DitherProgress
						motion="flow"
						className="text-primary"
						label={t("series.share.all.making")}
						fraction={progress && progress.total > 0 ? progress.done / progress.total : null}
					/>
					<p className="text-[14px] leading-relaxed tabular-nums">
						{progress
							? t("series.share.all.reading", { done: formatSizeBytes(progress.done), total: formatSizeBytes(progress.total) })
							: t("series.share.all.starting")}
					</p>
				</div>
			)}
			{link && <ShareLinkField magnet={link.magnet} />}
			{link && link.leftOut > 0 && <p className="text-[14px] leading-relaxed">{t("series.share.all.leftOut", { count: link.leftOut })}</p>}
			{given && <p className="text-[14px] leading-relaxed">{t(given.paused ? "series.share.all.givenPaused" : "series.share.all.givenBody")}</p>}
			<FormError className="shrink-0">{problem ?? stuck}</FormError>
			<Footer className="shrink-0 items-center justify-end gap-2">
				{torrentId !== null && (
					<Button
						type="button"
						data-stop-share
						disabled={busy}
						variant={link ? "ghost" : "default"}
						onClick={(): void => void onStop(torrentId)}
						className={cn("mr-auto h-9 rounded-full px-4 text-[13px]", link && "border border-border/70")}
					>
						{t("library.shared.stop")}
					</Button>
				)}
				{phase === "ask" && stopped && (
					<p role="status" className="mr-auto text-[13.5px]">
						{t("series.share.all.stopped")}
					</p>
				)}
				{given && <CopyLink torrentId={given.torrentId} name={name} />}
				<Close
					render={
						<Button type="button" variant="ghost" className="h-9 rounded-full px-4 text-[13px]">
							{t(phase === "ask" ? "series.cancel" : "dialog.close")}
						</Button>
					}
				/>
				{making && (
					<Button type="button" data-share-cancel variant="outline" onClick={stop} className="h-9 rounded-full px-4 text-[13px]">
						{t("series.share.all.stop")}
					</Button>
				)}
				{phase === "ask" && (
					<Button
						type="button"
						data-share-make
						disabled={picked.length === 0}
						className="h-9 rounded-full px-5 text-[13px]"
						onClick={(): void => make(picked.map(({ file }) => file.id))}
					>
						{t("series.share.make")}
					</Button>
				)}
			</Footer>
		</div>
	);
}
