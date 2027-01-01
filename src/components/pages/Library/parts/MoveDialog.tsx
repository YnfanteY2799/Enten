import { Close, Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import { libraryMove, type LibraryItem } from "@/api/Library/index.ts";
import { breakablePath, cn, formatSizeBytes, ipcCode, ipcMessage } from "@/utils/functions/helpers.ts";
import MoveFacts from "@/components/ui/cards/folder/MoveFacts.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { useLibraryBusy } from "@/stores/libraryJobStore.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useState, type ReactNode } from "react";
import useMoveTarget from "../utils/useMoveTarget.ts";

import type { Mode } from "@/types/common.ts";

type MoveDialogProps = {
	mode: Mode;
	/** `null` closes it. */
	items: ReadonlyArray<LibraryItem> | null;
	/** The folder these files are in, when it is one: it is no place to move them to. */
	folder?: string | null;
	onClose: () => void;
};

/** What `library_move` can say no with, and has words for. */
const ERRORS: ReadonlySet<string> = new Set(["folder_offline", "job_running", "disk_reserve"]);

/**
 * *Move to…* (D-88): one series or several to another folder of the library. Says whether they fit and how long that is before it starts.
 *
 * @example
 * ```tsx
 * <MoveDialog mode="anime" items={moving} onClose={() => setMoving(null)} />
 * ```
 */
export default function MoveDialog({ mode, items, folder = null, onClose }: MoveDialogProps): ReactNode {
	// State
	const [problem, setProblem] = useState<string | null>(null);
	const [sending, setSending] = useState<boolean>(false);
	/** What it shows while it goes away. */
	const [last, setLast] = useState<ReadonlyArray<LibraryItem>>([]);

	// Hooks
	const t = useT();
	const moving = useLibraryBusy();
	const open = items !== null;

	// Constants
	const shown = items ?? last;
	if (items !== null && items !== last) setLast(items);
	const bytes = shown.reduce((sum, item) => sum + item.bytes, 0);
	const { targets, target, facts, pick } = useMoveTarget({ mode, open, folder, bytes });

	// Functions
	function onOpenChange(next: boolean): void {
		if (next) return;
		pick(null);
		setProblem(null);
		onClose();
	}

	async function move(): Promise<void> {
		if (!target) return;
		setSending(true);
		setProblem(null);
		try {
			await libraryMove(
				shown.map(({ seriesId }) => seriesId),
				target.path,
			);
			onOpenChange(false);
		} catch (cause) {
			const code = ipcCode(cause);
			setProblem(code !== null && ERRORS.has(code) ? t(`settings.folders.${code}`) : ipcMessage(cause, t("undo.failed")));
		} finally {
			setSending(false);
		}
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content open={open} onOpenChange={onOpenChange} position="center" size="default" dismissible backdrop="blur">
				<div className="flex flex-col gap-5">
					<Header className="gap-0">
						<Title className="font-heading text-[22px] leading-tight font-bold tracking-tight">
							{t("library.move.series", { count: shown.length, name: shown[0]?.title ?? "" })}
						</Title>
						<Description className="mt-2 text-[14px] leading-relaxed text-muted-foreground">
							{t("library.move.seriesBody", { size: formatSizeBytes(bytes) })}
						</Description>
					</Header>
					<div role="radiogroup" aria-label={t("library.move.where")} className="flex flex-col gap-1.5">
						{targets.map(({ path, online, freeBytes, main }) => {
							const on = path === target?.path;
							return (
								<label
									key={path}
									className={cn(
										"flex items-center gap-3 rounded-2xl border px-4 py-2.5 transition-colors has-focus-visible:ring-2 has-focus-visible:ring-ring",
										on ? "border-foreground/60 bg-foreground/5" : "border-border hover:bg-foreground/3",
										!online && "opacity-55",
									)}
								>
									<input
										type="radio"
										name="move-to"
										value={path}
										checked={on}
										disabled={!online}
										onChange={(): void => pick(path)}
										className="size-4 shrink-0 accent-foreground"
									/>
									<span className="min-w-0">
										<span className="block text-[14px] leading-snug font-medium wrap-anywhere">{breakablePath(path)}</span>
										<span className="mt-0.5 block text-[12.5px] text-muted-foreground tabular-nums">
											{[
												main && t("settings.folders.main"),
												online ? freeBytes !== null && t("settings.folders.free", { size: formatSizeBytes(freeBytes) }) : t("library.move.away"),
											]
												.filter(Boolean)
												.join(" · ")}
										</span>
									</span>
								</label>
							);
						})}
					</div>
					{target?.online && <MoveFacts facts={facts} />}
					{(problem !== null || moving) && (
						<p role="alert" className="text-[13px] leading-relaxed text-destructive">
							{problem ?? t("settings.folders.job_running")}
						</p>
					)}
					<Footer className="items-center justify-end gap-2">
						<Close
							render={
								<Button type="button" variant="ghost" className="h-9 rounded-full px-4 text-[13px]">
									{t("library.move.cancel")}
								</Button>
							}
						/>
						<button
							type="button"
							data-move-now
							disabled={sending || moving || !target?.online || !facts?.fits}
							onClick={(): void => void move()}
							className={cn(
								FOCUS_RING,
								"h-9 rounded-full bg-foreground px-5 text-[13px] font-semibold text-background transition-opacity hover:opacity-88 disabled:pointer-events-none disabled:opacity-45",
							)}
						>
							{t("library.move.now")}
						</button>
					</Footer>
				</div>
			</Content>
		</Dialog>
	);
}
