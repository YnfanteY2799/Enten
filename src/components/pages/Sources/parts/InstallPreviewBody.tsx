import Checkbox from "@/components/ui/animated/form/checkbox/index.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { useLayout } from "@/utils/hooks/useLayout.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import InstallEntryRow from "./InstallEntryRow.tsx";

import type { InstallPreview } from "@/api/Sources/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type SignerNoteProps = { preview: InstallPreview; trusted: boolean; onTrustedChange: (next: boolean) => void };

/** Who stands behind the file: a key, nobody, or (for a shared list) no code at all. */
function SignerNote({ preview, trusted, onTrustedChange }: SignerNoteProps): ReactNode {
	// Hooks
	const t = useT();

	if (preview.kind === "list") return <p className="text-[13px] text-muted-foreground">{t("sources.file.listNote")}</p>;
	if (preview.signed) {
		return (
			<p className="flex items-center gap-2 text-[13px] text-foreground/85">
				<span aria-hidden className="size-1.5 shrink-0 rounded-full bg-emerald-600 dark:bg-emerald-400" />
				{t("sources.file.signed", { key: preview.signer ?? "" })}
			</p>
		);
	}
	return (
		<div className="rounded-2xl border border-amber-600/45 bg-amber-500/[0.07] px-4 py-3" data-test="install-unsigned">
			<p className="text-[13.5px] font-semibold text-foreground">{t("sources.file.unsigned")}</p>
			<p className="mt-0.5 text-[13px] text-foreground/80">{t("sources.file.unsignedHint")}</p>
			<div className="mt-2.5">
				<Checkbox checked={trusted} label={t("sources.file.trust")} onCheckedChange={(next): void => onTrustedChange(next === true)} />
			</div>
		</div>
	);
}

type InstallPreviewBodyProps = SignerNoteProps & {
	mode: Mode;
	picked: ReadonlySet<string>;
	onToggle: (id: string) => void;
};

/**
 * What is in the file: who signed it, what was left out of it, and each source with its tick. A file that is all for the other mode says so.
 *
 * @example
 * ```tsx
 * <InstallPreviewBody preview={preview} mode="anime" trusted={false} picked={picked} onToggle={toggle} onTrustedChange={setTrusted} />
 * ```
 */
export default function InstallPreviewBody({ preview, trusted, mode, picked, onToggle, onTrustedChange }: InstallPreviewBodyProps): ReactNode {
	// Hooks
	const t = useT();
	const { setMode } = useLayout();

	// Constants
	const { entries, warnings } = preview;
	const otherMode: Mode = mode === "anime" ? "manga" : "anime";
	const allOther = entries.length > 0 && entries.every((entry) => entry.mode === otherMode);

	return (
		<>
			<SignerNote preview={preview} trusted={trusted} onTrustedChange={onTrustedChange} />
			{warnings.includes("dropped_index") && (
				<p className="rounded-2xl border border-border/70 bg-foreground/[0.025] px-4 py-3 text-[13px] text-foreground/85">{t("sources.file.droppedIndex")}</p>
			)}

			{allOther && (
				<div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border/70 bg-foreground/[0.025] px-4 py-3">
					<p className="text-[13px] text-foreground/85">{t("sources.file.otherMode", { mode: otherMode })}</p>
					<Button type="button" size="sm" variant="outline" className="rounded-full" onClick={(): void => setMode(otherMode)}>
						{t("sources.file.switchMode", { mode: otherMode })}
					</Button>
				</div>
			)}
			{entries.length > 0 && (
				<ul className="divide-y divide-border/60 rounded-2xl border border-border/60">
					{entries.map((entry) => (
						<InstallEntryRow key={entry.id} entry={entry} checked={picked.has(entry.id)} onToggle={(): void => onToggle(entry.id)} />
					))}
				</ul>
			)}
		</>
	);
}
