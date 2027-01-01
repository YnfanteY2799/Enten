import { Close, Description, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import DitherProgress from "@/components/pages/Downloads/parts/DitherProgress.tsx";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import useSharing from "@/components/pages/Library/utils/useSharing.ts";
import CopyLink from "@/components/pages/Library/parts/CopyLink.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { formatSizeBytes } from "@/utils/functions/helpers.ts";
import { ShareLinkField, SharePoints, StopShare } from "./ShareParts.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import FormError from "@/components/ui/FormError.tsx";
import useShareAll from "../utils/useShareAll.ts";
import ShareAllList from "./ShareAllList.tsx";

import type { LibraryShare, ShareLink, ShareProgress } from "@/api/Library/index.ts";
import type { ShareFile } from "../utils/share.ts";
import type { IntlState } from "@/utils/i18n/types.ts";

type ShareAllProps = {
	seriesId: number;
	name: string;
	files: ReadonlyArray<ShareFile>;
	shares: ReadonlyArray<LibraryShare>;
	/** *One file* or *All of it*. */
	scope: ReactNode;
};

type Phase = "ready" | "making" | "given" | "ask";

const TITLES: Record<Phase, string> = {
	ready: "series.share.ready",
	making: "series.share.all.making",
	given: "series.share.all.given",
	ask: "series.share.all.title",
};

function phaseOf({ link, making, given }: { link: ShareLink | null; making: boolean; given: LibraryShare | undefined }): Phase {
	if (link) return "ready";
	if (making) return "making";
	return given ? "given" : "ask";
}

function aboutText(phase: Phase, link: ShareLink | null, name: string, t: IntlState["t"]): string {
	if (phase === "ask") return t("series.share.all.body");
	return link ? t(`series.share.all.${link.kind}`) : name;
}

/** How far the files are read for the link. */
function MakingLink({ progress }: { progress: ShareProgress | null }): ReactNode {
	// Hooks
	const t = useT();

	return (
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
	);
}

/** The link, and how many files could not go into it. */
function ReadyLink({ link }: { link: ShareLink }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<>
			<ShareLinkField magnet={link.magnet} />
			{link.leftOut > 0 && <p className="text-[14px] leading-relaxed">{t("series.share.all.leftOut", { count: link.leftOut })}</p>}
		</>
	);
}

type MakeActionsProps = {
	phase: Phase;
	/** *Stop making it* ended the last one. */
	stopped: boolean;
	/** No file is ticked. */
	empty: boolean;
	onStop: () => void;
	onMake: () => void;
};

/** *Make the link*, *Stop making it*, and the way out. */
function MakeActions({ phase, stopped, empty, onStop, onMake }: MakeActionsProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const asks = phase === "ask";

	return (
		<>
			{asks && stopped && (
				<p role="status" className="mr-auto text-[13.5px]">
					{t("series.share.all.stopped")}
				</p>
			)}
			<Close
				render={
					<Button type="button" variant="ghost" className="h-9 rounded-full px-4 text-[13px]">
						{t(asks ? "series.cancel" : "dialog.close")}
					</Button>
				}
			/>
			{phase === "making" && (
				<Button type="button" data-share-cancel variant="outline" onClick={onStop} className="h-9 rounded-full px-4 text-[13px]">
					{t("series.share.all.stop")}
				</Button>
			)}
			{asks && (
				<Button type="button" data-share-make disabled={empty} className="h-9 rounded-full px-5 text-[13px]" onClick={onMake}>
					{t("series.share.make")}
				</Button>
			)}
		</>
	);
}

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
	const given = link || making ? undefined : shares.find(({ fileIds }) => files.every(({ file }) => fileIds.includes(file.id)));
	const phase = phaseOf({ link, making, given });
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
					{t(TITLES[phase])}
				</Title>
				<Description className="mt-2.5 text-[14px] leading-relaxed text-pretty text-muted-foreground">{aboutText(phase, link, name, t)}</Description>
			</Header>
			{(phase === "ask" || phase === "given") && scope}
			{phase === "ask" && (
				<div className="-mx-1 flex min-h-0 [scrollbar-width:thin] [scrollbar-color:var(--border)_transparent] flex-col gap-5 overflow-y-auto px-1">
					<ShareAllList left={left} files={files} onToggle={toggle} onAll={toggleAll} />
					<SharePoints className="shrink-0" />
				</div>
			)}
			{phase === "making" && <MakingLink progress={progress} />}
			{link && <ReadyLink link={link} />}
			{given && <p className="text-[14px] leading-relaxed">{t(given.paused ? "series.share.all.givenPaused" : "series.share.all.givenBody")}</p>}
			<FormError className="shrink-0">{problem ?? stuck}</FormError>
			<Footer className="shrink-0 items-center justify-end gap-2">
				{torrentId !== null && <StopShare busy={busy} quiet={link !== null} onStop={(): void => void onStop(torrentId)} />}
				{given && <CopyLink torrentId={given.torrentId} name={name} />}
				<MakeActions phase={phase} stopped={stopped} empty={picked.length === 0} onStop={stop} onMake={(): void => make(picked.map(({ file }) => file.id))} />
			</Footer>
		</div>
	);
}
