import { Close, Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import Checkbox from "@/components/ui/animated/form/checkbox/index.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useState, type ReactNode } from "react";

export type RemoveTarget = {
	id: number;
	name: string;
	/** In quarantine. */
	held: boolean;
	/** Half a file from a host. It is of no use without the download, so it goes too and there is nothing to choose. */
	partial?: boolean;
};

type RemoveDialogProps = {
	/** What is being removed, or `null` while the dialog is closed. */
	target: RemoveTarget | null;
	onClose: () => void;
	onRemove: (id: number, deleteFiles: boolean) => void;
};

/**
 * Asks before a download leaves the list, and whether its files go too.
 *
 * Why the box starts ticked for a quarantined one: its files cannot be opened anyway, and would stay on the disk with nothing left to point at them.
 *
 * @example
 * ```tsx
 * <RemoveDialog target={{ id: 4, name: "Dandadan · E19", held: false }} onClose={close} onRemove={remove} />
 * ```
 */
export default function RemoveDialog({ target, onClose, onRemove }: RemoveDialogProps): ReactNode {
	// State
	/** What the box was set to, and for which download. Another one starts fresh. */
	const [choice, setChoice] = useState<{ id: number; files: boolean } | null>(null);

	// Hooks
	const t = useT();

	// Constants
	const open = target !== null;
	const deleteFiles = choice !== null && choice.id === target?.id ? choice.files : (target?.held ?? false);

	// Functions
	function onOpenChange(next: boolean): void {
		if (next) return;
		setChoice(null);
		onClose();
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content open={open} onOpenChange={onOpenChange} position="center" size="default" dismissible backdrop="blur">
				{target && (
					<div className="flex flex-col gap-5">
						<Header className="gap-0">
							<Title className="font-heading text-[22px] leading-tight font-bold tracking-tight">{t("downloads.remove.title", { name: target.name })}</Title>
							<Description className="mt-2.5 text-[14px] leading-relaxed text-muted-foreground">
								{t(target.partial ? "downloads.remove.partialBody" : "downloads.remove.body")}
							</Description>
						</Header>
						{!target.partial && (
							<Checkbox value={deleteFiles} label={t("downloads.remove.files")} onChange={(files): void => setChoice({ id: target.id, files })} />
						)}
						<Footer className="items-center justify-end gap-2">
							<Close
								render={
									<Button type="button" variant="ghost" className="h-9 rounded-full px-4 text-[13px]">
										{t("downloads.remove.cancel")}
									</Button>
								}
							/>
							<Button
								type="button"
								variant="destructive"
								className="h-9 rounded-full px-5 text-[13px]"
								onClick={(): void => {
									onRemove(target.id, deleteFiles);
									onOpenChange(false);
								}}
							>
								{t(deleteFiles ? "downloads.remove.confirmFiles" : "downloads.remove.confirm")}
							</Button>
						</Footer>
					</div>
				)}
			</Content>
		</Dialog>
	);
}
