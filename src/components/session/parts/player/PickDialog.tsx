import { Close, Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import { ArrowSquareOutIcon, FilmSlateIcon, FolderOpenIcon } from "@phosphor-icons/react";
import { playerDetectOptions, seriesSetPlayer } from "@/api/Player/index.ts";
import { saveSliceNow, useSettingsSlice, type ExternalPlayerPrefs } from "@/stores/settingsStore.ts";
import { chooseProgram, tellsPosition, withProgram } from "../../utils/players.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import DitherCard from "@/components/ui/dither/DitherCard.tsx";
import { usePlayerStore } from "@/stores/playerStore.ts";
import FormError from "@/components/ui/FormError.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { ipcMessage } from "@/utils/functions/helpers.ts";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import usePlay from "../../utils/usePlay.ts";
import ProgramRow from "../ProgramRow.tsx";

type Picking = ReturnType<typeof usePlayerStore.getState>["picking"];

/**
 * The first *Watch*: which program opens episodes. Choosing one saves it and goes on with the episode.
 *
 * @example
 * ```tsx
 * <PickDialog picking={picking} />
 * ```
 */
export default function PickDialog({ picking }: { picking: Picking }): ReactNode {
	const open = picking !== null;

	// State
	const [problem, setProblem] = useState<string | null>(null);

	// Hooks
	const t = useT();
	const play = usePlay();
	const { value: prefs } = useSettingsSlice("player.external");
	const { data: found, isPending } = useQuery({ ...playerDetectOptions, enabled: open });

	// Functions
	function onOpenChange(next: boolean): void {
		if (next) return;
		setProblem(null);
		usePlayerStore.setState({ picking: null });
	}

	async function use(external: Partial<ExternalPlayerPrefs>): Promise<void> {
		if (!picking) return;
		const { target, lost } = picking;
		if (external.kind === "enten") await saveSliceNow("player", { builtin: true });
		else {
			await saveSliceNow("player", { builtin: false });
			await saveSliceNow("player.external", external);
		}
		// The one that is gone may be the one this series had of its own.
		if (lost && target.seriesId !== null) await seriesSetPlayer(target.seriesId, null).catch(() => undefined);
		onOpenChange(false);
		play(target);
	}

	async function choose(): Promise<void> {
		try {
			const program = await chooseProgram(t);
			if (program) await use(withProgram(prefs, program));
		} catch (cause) {
			setProblem(ipcMessage(cause, t("player.error.player_failed")));
		}
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content open={open} onOpenChange={onOpenChange} position="center" size="default" animation="pop" dismissible backdrop="blur">
				<div className="flex flex-col gap-4">
					<Header className="gap-0">
						<Title className="font-heading text-[23px] leading-tight font-bold tracking-tight">{t("player.pick.title")}</Title>
						<Description className="mt-2 text-[14px] leading-relaxed text-muted-foreground">
							{t(picking?.lost ? "player.pick.lost" : found?.length === 0 ? "player.pick.none" : "player.pick.hint")}
						</Description>
					</Header>
					<ul className="-mx-2 my-0 flex list-none flex-col p-0">
						{isPending && (
							<li role="status" aria-label={t("player.pick.looking")}>
								<DitherCard index={0} className="aspect-auto h-14 rounded-[16px]" />
							</li>
						)}
						{found?.map(({ kind, name, path }) => (
							<ProgramRow
								key={kind}
								name={name}
								title={path}
								icon={FilmSlateIcon}
								onPick={(): void => void use({ kind, path: "" })}
								hint={t(kind === "enten" ? "player.enten" : tellsPosition(kind) ? "player.follows" : "player.blind")}
							/>
						))}
						{found?.length === 0 && (
							<ProgramRow
								icon={ArrowSquareOutIcon}
								name={t("player.pick.vlc")}
								hint={t("player.pick.vlcHint")}
								onPick={(): void => void openUrl("https://www.videolan.org/vlc/").catch(() => undefined)}
							/>
						)}
						<ProgramRow icon={FolderOpenIcon} name={t("player.pick.other")} hint={t("player.pick.otherHint")} onPick={(): void => void choose()} />
					</ul>
					<FormError>{problem}</FormError>
					<Footer className="items-center justify-end gap-2">
						<p className="mr-auto min-w-0 text-[12.5px] text-muted-foreground">{t("player.pick.later")}</p>
						<Close
							render={
								<Button type="button" variant="ghost" className="h-9 rounded-full px-4 text-[13px]">
									{t("series.cancel")}
								</Button>
							}
						/>
					</Footer>
				</div>
			</Content>
		</Dialog>
	);
}
