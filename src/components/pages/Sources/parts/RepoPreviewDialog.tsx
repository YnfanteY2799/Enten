import { Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import Checkbox from "@/components/ui/animated/form/checkbox/index.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useState, type ReactNode } from "react";

import type { RepoPreview } from "@/api/Sources/index.ts";

type RepoPreviewDialogProps = {
	preview: RepoPreview | null;
	busy: boolean;
	onOpenChange: (open: boolean) => void;
	onConfirm: () => void;
};

/** What the repository holds and which hosts it may reach. */
function RepoFacts({ preview }: { preview: RepoPreview }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<>
			<div>
				{preview.signed ? (
					<p>
						{t("sources.repos.preview.signed")}
						{preview.fingerprint && <span className="mt-1 block font-mono text-[12px] text-muted-foreground">{preview.fingerprint}</span>}
					</p>
				) : (
					<p className="font-medium text-amber-700 dark:text-amber-400">{t("sources.repos.preview.unsigned")}</p>
				)}
			</div>

			{preview.alreadyAdded && <p className="text-muted-foreground">{t("sources.repos.preview.alreadyAdded")}</p>}

			<ul className="space-y-1 text-muted-foreground">
				<li>
					{t("sources.repos.preview.byMode", {
						anime: preview.byMode.anime,
						manga: preview.byMode.manga,
						both: preview.byMode.both,
						total: preview.pluginCount,
					})}
				</li>
				{preview.byLang.length > 0 && (
					<li>
						{t("sources.repos.preview.byLang", {
							langs: preview.byLang.map((row) => `${row.lang} (${row.count})`).join(", "),
						})}
					</li>
				)}
				{preview.nsfwCount > 0 && <li>{t("sources.repos.preview.nsfw", { count: preview.nsfwCount })}</li>}
				{preview.hosts.length > 0 && <li>{t("sources.repos.preview.hosts", { hosts: preview.hosts.join(", ") })}</li>}
				{preview.wasmCount > 0 && (
					<li>
						{t("sources.repos.preview.wasm", { count: preview.wasmCount })} {t("sources.repos.preview.sandbox")}
					</li>
				)}
			</ul>

			{preview.sampleNames.length > 0 && (
				<div>
					<div className="mb-1 text-[11px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">{t("sources.repos.preview.names")}</div>
					<ul className="space-y-0.5 text-foreground/90">
						{preview.sampleNames.map((name) => (
							<li key={name} className="truncate">
								{name}
							</li>
						))}
					</ul>
				</div>
			)}
		</>
	);
}

type RepoPreviewBodyProps = { preview: RepoPreview; busy: boolean; onClose: () => void; onConfirm: () => void };

/** Owns the trust tick, so it unmounts with its preview: trusting one repository must never carry over to the next. */
function RepoPreviewBody({ preview, busy, onClose, onConfirm }: RepoPreviewBodyProps): ReactNode {
	// State
	const [trusted, setTrusted] = useState<boolean>(false);

	// Hooks
	const t = useT();

	return (
		<>
			<Header>
				<Title className="font-heading text-[24px] font-bold tracking-tight">{t("sources.repos.preview.title")}</Title>
				<Description className="text-[13px] text-muted-foreground">
					{preview.name} · {preview.host}
				</Description>
			</Header>
			<div className="flex flex-col gap-4 text-[13px]">
				<RepoFacts preview={preview} />

				{!preview.alreadyAdded && (
					<Checkbox
						checked={trusted}
						label={preview.signed ? t("sources.repos.preview.trustSigned") : t("sources.repos.preview.trustUnsigned")}
						onCheckedChange={(checked): void => setTrusted(checked === true)}
					/>
				)}
			</div>
			<Footer className="justify-end gap-2">
				<Button type="button" variant="ghost" className="rounded-full" onClick={onClose}>
					{t("sources.sheet.done")}
				</Button>
				{!preview.alreadyAdded && (
					<Button type="button" disabled={!trusted || busy} className="rounded-full" onClick={onConfirm}>
						{busy ? t("sources.repos.preview.adding") : t("sources.repos.preview.add")}
					</Button>
				)}
			</Footer>
		</>
	);
}

/**
 * F85 Look before you trust it — signature, counts, hosts, trust tick, then Add.
 */
export default function RepoPreviewDialog({ preview, busy, onOpenChange, onConfirm }: RepoPreviewDialogProps): ReactNode {
	// Constants
	const open = preview !== null;

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content size="default" open={open} dismissible animation="lift" backdrop="blur" showCloseButton onOpenChange={onOpenChange}>
				{preview && <RepoPreviewBody preview={preview} busy={busy} onClose={(): void => onOpenChange(false)} onConfirm={onConfirm} />}
			</Content>
		</Dialog>
	);
}
