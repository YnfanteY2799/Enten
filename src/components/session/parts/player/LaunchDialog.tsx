import { Close, Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import revealFiles from "@/components/pages/Downloads/utils/revealFiles.ts";
import { clockText, playerName, tellsPosition } from "../../utils/players.ts";
import { unitLabel } from "@/components/pages/Series/utils/words.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { usePlayerStore } from "@/stores/playerStore.ts";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { FolderOpenIcon } from "@phosphor-icons/react";
import { cn } from "@/utils/functions/helpers.ts";
import { useEffect, useState, type ReactNode } from "react";

type Launch = ReturnType<typeof usePlayerStore.getState>["launch"];

/** A player that has not said where it is by then does not tell Enten. */
const SILENT_AFTER_MS = 25_000;

/**
 * What happens after *Watch*: the player opens, plays, and Enten keeps the place. It closes by itself when the player does.
 *
 * @example
 * ```tsx
 * <LaunchDialog launch={launch} />
 * ```
 */
export default function LaunchDialog({ launch }: { launch: Launch }): ReactNode {
	// State
	const [last, setLast] = useState<Launch>(launch);
	const [silent, setSilent] = useState<boolean>(false);

	// Hooks
	const t = useT();
	const { value: prefs } = useSettingsSlice("player");
	const now = usePlayerStore((state) => (last ? (state.open.get(last.target.fileId) ?? null) : null));

	// Constants
	const open = launch !== null;
	// It keeps its text while it closes.
	if (launch && launch !== last) setLast(launch);

	// Effects
	useEffect(() => {
		if (!launch) return;
		setSilent(false);
		const timer = setTimeout(() => setSilent(true), SILENT_AFTER_MS);
		return (): void => clearTimeout(timer);
	}, [launch]);

	// Functions
	function onOpenChange(next: boolean): void {
		if (!next) usePlayerStore.setState({ launch: null });
	}

	function stateText(player: string, follows: boolean): string {
		if (!follows || (silent && (!now || now.state === "opening"))) return t("player.launch.blind", { player });
		if (now?.state === "paused") return t("player.launch.paused", { player, at: clockText(now.positionS ?? 0) });
		if (now?.state === "playing") return t("player.launch.playing", { player, percent: prefs.watchedAt });
		return t("player.launch.opening", { player });
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content open={open} onOpenChange={onOpenChange} position="center" size="default" animation="pop" dismissible backdrop="blur">
				{last && (
					<div className="flex flex-col gap-4">
						<Header className="gap-0">
							<div className="flex items-center gap-4">
								{last.target.cover && (
									<img
										alt=""
										draggable={false}
										src={last.target.cover}
										referrerPolicy="no-referrer"
										className="h-21 w-14 shrink-0 rounded-[10px] bg-primary/12 object-cover"
									/>
								)}
								<div className="min-w-0">
									{last.target.unit && (
										<p className="text-[11.5px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">{unitLabel(last.target.unit, t)}</p>
									)}
									<Title className="mt-0.5 line-clamp-2 pb-0.5 font-heading text-[21px] leading-tight font-bold">{last.target.series}</Title>
									{last.target.name && <p className="truncate text-[13.5px] text-muted-foreground">{last.target.name}</p>}
								</div>
							</div>
							<Description className="mt-4 flex items-start gap-2.5 text-[14px] leading-relaxed text-foreground/85" aria-live="polite">
								<span
									aria-hidden
									className={cn(
										"mt-[0.5em] size-2 shrink-0 rounded-full bg-primary",
										tellsPosition(last.player) && (!now || now.state === "opening")
											? "motion-safe:animate-pulse"
											: now?.state === "paused" && "bg-muted-foreground",
									)}
								/>
								{stateText(playerName(last.player, t), tellsPosition(last.player))}
							</Description>
						</Header>
						{last.target.path && (
							<p className="rounded-[12px] bg-muted px-3 py-2 font-mono text-[12px] leading-relaxed break-all text-muted-foreground">{last.target.path}</p>
						)}
						<Footer className="items-center justify-end gap-2">
							{last.target.path && (
								<Button
									type="button"
									variant="ghost"
									className="mr-auto h-9 rounded-full px-4 text-[13px]"
									onClick={(): void => void revealFiles(last.target.path, t("series.file.gone"))}
								>
									<FolderOpenIcon aria-hidden weight="bold" className="size-4" />
									{t("series.menu.show")}
								</Button>
							)}
							<Close
								render={
									<Button type="button" className="h-9 rounded-full px-5 text-[13px]">
										{t("player.launch.done")}
									</Button>
								}
							/>
						</Footer>
					</div>
				)}
			</Content>
		</Dialog>
	);
}
