import { Close, Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import { BookOpenTextIcon, DesktopIcon, FolderOpenIcon } from "@phosphor-icons/react";
import { saveSliceNow, type ExternalReaderPrefs } from "@/stores/settingsStore.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import DitherCard from "@/components/ui/dither/DitherCard.tsx";
import { readerDetectOptions } from "@/api/Reader/index.ts";
import { useReaderStore } from "@/stores/readerStore.ts";
import FormError from "@/components/ui/FormError.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { ipcMessage } from "@/utils/functions/helpers.ts";
import { chooseProgram } from "../../utils/players.ts";
import { useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import useRead from "../../utils/useRead.ts";
import ProgramRow from "../ProgramRow.tsx";

/**
 * Which program opens manga: the first *Read* asks it, and Settings → Reader. Choosing one saves it, and goes on with the chapter that waited.
 *
 * @example
 * ```tsx
 * <ReaderPickDialog />
 * ```
 */
export default function ReaderPickDialog(): ReactNode {
	// State
	const [problem, setProblem] = useState<string | null>(null);

	// Hooks
	const t = useT();
	const read = useRead();
	const picking = useReaderStore((state) => state.picking);
	const open = picking !== null;
	const { data: found, isPending } = useQuery({ ...readerDetectOptions, enabled: open });

	// Functions
	function onOpenChange(next: boolean): void {
		if (next) return;
		setProblem(null);
		useReaderStore.setState({ picking: null });
	}

	async function use(external: ExternalReaderPrefs): Promise<void> {
		const target = picking?.target ?? null;
		try {
			await saveSliceNow("reader.external", external);
		} catch (cause) {
			setProblem(ipcMessage(cause, t("undo.failed")));
			return;
		}
		onOpenChange(false);
		if (target) read(target, true);
	}

	async function choose(): Promise<void> {
		try {
			const program = await chooseProgram(t, t("reader.choose"));
			if (program) await use({ kind: "program", path: program.path });
		} catch (cause) {
			setProblem(ipcMessage(cause, t("undo.failed")));
		}
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content open={open} onOpenChange={onOpenChange} position="center" size="default" animation="pop" dismissible backdrop="blur">
				<div className="flex flex-col gap-4">
					<Header className="gap-0">
						<Title className="font-heading text-[23px] leading-tight font-bold tracking-tight">{t("reader.pick.title")}</Title>
						<Description className="mt-2 text-[14px] leading-relaxed text-muted-foreground">
							{t(picking?.lost ? "reader.pick.lost" : "reader.pick.hint")}
						</Description>
					</Header>
					<ul className="-mx-2 my-0 flex list-none flex-col p-0">
						{isPending && (
							<li role="status" aria-label={t("reader.pick.looking")}>
								<DitherCard index={0} className="aspect-auto h-14 rounded-[16px]" />
							</li>
						)}
						{found?.map(({ name, path }) => (
							<ProgramRow
								key={name}
								name={name}
								title={path}
								icon={BookOpenTextIcon}
								hint={t("reader.pick.here")}
								onPick={(): void => void use({ kind: "program", path })}
							/>
						))}
						<ProgramRow
							icon={DesktopIcon}
							name={t("reader.system")}
							hint={t("reader.pick.systemHint")}
							onPick={(): void => void use({ kind: "system", path: "" })}
						/>
						<ProgramRow icon={FolderOpenIcon} name={t("player.pick.other")} hint={t("player.pick.otherHint")} onPick={(): void => void choose()} />
					</ul>
					<FormError>{problem}</FormError>
					<Footer className="items-center justify-end gap-2">
						<p className="mr-auto min-w-0 text-[12.5px] text-muted-foreground">{picking?.target && t("reader.pick.later")}</p>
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
