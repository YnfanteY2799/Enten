import { PlusIcon, XIcon } from "@phosphor-icons/react";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { useId, useState, type ReactNode } from "react";

/** As `library_set` takes them. */
const MOST_TAGS = 20;
const MOST_LETTERS = 40;
/** Tags offered at once. */
const MOST_OFFERED = 8;

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

type TagFieldProps = {
	tags: ReadonlyArray<string>;
	/** The ones other series have, the most used first. */
	known: ReadonlyArray<string>;
	onSave: (tags: ReadonlyArray<string>) => void;
};

/**
 * The user's own tags: Enter or a comma adds what is typed, Backspace in an empty field takes the last one away. Tags in use elsewhere are
 * offered, so one idea does not end up with three spellings.
 *
 * @example
 * ```tsx
 * <TagField tags={item.tags} known={["cozy", "rewatch"]} onSave={(tags) => edits.change(item, { tags })} />
 * ```
 */
export default function TagField({ tags, known, onSave }: TagFieldProps): ReactNode {
	// State
	const [draft, setDraft] = useState<string>("");

	// Hooks
	const t = useT();
	const id = useId();

	// Constants
	const full = tags.length >= MOST_TAGS;
	const typed = draft.trim().toLowerCase();
	const offered = known.filter((tag) => !tags.some((one) => same(one, tag)) && tag.toLowerCase().includes(typed)).slice(0, MOST_OFFERED);

	// Functions
	function add(raw: string): void {
		const words = raw
			.split(",")
			.map((word) => word.trim().slice(0, MOST_LETTERS))
			.filter(Boolean);
		setDraft("");
		const next = [...tags];
		for (const word of words) if (next.length < MOST_TAGS && !next.some((one) => same(one, word))) next.push(known.find((one) => same(one, word)) ?? word);
		if (next.length > tags.length) onSave(next);
	}

	return (
		<div>
			<label htmlFor={id} className="mb-1.5 block text-[13.5px] font-semibold">
				{t("library.editor.tags")}
			</label>
			<div className="flex min-h-10 flex-wrap items-center gap-1.5 rounded-[20px] border border-border/70 bg-foreground/3 p-1.5 focus-within:border-primary">
				{tags.map((tag) => (
					<span key={tag} className="inline-flex h-7 max-w-full items-center gap-1 rounded-full bg-foreground/10 ps-3 pe-1 text-[13px] font-medium">
						<span className="truncate">{tag}</span>
						<button
							type="button"
							aria-label={t("library.editor.tags.remove", { name: tag })}
							onClick={(): void => onSave(tags.filter((one) => one !== tag))}
							className={cn(FOCUS_RING, "grid size-5.5 shrink-0 place-items-center rounded-full hover:bg-foreground/15")}
						>
							<XIcon aria-hidden weight="bold" className="size-3" />
						</button>
					</span>
				))}
				<input
					id={id}
					type="text"
					value={draft}
					disabled={full}
					autoComplete="off"
					maxLength={MOST_LETTERS}
					onBlur={(): void => add(draft)}
					placeholder={t(full ? "library.editor.tags.full" : "library.editor.tags.add")}
					onChange={(event): void => {
						if (event.target.value.includes(",")) add(event.target.value);
						else setDraft(event.target.value);
					}}
					onKeyDown={(event): void => {
						if (event.key === "Enter" && !event.nativeEvent.isComposing) {
							event.preventDefault();
							add(draft);
						} else if (event.key === "Backspace" && draft === "" && tags.length > 0) onSave(tags.slice(0, -1));
					}}
					className="h-7 min-w-28 flex-1 bg-transparent px-2 text-[13.5px] outline-none placeholder:text-muted-foreground"
				/>
			</div>
			{offered.length > 0 && !full && (
				<fieldset aria-label={t("library.editor.tags.known")} className="m-0 mt-2 flex min-w-0 flex-wrap gap-1.5 border-0 p-0">
					{offered.map((tag) => (
						<button
							key={tag}
							type="button"
							// Before the field loses the focus, which would add the half word that is in it.
							onPointerDown={(event): void => event.preventDefault()}
							onClick={(): void => add(tag)}
							className={cn(
								FOCUS_RING,
								"inline-flex h-7 max-w-full items-center gap-1 rounded-full border border-dashed border-border px-2.5 text-[12.5px] font-medium hover:border-solid hover:bg-foreground/5",
							)}
						>
							<PlusIcon aria-hidden weight="bold" className="size-3 shrink-0" />
							<span className="truncate">{tag}</span>
						</button>
					))}
				</fieldset>
			)}
		</div>
	);
}
