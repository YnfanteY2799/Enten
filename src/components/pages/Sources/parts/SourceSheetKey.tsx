import { sourcesSetKey, type Source, type SourceKey } from "@/api/Sources/index.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import Input from "@/components/ui/animated/form/input/index.tsx";
import { ipcMessage } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import FormError from "@/components/ui/FormError.tsx";
import { useState, type ReactNode } from "react";
import { KeyIcon } from "@phosphor-icons/react";

type SourceSheetKeyProps = {
	source: Source;
	field: SourceKey;
	/** The server did not take the key it was last sent. */
	refused: boolean;
	disabled: boolean;
	/** A new key is stored: read the source again and check it. */
	onSaved: () => void;
	/** The key is gone: read the source again. */
	onForgotten: () => void;
};

/**
 * A source's key on its sheet: type one, put another in its place, or forget it. It goes to the OS keychain and is never shown again.
 *
 * @example
 * ```tsx
 * <SourceSheetKey source={source} field={source.keys[0]} refused={false} disabled={false} onSaved={refreshAndCheck} onForgotten={refresh} />
 * ```
 */
export default function SourceSheetKey({ source, field, refused, disabled, onSaved, onForgotten }: SourceSheetKeyProps): ReactNode {
	// State
	const [value, setValue] = useState<string>("");
	const [changing, setChanging] = useState<boolean>(false);
	const [saving, setSaving] = useState<boolean>(false);
	const [error, setError] = useState<string | null>(null);

	// Hooks
	const t = useT();

	// Constants
	// Torznab's own name for it is said in the app's language; a source file's label is its author's.
	const label = field.key === "apikey" ? t("sources.add.apiKey") : field.label;
	const typing = changing || !field.set || refused;
	const missing = field.required && !field.set;
	const locked = disabled || saving;

	// Functions
	async function store(next: string, done: () => void): Promise<void> {
		if (saving) return;
		setSaving(true);
		setError(null);
		try {
			await sourcesSetKey(source.id, field.key, next);
			setValue("");
			setChanging(false);
			done();
		} catch (cause) {
			setError(ipcMessage(cause, t("sources.sheet.key.error")));
		} finally {
			setSaving(false);
		}
	}

	function save(): void {
		const next = value.trim();
		if (next && !locked) void store(next, onSaved);
	}

	function hint(): string {
		if (refused) return t("sources.sheet.key.refused");
		if (missing) return t("sources.sheet.key.missing");
		return t(field.set ? "sources.sheet.key.set" : "sources.sheet.key.optional");
	}

	return (
		<section data-test="sheet-key">
			<div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
				<div className="min-w-0 flex-1 basis-56">
					<div className="text-[14px] font-medium">{label}</div>
					<p className={refused || missing ? "text-[12.5px] text-amber-800 dark:text-amber-400" : "text-[12.5px] text-muted-foreground"}>{hint()}</p>
				</div>
				{field.set && (
					<div className="flex shrink-0 items-center gap-1">
						{!typing && (
							<Button type="button" size="sm" variant="outline" disabled={locked} className="rounded-full" onClick={(): void => setChanging(true)}>
								{t("sources.sheet.key.change")}
							</Button>
						)}
						<Button type="button" size="sm" variant="ghost" disabled={locked} className="rounded-full" onClick={(): void => void store("", onForgotten)}>
							{t("sources.sheet.key.forget")}
						</Button>
					</div>
				)}
			</div>
			{typing && (
				<div className="mt-2.5 flex min-w-0 items-center gap-2">
					<div className="min-w-0 flex-1">
						<Input
							size="sm"
							radius="full"
							type="password"
							value={value}
							autoComplete="off"
							spellCheck={false}
							isDisabled={locked}
							aria-label={label}
							placeholder={t("sources.add.apiKeyPlaceholder")}
							startContent={<KeyIcon className="size-4 shrink-0 text-muted-foreground" weight="bold" />}
							onValueChange={setValue}
							onKeyDown={(event): void => {
								if (event.key === "Enter" && !event.nativeEvent.isComposing) save();
							}}
						/>
					</div>
					<Button
						type="button"
						size="sm"
						variant="secondary"
						disabled={locked || value.trim() === ""}
						className="h-8 shrink-0 rounded-full px-3.5 shadow-none"
						onClick={save}
					>
						{t(saving ? "sources.sheet.key.saving" : "sources.sheet.key.save")}
					</Button>
				</div>
			)}
			<FormError>{error}</FormError>
		</section>
	);
}
