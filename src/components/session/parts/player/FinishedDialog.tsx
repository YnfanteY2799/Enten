import { Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import { LIBRARY_KEY, progressSet } from "@/api/Library/index.ts";
import { ipcMessage } from "@/utils/functions/helpers.ts";
import { unitLabel } from "@/components/pages/Series/utils/words.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { clockText, playerName } from "../../utils/players.ts";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { usePlayerStore } from "@/stores/playerStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import FormError from "@/components/ui/FormError.tsx";
import { useState, type ReactNode } from "react";

import type { PlayerEvent } from "@/api/Player/index.ts";

/** *Yes* for every episode in the file, or the place it must have got to. */
async function save({ question, finished }: { question: PlayerEvent; finished: boolean }): Promise<void> {
	const { unitId, unitIds, positionS, durationS } = question;
	if (finished) {
		await Promise.all(unitIds.map((id) => progressSet(id, { fraction: 1, completed: true })));
		return;
	}
	if (unitId === null || positionS === null || !durationS) return;
	await progressSet(unitId, { fraction: Math.min(1, positionS / durationS), positionS });
}

/**
 * *Did you finish episode 27?*, for a player that never says where it is. The likely answer, by how long it was open, is the filled button.
 * Closing it writes nothing.
 *
 * @example
 * ```tsx
 * <FinishedDialog question={question} />
 * ```
 */
export default function FinishedDialog({ question }: { question: PlayerEvent | null }): ReactNode {
	// State
	const [last, setLast] = useState<PlayerEvent | null>(question);

	// Hooks
	const t = useT();
	const client = useQueryClient();
	const { value: prefs } = useSettingsSlice("player");
	const { mutate, error, isPending, reset } = useMutation({
		mutationFn: save,
		onSuccess: async () => {
			close();
			await client.invalidateQueries({ queryKey: [LIBRARY_KEY, "anime"] });
		},
	});

	// Constants
	const open = question !== null;
	if (question && question !== last) setLast(question);
	const at = last?.positionS ?? null;
	const length = last?.durationS ?? null;
	const known = at !== null && length !== null && length > 0;
	const likely = known && (at / length) * 100 >= prefs.watchedAt;

	// Functions
	function close(): void {
		reset();
		usePlayerStore.setState(({ asking }) => ({ asking: asking.slice(1) }));
	}

	function onOpenChange(next: boolean): void {
		if (!next) close();
	}

	function answer(finished: boolean): void {
		if (question) mutate({ question, finished });
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content open={open} onOpenChange={onOpenChange} position="center" size="default" animation="pop" dismissible backdrop="blur">
				{last?.unit && (
					<div className="flex flex-col gap-4">
						<Header className="gap-0">
							{last.title && <p className="truncate text-[13.5px] font-semibold text-muted-foreground">{last.title}</p>}
							<Title className="mt-1 font-heading text-[23px] leading-tight font-bold tracking-tight">
								{t("player.finished.title", { unit: unitLabel(last.unit, t) })}
							</Title>
							<Description className="mt-2 text-[14px] leading-relaxed text-foreground/80">
								{t("player.finished.why", { player: playerName(last.player, t) })}{" "}
								{known && t("player.finished.about", { at: clockText(at), length: clockText(length) })}
							</Description>
						</Header>
						<FormError>{error ? ipcMessage(error, t("undo.failed")) : null}</FormError>
						<Footer className="flex-wrap items-center justify-end gap-2">
							<Button
								type="button"
								disabled={isPending}
								variant={likely ? "ghost" : "default"}
								onClick={(): void => answer(false)}
								className="h-9 rounded-full px-5 text-[13px]"
							>
								{known ? t("player.finished.no", { at: clockText(at) }) : t("player.finished.notYet")}
							</Button>
							<Button
								type="button"
								disabled={isPending}
								variant={likely ? "default" : "ghost"}
								onClick={(): void => answer(true)}
								className="h-9 rounded-full px-5 text-[13px]"
							>
								{t("player.finished.yes")}
							</Button>
						</Footer>
					</div>
				)}
			</Content>
		</Dialog>
	);
}
