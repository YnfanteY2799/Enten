import { Close, Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import { ClockIcon, CopyIcon, CheckIcon, EyeIcon, PlugsIcon, UserIcon } from "@phosphor-icons/react";
import useCopied from "@/components/pages/Search/utils/useCopied.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { ipcCode, ipcMessage } from "@/utils/functions/helpers.ts";
import { shareCreate } from "@/api/Library/index.ts";
import FormError from "@/components/ui/FormError.tsx";
import { FIELD_CLASS } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useMutation } from "@tanstack/react-query";
import { cn } from "@/utils/functions/helpers.ts";
import Select from "@/components/ui/Select.tsx";
import { useState, type ReactNode } from "react";
import { Link } from "react-router";

import type { Icon } from "@phosphor-icons/react";
import type { ShareFile } from "../utils/share.ts";

type ShareDialogProps = {
	/** Every file of the series that is here. */
	files: ReadonlyArray<ShareFile>;
	/** The id of the file it opens with. `null` closes it. */
	first: number | null;
	onClose: () => void;
};

/** What to know before the link is made. */
const POINTS: ReadonlyArray<{ name: string; icon: Icon }> = [
	{ name: "open", icon: ClockIcon },
	{ name: "port", icon: PlugsIcon },
	{ name: "seen", icon: EyeIcon },
	{ name: "you", icon: UserIcon },
];

const KNOWN: ReadonlySet<string> = new Set(["share_private", "share_needs_dht", "file_missing", "share_failed", "guard_holding"]);

/** Which file, what to know, and then the link. */
function ShareBody({ files, first, onClose }: Omit<ShareDialogProps, "first"> & { first: number }): ReactNode {
	// State
	const [picked, setPicked] = useState<number>(first);

	// Hooks
	const t = useT();
	const [copied, copy] = useCopied();
	const { mutate, data, error, isPending, reset } = useMutation({ mutationFn: (fileId: number) => shareCreate(fileId) });

	// Constants
	const file = (files.find((one) => one.file.id === picked) ?? files[0])?.file ?? null;
	const code = error ? ipcCode(error) : null;
	const problem = error ? (code && KNOWN.has(code) ? t(`series.share.${code}`) : ipcMessage(error, t("series.share.share_failed"))) : null;

	// Functions
	function pick(id: string): void {
		setPicked(Number(id));
		reset();
	}

	return (
		<div className="flex flex-col gap-5">
			<Header className="gap-0">
				<Title className="font-heading text-[23px] leading-tight font-bold tracking-tight">{t(data ? "series.share.ready" : "series.share.title")}</Title>
				<Description className="mt-2.5 text-[14px] leading-relaxed text-muted-foreground">
					{data ? t(`series.share.${data.kind}`) : <span className="break-all">{file?.name}</span>}
				</Description>
			</Header>
			{!data && files.length > 1 && file && (
				<label className="flex items-center gap-3 text-[14px] font-medium">
					{t("series.share.which")}
					<Select
						size="md"
						onChange={pick}
						disabled={isPending}
						value={String(file.id)}
						className="min-w-0 flex-1"
						options={files.map((one) => ({ value: String(one.file.id), label: one.label }))}
					/>
				</label>
			)}
			{data ? (
				<div className="flex gap-2">
					<input
						readOnly
						value={data.magnet}
						aria-label={t("series.share.link")}
						onFocus={(event): void => event.target.select()}
						className={cn(FIELD_CLASS, "h-10 min-w-0 flex-1 font-mono text-[12.5px]")}
					/>
					<Button type="button" className="h-10 rounded-full px-5" onClick={(): void => void copy(data.magnet)}>
						{copied ? <CheckIcon aria-hidden weight="bold" className="size-4" /> : <CopyIcon aria-hidden weight="bold" className="size-4" />}
						{t(copied ? "series.share.copied" : "series.share.copy")}
					</Button>
				</div>
			) : (
				<ul className="m-0 flex list-none flex-col gap-3 p-0 text-[14px] leading-relaxed">
					{POINTS.map(({ name, icon: Glyph }) => (
						<li key={name} className="flex gap-3">
							<Glyph aria-hidden weight="duotone" className="mt-0.5 size-5 shrink-0 text-primary" />
							{t(`series.share.point.${name}`)}
						</li>
					))}
				</ul>
			)}
			<FormError>{problem ?? (file ? null : t("series.share.file_missing"))}</FormError>
			<Footer className="items-center justify-end gap-2">
				{data && (
					<Link
						to="/Downloads?tab=seeding"
						onClick={onClose}
						className="mr-auto text-[13.5px] font-medium underline decoration-foreground/40 underline-offset-4 hover:decoration-primary"
					>
						{t("series.share.stop")}
					</Link>
				)}
				{data && files.length > 1 && (
					<Button type="button" variant="ghost" className="h-9 rounded-full px-4 text-[13px]" onClick={reset}>
						{t("series.share.another")}
					</Button>
				)}
				<Close
					render={
						<Button type="button" variant="ghost" className="h-9 rounded-full px-4 text-[13px]">
							{t(data ? "dialog.close" : "series.cancel")}
						</Button>
					}
				/>
				{!data && (
					<Button type="button" disabled={isPending || !file} className="h-9 rounded-full px-5 text-[13px]" onClick={(): void => file && mutate(file.id)}>
						{t(isPending ? "series.share.making" : "series.share.make")}
					</Button>
				)}
			</Footer>
		</div>
	);
}

/**
 * *Share* (D-78): which file of the series, what sharing it means, then a magnet link for it. Enten sends the link nowhere.
 *
 * @example
 * ```tsx
 * <ShareDialog files={shareFiles(detail, t)} first={sharing} onClose={() => setSharing(null)} />
 * ```
 */
export default function ShareDialog({ files, first, onClose }: ShareDialogProps): ReactNode {
	// Constants
	const open = first !== null;

	// Functions
	function onOpenChange(next: boolean): void {
		if (!next) onClose();
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content open={open} onOpenChange={onOpenChange} position="center" size="lg" dismissible backdrop="blur">
				{first !== null && <ShareBody key={first} files={files} first={first} onClose={onClose} />}
			</Content>
		</Dialog>
	);
}
