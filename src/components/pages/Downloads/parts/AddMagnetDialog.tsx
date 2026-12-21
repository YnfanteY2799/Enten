import { Content, Description, Dialog, Footer, Header, Title, Close } from "@/components/ui/animated/overlay/dialog/index.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import Input from "@/components/ui/animated/form/input/index.tsx";
import FormError from "@/components/ui/FormError.tsx";
import useFileDrop from "@/utils/hooks/useFileDrop.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { dropMessage } from "@/utils/functions/helpers.ts";
import { useState, type ReactNode } from "react";

type AddMagnetDialogProps = {
	open: boolean;
	busy: boolean;
	error: string | null;
	onBrowseTorrent: () => void;
	onOpenChange: (open: boolean) => void;
	/** A magnet, or a link to a file on a host. */
	onSubmitLink: (link: string) => void;
	onDropTorrentPath: (path: string) => void;
};

/**
 * Add a magnet, a link to a file, or a .torrent. While it is open, a .torrent dropped anywhere on the window is added,
 * and a dropped magnet or link fills the field.
 *
 * @example
 * ```tsx
 * <AddMagnetDialog open={open} busy={false} error={null} … />
 * ```
 */
export default function AddMagnetDialog(props: AddMagnetDialogProps): ReactNode {
	// Props
	const { open, busy, error, onOpenChange, onSubmitLink, onBrowseTorrent, onDropTorrentPath } = props;

	// State
	const [link, setLink] = useState<string>("");
	const [dropError, setDropError] = useState<string | null>(null);

	// Hooks
	const t = useT();
	const dragging = useFileDrop({
		extensions: ["torrent"],
		enabled: open,
		busy,
		onDrop: (path): void => {
			setDropError(null);
			onDropTorrentPath(path);
		},
		onText: (text): void => {
			setDropError(null);
			setLink(text);
		},
		onError: (cause): void => setDropError(dropMessage(cause, t("drop.wrongTorrent"), t("drop.error"))),
	});

	// Functions
	function resetAndClose(next: boolean): void {
		if (!next) {
			setLink("");
			setDropError(null);
		}
		onOpenChange(next);
	}

	function submit(): void {
		const value = link.trim();
		if (!value) return;
		onSubmitLink(value);
	}

	return (
		<Dialog open={open} onOpenChange={resetAndClose}>
			<Content
				open={open}
				onOpenChange={resetAndClose}
				position="center"
				size="lg"
				showCloseButton
				dismissible={!busy}
				backdrop="blur"
				className="flex flex-col gap-6"
			>
				<Header className="gap-0">
					<Title className="font-heading text-[24px] leading-tight font-bold tracking-tight">{t("downloads.add.title")}</Title>
					<Description className="mt-3 w-full text-[15px] leading-relaxed text-muted-foreground">{t("downloads.add.body")}</Description>
				</Header>
				<div className={dragging ? "flex flex-col gap-4 rounded-2xl border border-primary/50 bg-primary/5 p-4" : "flex flex-col gap-4 pt-5"}>
					<Input
						value={link}
						autoComplete="off"
						spellCheck={false}
						radius="lg"
						size="lg"
						labelPlacement="outside-top"
						isDisabled={busy}
						onValueChange={setLink}
						label={t("downloads.add.linkLabel")}
						placeholder={t("downloads.add.linkPlaceholder")}
					/>
					<p className="text-[12.5px] text-muted-foreground">{t("downloads.add.orFile")}</p>
					<Button type="button" variant="secondary" className="h-10 w-full rounded-full" disabled={busy} onClick={onBrowseTorrent}>
						{t("downloads.add.browse")}
					</Button>
					<FormError>{error ?? dropError}</FormError>
				</div>
				<Footer className="items-center justify-between gap-3">
					<Close
						render={
							<Button type="button" variant="ghost" className="rounded-full px-3" disabled={busy}>
								{t("downloads.add.cancel")}
							</Button>
						}
					/>
					<Button type="button" size="lg" disabled={busy || link.trim() === ""} className="h-11 rounded-full px-6" onClick={submit}>
						{busy ? t("downloads.add.busy") : t("downloads.add.confirm")}
					</Button>
				</Footer>
			</Content>
		</Dialog>
	);
}
