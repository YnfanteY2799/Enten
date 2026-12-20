import { useRef, useState, type ChangeEvent, type ReactNode } from "react";
import EntenIcon from "@/components/ui/animated/Icons/Brand/EntenIcon.tsx";
import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { TrayArrowDownIcon } from "@phosphor-icons/react";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { syncSettingsPatch } from "@/utils/uiPrefs.ts";
import FormError from "@/components/ui/FormError.tsx";
import { backupImport } from "@/api/Backup/index.ts";

import type { AppLocale } from "@/utils/i18n/types.ts";

type WelcomeStepProps = {
	/** After a successful restore — lands on Home with setup done. */
	onRestored: () => void;
	/** Jump to Sources with Mihon import picked (F16). */
	onImportList: () => void;
};

/** Labels stay fixed so the pill never reflows when `t()` swaps the rest of the step. */
const LANG_OPTIONS: Array<{ value: AppLocale; label: string }> = [
	{ value: "en", label: "English" },
	{ value: "es", label: "Español" },
];

/**
 * Setup step 0 — matches RC welcome: ようこそ title, ensō callout, EN/ES row, restore row.
 *
 * Trap: language pins `en` | `es` (not `system`) so the welcome control matches F16.
 * Restore uses a file input; "Import my list" jumps to Sources (Mihon).
 *
 * @example
 * ```tsx
 * <WelcomeStep onRestored={finish} onImportList={jumpToSources} />
 * ```
 */
export default function WelcomeStep({ onRestored, onImportList }: WelcomeStepProps): ReactNode {
	// Refs
	const restoreInputRef = useRef<HTMLInputElement | null>(null);

	// State
	const [busy, setBusy] = useState<"restore" | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [note, setNote] = useState<string | null>(null);

	// Hooks
	const { locale, setLocale, t } = useIntl();

	// Constants
	const lang = locale === "es" ? "es" : "en";

	// Functions
	function pickLanguage(next: AppLocale): void {
		setLocale(next);
		syncSettingsPatch({ locale: next });
	}

	async function runRestore(path: string): Promise<void> {
		setBusy("restore");
		setError(null);
		setNote(null);
		try {
			if (isTauriRuntime()) {
				await backupImport(path, true);
			}
			onRestored();
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : t("setup.welcome.restoreError"));
		} finally {
			setBusy(null);
		}
	}

	function onRestoreFile(event: ChangeEvent<HTMLInputElement>): void {
		const file = event.target.files?.[0];
		event.target.value = "";
		if (!file) return;
		setNote(null);
		const path = "path" in file && typeof (file as File & { path?: string }).path === "string" ? (file as File & { path: string }).path : "";
		if (path) {
			void runRestore(path);
			return;
		}
		if (!isTauriRuntime()) {
			onRestored();
			return;
		}
		setError(t("setup.welcome.restoreNeedPath"));
	}

	return (
		<div className="flex flex-col gap-6">
			<div>
				<h2 className="font-heading text-[28px] leading-[1.15] font-bold tracking-[-0.02em] text-balance">
					<span className="text-foreground">{t("setup.welcome.mark")}</span>
					<span className="text-foreground">. </span>
					<span className="text-foreground">{t("setup.welcome.title")}</span>
				</h2>
				<p className="mt-3 max-w-[42ch] text-[14px] leading-relaxed text-pretty text-muted-foreground">{t("setup.welcome.body")}</p>
			</div>

			<div className="flex items-center gap-3.5 rounded-2xl border border-border/60 bg-foreground/2.5 p-3.5">
				<div className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-background/80 ring-1 ring-border/50">
					<EntenIcon size="lg" entranceAnimation="scenic" animateInView transparentBg className="text-primary" aria-hidden />
				</div>
				<p className="min-w-0 text-[13px] leading-snug text-pretty text-muted-foreground">{t("setup.welcome.callout")}</p>
			</div>

			<div className="flex items-center justify-between gap-3">
				<p id="setup-welcome-lang" className="shrink-0 text-[13px] text-muted-foreground">
					{t("setup.welcome.lang")}
				</p>
				{/* Equal cells — thumb slides; no width morph when English ↔ Español. */}
				<Segmented
					size="sm"
					value={lang}
					options={LANG_OPTIONS}
					onValueChange={pickLanguage}
					aria-labelledby="setup-welcome-lang"
					className="shrink-0 **:data-segmented-value:min-w-[4.85rem]"
				/>
			</div>

			<div className="flex flex-col gap-2">
				<input
					type="file"
					tabIndex={-1}
					className="sr-only"
					ref={restoreInputRef}
					onChange={onRestoreFile}
					accept=".enten-backup,.tachibk,.zip"
					aria-label={t("setup.welcome.restoreAction")}
				/>
				<button
					type="button"
					disabled={busy !== null}
					onClick={(): void => restoreInputRef.current?.click()}
					className="flex w-full items-center gap-3.5 rounded-2xl border border-primary/25 bg-primary/8 px-3.5 py-3 text-left transition-colors hover:border-primary/40 hover:bg-primary/12 disabled:opacity-50"
				>
					<span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
						<TrayArrowDownIcon size={20} weight="duotone" aria-hidden />
					</span>
					<span className="min-w-0">
						<span className="block text-[13px] font-medium text-foreground">{t("setup.welcome.restoreLead")}</span>
						<span className="mt-0.5 block text-[12.5px] text-primary">
							{busy === "restore" ? t("setup.welcome.restoreBusy") : t("setup.welcome.restoreAction")}
						</span>
					</span>
				</button>
				<button
					type="button"
					disabled={busy !== null}
					onClick={onImportList}
					className="px-1 text-left text-[12.5px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline disabled:opacity-50"
				>
					{t("setup.welcome.importList")}
				</button>
				{error ? (
					<FormError className="px-1 text-[12px]">{error}</FormError>
				) : note ? (
					<p role="status" className="px-1 text-[12px] text-muted-foreground">
						{note}
					</p>
				) : null}
			</div>
		</div>
	);
}
