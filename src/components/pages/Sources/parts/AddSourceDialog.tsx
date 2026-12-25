import { Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import { FeedActions, LocalActions } from "./AddSourceActions.tsx";
import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import useAutoHeight from "@/utils/hooks/useAutoHeight.ts";
import useFeedForm from "@/utils/hooks/useFeedForm.ts";
import FormError from "@/components/ui/FormError.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import useLocalPlugin from "../utils/useLocalPlugin.ts";
import AddLocalSource from "./AddLocalSource.tsx";
import AddFeedSource from "./AddFeedSource.tsx";
import { useEffect, useRef, useState, type ReactNode } from "react";

import type { Transition } from "motion/react";
import type { Mode } from "@/types/common.ts";
import type { AddKind } from "../utils/index.ts";

/** Same family as SetupStepShell — interruptible height so RSS ↔ Torznab ↔ Local doesn’t flash a scrollbar. */
const PANEL_HEIGHT_SPRING = { type: "spring", stiffness: 200, damping: 28, mass: 0.95, restDelta: 0.5, restSpeed: 10 } as const satisfies Transition;

type AddSourceDialogProps = {
	open: boolean;
	mode: Mode;
	onOpenChange: (open: boolean) => void;
	onAdded: () => void;
	/** §4a: *From a file…* hands the picked file to the install sheet instead of installing it here. */
	onLookInside?: (path: string) => void;
	/** The kind it opens on (`&add=1&kind=…`); leave out for a feed. */
	initialKind?: AddKind;
};

/**
 * Add RSS, Torznab, or a local plugin (manifest / folder). Matches the Sources add sheet.
 *
 * Trap: optional Name is display-only until add — feeds pass it to `sources_add_feed`. Local has no Test.
 *
 * @example
 * ```tsx
 * <AddSourceDialog open={addOpen} mode={mode} onOpenChange={setAddOpen} onAdded={invalidate} />
 * ```
 */
export default function AddSourceDialog({ open: dialogOpen, mode, onOpenChange, onAdded, onLookInside, initialKind }: AddSourceDialogProps): ReactNode {
	// Refs
	const heldPanelHeightRef = useRef<number>(0);

	// State
	const [kind, setKind] = useState<AddKind>("rss");
	const [feedMode, setFeedMode] = useState<Mode>(mode);
	const [apiKey, setApiKey] = useState<string>("");
	const [displayName, setDisplayName] = useState<string>("");

	// Hooks
	const t = useT();
	const reduceMotion = useReducedMotion() === true;
	const feed = useFeedForm({ type: kind === "torznab" ? "torznab" : "rss", mode: feedMode, name: displayName, apiKey, onAdded: finish });
	const local = useLocalPlugin(
		feedMode,
		finish,
		onLookInside
			? (path: string): void => {
					handleOpenChange(false);
					onLookInside(path);
				}
			: undefined,
	);

	// Constants
	const error = kind === "local" ? local.error : feed.error;
	const anyBusy = local.busy || feed.busy !== null;
	const panelLayoutKey = `${kind}:${local.pick}:${local.path !== null}:${feed.result?.ok === true}:${error !== null}`;
	const kindOptions = [
		{ value: "rss" as const, label: t("sources.add.kindRss") },
		{ value: "torznab" as const, label: t("sources.add.kindTorznab") },
		{ value: "local" as const, label: t("sources.add.kindLocal") },
	];
	const modeOptions = [
		{ value: "anime" as const, label: t("sources.add.modeAnime") },
		{ value: "manga" as const, label: t("sources.add.modeManga") },
	];
	const panelMotion = reduceMotion
		? { initial: false as const, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.01 } }
		: {
				initial: { opacity: 0 },
				animate: { opacity: 1 },
				exit: { opacity: 0 },
				transition: { duration: 0.14 },
			};

	// Dependant Hooks
	const { ref: panelRef, height: panelHeight } = useAutoHeight<HTMLDivElement>([panelLayoutKey], {
		includeParentBox: false,
		includeSelfBox: false,
	});

	// Constants
	const panelTargetHeight = panelHeight > 0 ? panelHeight : heldPanelHeightRef.current;

	// Effects
	useEffect(() => {
		if (panelHeight > 0) heldPanelHeightRef.current = panelHeight;
	}, [panelHeight]);

	// A link that names a kind opens on it; closing resets to a feed (`resetForm`).
	useEffect(() => {
		if (dialogOpen && initialKind) setKind(initialKind);
	}, [dialogOpen, initialKind]);

	// Functions
	function resetForm(nextMode: Mode = mode): void {
		setKind("rss");
		setFeedMode(nextMode);
		feed.reset();
		setApiKey("");
		setDisplayName("");
		local.reset();
	}

	function handleOpenChange(next: boolean): void {
		if (!next) resetForm(mode);
		onOpenChange(next);
	}

	function finish(): void {
		onAdded();
		handleOpenChange(false);
	}

	function changeKind(next: AddKind): void {
		setKind(next);
		feed.clearFeedback();
		local.clear();
	}

	const panelBody = (
		<>
			<div className="flex flex-col items-start gap-3.5">
				<Segmented size="md" value={kind} options={kindOptions} aria-label={t("sources.add.kind")} onValueChange={changeKind} className="self-start" />
				<Segmented size="sm" value={feedMode} options={modeOptions} aria-label={t("sources.add.mode")} onValueChange={setFeedMode} className="self-start" />
			</div>

			<AnimatePresence mode="wait" initial={false}>
				{kind === "local" ? (
					<m.div key="local" {...panelMotion} className="flex flex-col gap-4">
						<AddLocalSource local={local} busy={anyBusy} reduceMotion={reduceMotion} />
					</m.div>
				) : (
					<m.div key={kind} {...panelMotion} className="flex flex-col gap-5">
						<AddFeedSource
							feed={feed}
							name={displayName}
							apiKey={apiKey}
							torznab={kind === "torznab"}
							onNameChange={setDisplayName}
							onApiKeyChange={setApiKey}
						/>
					</m.div>
				)}
			</AnimatePresence>

			<FormError>{error}</FormError>
		</>
	);

	return (
		<Dialog open={dialogOpen} onOpenChange={handleOpenChange}>
			<Content
				size="xl"
				dismissible
				backdrop="blur"
				showCloseButton
				position="center"
				open={dialogOpen}
				onOpenChange={handleOpenChange}
				// Shell clips; the body below scrolls so kind-height springs never flash a gutter on the card.
				className="flex max-h-[min(90dvh,720px)] min-h-0 flex-col overflow-hidden"
			>
				<Header className="shrink-0 gap-0">
					<Title className="font-heading text-[28px] leading-[1.1] font-bold tracking-tight text-balance text-foreground">{t("sources.add.title")}</Title>
					{/* Full header width — same run as the title, not a short hero measure. */}
					<Description className="mt-3 mb-4 w-full text-[15px] leading-relaxed text-pretty text-muted-foreground">
						{kind === "local" ? t("sources.add.local.body") : t("sources.add.body")}
					</Description>
				</Header>

				<div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto">
					{reduceMotion ? (
						<div className="flex flex-col gap-6 px-1 py-1">{panelBody}</div>
					) : (
						<m.div
							// Measured accordion — real height so kind switches don’t flash a scrollbar gutter.
							// react-doctor-disable-next-line react-doctor/no-layout-property-animation
							animate={{ height: panelTargetHeight > 0 ? panelTargetHeight : "auto" }}
							transition={{ height: PANEL_HEIGHT_SPRING }}
							className="w-full overflow-hidden"
							initial={false}
						>
							<div ref={panelRef} className="flex flex-col gap-6 px-1 py-1">
								{panelBody}
							</div>
						</m.div>
					)}
				</div>

				<Footer className="shrink-0 items-center justify-between gap-3 pt-7">
					{kind === "local" ? <LocalActions local={local} busy={anyBusy} /> : <FeedActions feed={feed} busy={anyBusy} />}
				</Footer>
			</Content>
		</Dialog>
	);
}
