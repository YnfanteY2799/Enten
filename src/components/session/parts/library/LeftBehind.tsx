import { Close, Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import revealFiles from "@/components/pages/Downloads/utils/revealFiles.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { FolderOpenIcon } from "@phosphor-icons/react";
import { breakablePath, cn } from "@/utils/functions/helpers.ts";
import { useState, type ReactNode } from "react";

import type { LibraryJob } from "@/api/Library/index.ts";

/** What stayed for one of these has a heading of its own, in this order. Anything else is the last one. */
const REASONS = ["in_use", "changed", "no_permission", "qbittorrent", "unknown"] as const;

/**
 * *See which* (D-88): the files that a move left where they were, by why.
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

	// Constants
	const open = job !== null;
	const shown = job ?? last;
	if (job !== null && job !== last) setLast(job);
	const left = shown?.left ?? [];
	const groups = [...REASONS, "other" as const].map((reason) => ({
		reason,
		files: left.filter((one) => (reason === "other" ? !REASONS.some((known) => known === one.reason) : one.reason === reason)),
	}));

	// Functions
	function onOpenChange(next: boolean): void {
		if (!next) onClose();
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content open={open} onOpenChange={onOpenChange} position="center" size="default" dismissible backdrop="blur" className="flex max-h-[80dvh] flex-col">
				<Header className="gap-0">
					<Title className="font-heading text-[22px] leading-tight font-bold tracking-tight">{t("library.left.title")}</Title>
					<Description className="mt-2 text-[14px] leading-relaxed text-muted-foreground">
						{shown && shown.leftCount > left.length ? t("library.left.first", { shown: left.length, count: shown.leftCount }) : t("library.left.body")}
					</Description>
				</Header>
				<div className="-mx-2 min-h-0 flex-1 overflow-y-auto px-2 py-3">
					{groups
						.filter(({ files }) => files.length > 0)
						.map(({ reason, files }) => (
							<section key={reason} className="mb-5 last:mb-0">
								<h3 className="text-[14px] font-semibold">{t(`library.left.${reason}`)}</h3>
								<ul className="mt-1.5">
									{files.map(({ path }) => (
										<li key={path} className="flex items-center gap-2 border-b border-border/50 py-1.5 last:border-b-0">
											<span className="min-w-0 flex-1 text-[12.5px] leading-snug wrap-anywhere text-muted-foreground">{breakablePath(path)}</span>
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
