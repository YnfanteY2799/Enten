import { Close, Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import revealFiles from "@/components/pages/Downloads/utils/revealFiles.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { ArrowRightIcon, FolderOpenIcon } from "@phosphor-icons/react";
import { unitLabel } from "@/components/pages/Series/utils/words.ts";
import { UNSORTED_PATH } from "@/components/pages/Library/utils/unsorted.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useNavigate } from "react-router";
import { breakablePath, cn } from "@/utils/functions/helpers.ts";
import { useState, type ReactNode } from "react";

import type { JobSpot, LibraryJob } from "@/api/Library/index.ts";

/** What stayed for one of these has a heading of its own, in this order. Anything else is the last one. */
const REASONS = {
	move: ["in_use", "changed", "no_permission", "qbittorrent", "unknown"],
	tidy: ["in_use", "taken", "changed", "no_permission", "folder_offline"],
	rebuild: ["other_series", "other_episode", "needs_series", "folder_offline", "unsure", "not_asked"],
	add: ["threat", "type_mismatch", "not_checked", "already_there", "not_deleted", "in_use", "no_permission", "file_missing", "changed"],
} as const;
const WORDS = { move: "library.left", tidy: "library.untidied", rebuild: "library.rebuilt", add: "library.unadded" } as const;

/**
 * *See which* (D-88): the files that a move left where they were, that *Tidy names* could not rename, that did not come in, or what a rebuild changed and could not tell, by why.
 *
 * @example
 * ```tsx
 * <LeftBehind job={listed} onClose={() => setListed(null)} />
 * ```
 */
export default function LeftBehind({ job, onClose }: { job: LibraryJob | null; onClose: () => void }): ReactNode {
	// State
	/** What it shows while it goes away. */
	const [last, setLast] = useState<LibraryJob | null>(job);

	// Hooks
	const t = useT();
	const navigate = useNavigate();

	// Constants
	const open = job !== null;
	const shown = job ?? last;
	if (job !== null && job !== last) setLast(job);
	const left = shown?.left ?? [];
	const words = WORDS[shown?.kind ?? "move"];
	const reasons: ReadonlyArray<string> = REASONS[shown?.kind ?? "move"];
	const known = new Set(reasons);
	const groups = [...reasons, "other"].map((reason) => ({
		reason,
		files: left.filter((one) => (reason === "other" ? !known.has(one.reason) : one.reason === reason)),
	}));

	// Functions
	function onOpenChange(next: boolean): void {
		if (!next) onClose();
	}

	function pickSeries(): void {
		onClose();
		void navigate(UNSORTED_PATH);
	}

	/** Without the series when it is the same one. */
	function spot({ series, kind, number }: JobSpot, named: boolean): string {
		const unit = kind && number !== null ? unitLabel({ kind, number }, t) : t("library.rebuilt.noUnit");
		return named ? `${series} · ${unit}` : unit;
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content open={open} onOpenChange={onOpenChange} position="center" size="default" dismissible backdrop="blur" className="flex max-h-[80dvh] flex-col">
				<Header className="gap-0">
					<Title className="font-heading text-[22px] leading-tight font-bold tracking-tight">{t(`${words}.title`)}</Title>
					<Description className="mt-2 text-[14px] leading-relaxed text-muted-foreground">
						{shown && shown.leftCount > left.length ? t(`${words}.first`, { shown: left.length, count: shown.leftCount }) : t(`${words}.body`)}
					</Description>
				</Header>
				<div className="-mx-2 min-h-0 flex-1 overflow-y-auto px-2 py-3">
					{groups
						.filter(({ files }) => files.length > 0)
						.map(({ reason, files }) => (
							<section key={reason} className="mb-5 last:mb-0">
								<div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
									<h3 className="text-[14px] font-semibold">{t(`${words}.${reason}`)}</h3>
									{reason === "needs_series" && (
										<button
											type="button"
											data-pick-series
											onClick={pickSeries}
											className={cn(FOCUS_RING, "h-7 rounded-full px-3 text-[12.5px] font-semibold text-primary transition-colors hover:bg-primary/10")}
										>
											{t("library.rebuilt.pick")}
										</button>
									)}
								</div>
								<ul className="mt-1.5">
									{files.map(({ path, was, now }) => (
										<li key={path} className="flex items-center gap-2 border-b border-border/50 py-1.5 last:border-b-0">
											<span className="min-w-0 flex-1 text-[12.5px] leading-snug wrap-anywhere text-muted-foreground">
												{was && now && (
													<span className="mb-0.5 flex flex-wrap items-center gap-x-1.5 text-[13.5px] text-foreground">
														<span>{spot(was, reason === "other_series")}</span>
														<ArrowRightIcon aria-label={t("library.rebuilt.now")} weight="bold" className="size-3.5 shrink-0 text-muted-foreground" />
														<span className="font-semibold">{spot(now, reason === "other_series")}</span>
														{reason === "other_episode" && <span className="text-muted-foreground">{now.series}</span>}
													</span>
												)}
												{breakablePath(path)}
											</span>
											<button
												type="button"
												title={t("settings.folders.showShort")}
												aria-label={t("settings.folders.show", { path })}
												onClick={(): void => void revealFiles(path, t("settings.folders.folder_offline"))}
												className={cn(
													FOCUS_RING,
													"grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/6 hover:text-foreground",
												)}
											>
												<FolderOpenIcon aria-hidden weight="bold" className="size-4" />
											</button>
										</li>
									))}
								</ul>
							</section>
						))}
				</div>
				<Footer className="items-center justify-end">
					<Close
						render={
							<Button type="button" variant="secondary" className="h-9 rounded-full px-5 text-[13px]">
								{t("library.job.close")}
							</Button>
						}
					/>
				</Footer>
			</Content>
		</Dialog>
	);
}
