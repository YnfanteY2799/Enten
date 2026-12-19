import { Content, Description, Dialog, Footer, Header, Title, Close } from "@/components/ui/animated/overlay/dialog/index.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import Input from "@/components/ui/animated/form/input/index.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useState, type ReactNode } from "react";

type AddMagnetDialogProps = {
	open: boolean;
	busy: boolean;
	error: string | null;
	onOpenChange: (open: boolean) => void;
	onSubmitMagnet: (magnet: string) => void;
	onBrowseTorrent: () => void;
	onDropTorrentPath: (path: string) => void;
};

/**
 * Add magnet / browse .torrent dialog. Drop a .torrent path onto the panel (Tauri paths).
 *
 * @example
 * ```tsx
 * <AddMagnetDialog open={open} busy={false} error={null} … />
 * ```
 */
export default function AddMagnetDialog(props: AddMagnetDialogProps): ReactNode {
	// Props
	const { open, busy, error, onOpenChange, onSubmitMagnet, onBrowseTorrent, onDropTorrentPath } = props;

	// State
	const [magnet, setMagnet] = useState<string>("");
	const [dragging, setDragging] = useState<boolean>(false);

	// Hooks
	const t = useT();

	// Functions
	function resetAndClose(next: boolean): void {
		if (!next) setMagnet("");
		onOpenChange(next);
	}

	function submit(): void {
		const value = magnet.trim();
		if (!value) return;
		onSubmitMagnet(value);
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
				<div
					className={
						dragging
							? "flex flex-col gap-4 rounded-2xl border border-primary/50 bg-primary/5 p-4"
							: "flex flex-col gap-4"
					}
					onDragEnter={(event): void => {
						event.preventDefault();
						setDragging(true);
					}}
					onDragOver={(event): void => {
						event.preventDefault();
					}}
					onDragLeave={(): void => setDragging(false)}
					onDrop={(event): void => {
						event.preventDefault();
						setDragging(false);
						const file = event.dataTransfer.files[0];
						if (!file) return;
						const withPath = file as File & { path?: string };
						if (typeof withPath.path === "string" && withPath.path.toLowerCase().endsWith(".torrent")) {
							onDropTorrentPath(withPath.path);
						}
					}}
				>
					<Input
						value={magnet}
						autoComplete="off"
						spellCheck={false}
						radius="lg"
						size="lg"
						labelPlacement="outside-top"
						isDisabled={busy}
						onValueChange={setMagnet}
						label={t("downloads.add.magnetLabel")}
						placeholder={t("downloads.add.magnetPlaceholder")}
					/>
					<p className="text-[12.5px] text-muted-foreground">{t("downloads.add.orFile")}</p>
					<Button type="button" variant="secondary" className="h-10 w-full rounded-full" disabled={busy} onClick={onBrowseTorrent}>
						{t("downloads.add.browse")}
					</Button>
					{error && (
						<p role="alert" className="text-[12.5px] text-destructive">
							{error}
						</p>
					)}
				</div>
				<Footer className="items-center justify-between gap-3">
					<Close
						render={
							<Button type="button" variant="ghost" className="rounded-full px-3" disabled={busy}>
								{t("downloads.add.cancel")}
							</Button>
						}
					/>
					<Button type="button" size="lg" disabled={busy || magnet.trim() === ""} className="h-11 rounded-full px-6" onClick={submit}>
						{busy ? t("downloads.add.busy") : t("downloads.add.confirm")}
					</Button>
				</Footer>
			</Content>
		</Dialog>
	);
}
