import { PIECES, pieceText, strangePiece, type NameKind, type NamePiece } from "../../utils/namePieces.ts";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { NAMES, type LibraryNames } from "@/stores/settingsStore.ts";
import { FIELD_CLASS, FOCUS_RING } from "@/utils/consts/classes.ts";
import useNamePreview from "../../utils/useNamePreview.ts";
import { WarningIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import NamePath from "@/components/ui/cards/folder/NamePath.tsx";
import type { NamePreview } from "@/api/Library/index.ts";
import type { IntlState } from "@/utils/i18n/types.ts";

const PILL = cn(FOCUS_RING, "h-8 rounded-full px-4 text-[13px] font-medium transition-colors aria-disabled:pointer-events-none aria-disabled:opacity-45");

type NameEditorProps = {
	kind: NameKind;
	names: LibraryNames;
	onSave: (template: string) => void;
	onCancel: () => void;
};

/** What is wrong with the template, in words. */
function whyText(wrong: NamePreview["error"], kind: NameKind, draft: string, t: IntlState["t"]): string | null {
	if (!wrong) return null;
	const strange = wrong === "unknown_piece" ? strangePiece(kind, draft) : null;
	return wrong === "unknown_piece" && strange === null ? t("settings.names.open") : t(`settings.names.${wrong}`, { kind, piece: strange ?? "" });
}

/** The line under the field. It is there before it has words, so a screen reader hears them. */
function NameProblem({ id, text }: { id: string; text: string | null }): ReactNode {
	return (
		<div id={id} role="status" className={cn("text-[12.5px] leading-snug", text && "mt-3")}>
			{text && (
				<p className="flex items-start gap-2">
					<WarningIcon aria-hidden weight="fill" className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-400" />
					{text}
				</p>
			)}
		</div>
	);
}

/**
 * One template: the text, a button for each piece, and what files of this library would be called.
 *
 * Trap: `useNamePreview` answers a moment later, so *Save* waits until the answer is about what is written now.
 *
 * @example
 * ```tsx
 * <NameEditor kind="episode" names={names} onSave={save} onCancel={close} />
 * ```
 */
export default function NameEditor({ kind, names, onSave, onCancel }: NameEditorProps): ReactNode {
	// Refs
	const fieldRef = useRef<HTMLInputElement>(null);
	/** Where the next piece goes, also when a button has the focus. */
	const caretRef = useRef<[number, number]>([names[kind].length, names[kind].length]);

	// State
	const [draft, setDraft] = useState<string>(names[kind]);

	// Hooks
	const t = useT();
	const whyId = useId();
	const { data, error, isPlaceholderData, isFetching } = useNamePreview({ ...names, [kind]: draft });

	// Constants
	const shown = data?.find((one) => one.kind === kind);
	const wrong = shown?.error ?? null;
	const problem = whyText(wrong, kind, draft, t) || (error ? t("settings.names.failed") : null);
	const changed = draft !== names[kind];
	const blocked = !changed || wrong !== null || shown === undefined;

	// Functions
	function put(piece: NamePiece): void {
		const [from, to] = caretRef.current;
		const text = pieceText(piece);
		const at = from + text.length;
		setDraft(draft.slice(0, from) + text + draft.slice(to));
		caretRef.current = [at, at];
		window.requestAnimationFrame(() => fieldRef.current?.setSelectionRange(at, at));
	}

	function reset(): void {
		const text = NAMES[kind];
		setDraft(text);
		caretRef.current = [text.length, text.length];
		// The button goes away with it.
		fieldRef.current?.focus();
	}

	function save(): void {
		if (!blocked) onSave(draft);
	}

	// Effects
	useEffect(() => fieldRef.current?.focus(), []);

	return (
		<div className="pt-3 pb-0.5">
			<input
				type="text"
				ref={fieldRef}
				value={draft}
				maxLength={200}
				data-name-field
				spellCheck={false}
				autoComplete="off"
				aria-describedby={whyId}
				aria-invalid={wrong !== null}
				aria-label={t("settings.names.field", { kind: t(`settings.names.${kind}`) })}
				className={cn(FIELD_CLASS, "h-10 w-full rounded-xl px-3.5 font-mono", wrong && "border-amber-600/70 dark:border-amber-400/60")}
				onChange={(event): void => setDraft(event.target.value)}
				onSelect={(event): void => {
					const { selectionStart, selectionEnd, value } = event.currentTarget;
					caretRef.current = [selectionStart ?? value.length, selectionEnd ?? value.length];
				}}
				onKeyDown={(event): void => {
					if (event.key === "Enter" && !event.nativeEvent.isComposing) save();
				}}
			/>
			<fieldset aria-label={t("settings.names.pieces")} className="mt-2.5 flex flex-wrap gap-1.5">
				{PIECES[kind].map((piece) => (
					<button
						key={piece}
						type="button"
						data-piece={piece}
						title={pieceText(piece)}
						onClick={(): void => put(piece)}
						// The caret stays in the field.
						onMouseDown={(event): void => event.preventDefault()}
						className={cn(
							FOCUS_RING,
							"h-7 rounded-lg border border-border/70 px-2.5 text-[12.5px] transition-colors hover:bg-foreground/5 active:bg-foreground/10",
						)}
					>
						{t(`settings.names.piece.${piece}`)}
					</button>
				))}
			</fieldset>
			<p className="mt-2.5 max-w-[66ch] text-[12px] leading-snug text-pretty text-muted-foreground">
				{t("settings.names.help", { digits: kind === "chapter" ? "{ch:03}" : "{ep:03}", film: String(kind === "film") })}
			</p>
			<NameProblem id={whyId} text={problem} />
			{shown !== undefined && shown.paths.length > 0 && (
				<div className={cn("mt-3 rounded-xl bg-foreground/3 px-3.5 py-3 transition-opacity", isPlaceholderData && isFetching && "opacity-70")}>
					<h5 className="text-[12px] font-medium text-muted-foreground">{t("settings.names.preview")}</h5>
					<ul data-name-preview className="mt-1 space-y-1">
						{shown.paths.map((path) => (
							<li key={path}>
								<NamePath path={path} />
							</li>
						))}
					</ul>
				</div>
			)}
			<div className="mt-3 flex flex-wrap gap-2">
				<button
					type="button"
					data-save-name
					onClick={save}
					aria-disabled={blocked}
					className={cn(PILL, "bg-foreground text-background hover:bg-foreground/85")}
				>
					{t("settings.names.save")}
				</button>
				<button type="button" onClick={onCancel} className={cn(PILL, "border border-border hover:bg-foreground/5")}>
					{t("settings.names.cancel")}
				</button>
				{draft !== NAMES[kind] && (
					<button type="button" data-reset-name onClick={reset} className={cn(PILL, "text-muted-foreground hover:bg-foreground/5 hover:text-foreground")}>
						{t("settings.names.reset")}
					</button>
				)}
			</div>
		</div>
	);
}
