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
	/** *Add repository*, for one not added yet. */
	onConfirm: () => void;
	/** *Trust the new key* (`null`: trust it unsigned), for one added whose key changed (`keyChange`). */
	onTrust: (publicKey: string | null) => void;
};

/** How an added repository's index no longer matches what Enten pinned. */
export type KeyChange = "newKey" | "unsigned" | "broken";

/**
 * Whether the preview is of a repository already added whose key changed: signed with another key, no longer signed,
 * or carrying a signature that matches no key. `null` for a new repository, or one that still matches.
 *
 * @example
 * ```ts
 * keyChange(preview); // "newKey"
 * ```
 */
export function keyChange(preview: RepoPreview): KeyChange | null {
	if (!preview.alreadyAdded || !preview.pinned?.signed) return null;
	if (preview.signatureBroken) return "broken";
	if (!preview.signed) return "unsigned";
	return preview.fingerprint !== preview.pinned.fingerprint ? "newKey" : null;
}

/** What the repository holds and which hosts it may reach. `compact` leaves out the signature, said above it. */
function RepoFacts({ preview, compact = false }: { preview: RepoPreview; compact?: boolean }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<>
			<div hidden={compact}>
				{preview.signed ? (
					<p>
						{t("sources.repos.preview.signed")}
						{preview.fingerprint && <span className="mt-1 block font-mono text-[12px] text-muted-foreground">{preview.fingerprint}</span>}
					</p>
				) : (
					<p className="font-medium text-amber-700 dark:text-amber-400">{t("sources.repos.preview.unsigned")}</p>
				)}
			</div>

			{preview.alreadyAdded && !compact && <p className="text-muted-foreground">{t("sources.repos.preview.alreadyAdded")}</p>}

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

type RepoPreviewBodyProps = { preview: RepoPreview; busy: boolean; onClose: () => void; onConfirm: () => void; onTrust: (publicKey: string | null) => void };

/** The pinned key beside the one the index has now, in the fingerprint's own type. */
function KeyCompare({ preview, change }: { preview: RepoPreview; change: KeyChange }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<dl className="grid grid-cols-[auto_1fr] items-baseline gap-x-4 gap-y-1.5 rounded-xl border border-border/60 bg-foreground/[0.03] px-4 py-3">
			<dt className="text-muted-foreground">{t("sources.repos.key.pinned")}</dt>
			<dd className="font-mono text-[12px] text-foreground/70 line-through decoration-foreground/30">{preview.pinned?.fingerprint ?? "—"}</dd>
			<dt className="text-muted-foreground">{t("sources.repos.key.now")}</dt>
			<dd className={change === "newKey" ? "font-mono text-[12px] font-medium text-foreground" : "font-medium text-amber-700 dark:text-amber-400"}>
				{change === "newKey" ? preview.fingerprint : change === "unsigned" ? t("sources.repos.key.notSigned") : t("sources.repos.key.noMatch")}
			</dd>
		</dl>
	);
}

/** F85 asks again: an added repository whose key changed. Says what changed, warns, and trusts only what it shows. */
function KeyChangeBody({ preview, change, busy, onClose, onTrust }: Omit<RepoPreviewBodyProps, "onConfirm"> & { change: KeyChange }): ReactNode {
	// State
	const [trusted, setTrusted] = useState<boolean>(false);

	// Hooks
	const t = useT();

	return (
		<>
			<Header>
				<Title className="font-heading text-[24px] font-bold tracking-tight">{t(`sources.repos.key.title.${change}`)}</Title>
				<Description className="text-[13px] text-muted-foreground">
					{preview.name} · {preview.host}
				</Description>
			</Header>
			<div className="flex flex-col gap-4 text-[13px]" data-test="repo-key-change">
				<p className="leading-relaxed text-foreground/90">{t(`sources.repos.key.lead.${change}`)}</p>
				<KeyCompare preview={preview} change={change} />
				{change !== "broken" && <p className="leading-relaxed font-medium text-red-700 dark:text-red-400">{t("sources.repos.key.warning")}</p>}
				<RepoFacts preview={preview} compact />
				{change !== "broken" && (
					<Checkbox
						checked={trusted}
						label={change === "newKey" ? t("sources.repos.key.trustNew") : t("sources.repos.preview.trustUnsigned")}
						onCheckedChange={(checked): void => setTrusted(checked === true)}
					/>
				)}
			</div>
			<Footer className="justify-end gap-2">
				<Button type="button" variant="ghost" className="rounded-full" onClick={onClose}>
					{t("sources.sheet.done")}
				</Button>
				{change !== "broken" && (
					<Button
						type="button"
						disabled={!trusted || busy}
						className="rounded-full disabled:opacity-40"
						onClick={(): void => onTrust(change === "newKey" ? (preview.publicKey ?? null) : null)}
					>
						{busy ? t("sources.repos.key.trusting") : change === "newKey" ? t("sources.repos.key.trustNewButton") : t("sources.repos.key.trustUnsignedButton")}
					</Button>
				)}
			</Footer>
		</>
	);
}

/** Owns the trust tick, so it unmounts with its preview: trusting one repository must never carry over to the next. */
function RepoPreviewBody({ preview, busy, onClose, onConfirm, onTrust }: RepoPreviewBodyProps): ReactNode {
	// State
	const [trusted, setTrusted] = useState<boolean>(false);

	// Hooks
	const t = useT();

	// Constants
	const change = keyChange(preview);

	if (change !== null) return <KeyChangeBody preview={preview} change={change} busy={busy} onClose={onClose} onTrust={onTrust} />;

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
					<Button type="button" disabled={!trusted || busy} className="rounded-full disabled:opacity-40" onClick={onConfirm}>
						{busy ? t("sources.repos.preview.adding") : t("sources.repos.preview.add")}
					</Button>
				)}
			</Footer>
		</>
	);
}

/**
 * F85 Look before you trust it — signature, counts, hosts, trust tick, then Add. For a repository already added whose
 * key changed, it asks again instead: the pinned key beside the new one, and *Trust the new key*.
 */
export default function RepoPreviewDialog({ preview, busy, onOpenChange, onConfirm, onTrust }: RepoPreviewDialogProps): ReactNode {
	// Constants
	const open = preview !== null;

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content size="default" open={open} dismissible animation="lift" backdrop="blur" showCloseButton onOpenChange={onOpenChange}>
				{preview && <RepoPreviewBody preview={preview} busy={busy} onClose={(): void => onOpenChange(false)} onConfirm={onConfirm} onTrust={onTrust} />}
			</Content>
		</Dialog>
	);
}
