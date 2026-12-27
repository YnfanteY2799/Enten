import { FIELD_CLASS, FOCUS_RING } from "@/utils/consts/classes.ts";
import { MENU_POPUP } from "@/components/pages/Downloads/parts/RowMenuKit.tsx";
import { useState, type ReactNode, type SyntheticEvent } from "react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { Popover } from "@base-ui/react/popover";
import { TagIcon } from "@phosphor-icons/react";
import { cn } from "@/utils/functions/helpers.ts";
import { BAR_BUTTON, BAR_WORDS } from "./classes.ts";

/** As `library_set_many` takes one. */
const MOST_LETTERS = 40;
/** Tags offered at once. */
const MOST_OFFERED = 10;

type AddTagProps = {
	disabled: boolean;
	/** The ones the library has, the most used first. */
	known: ReadonlyArray<string>;
	onAdd: (tag: string) => void;
};

/**
 * *Add a tag* on the bar of *Select*: one that is in use already in one press, or a new one.
 *
 * @example
 * ```tsx
 * <AddTag disabled={false} known={["cozy"]} onAdd={(tag) => change({ addTags: [tag] })} />
 * ```
 */
export default function AddTag({ disabled, known, onAdd }: AddTagProps): ReactNode {
	// State
	const [open, setOpen] = useState<boolean>(false);
	const [draft, setDraft] = useState<string>("");

	// Hooks
	const t = useT();

	// Constants
	const typed = draft.trim();
	const offered = known.filter((tag) => tag.toLowerCase().includes(typed.toLowerCase())).slice(0, MOST_OFFERED);

	// Functions
	function add(tag: string): void {
		setOpen(false);
		setDraft("");
		onAdd(tag);
	}

	function onSubmit(event: SyntheticEvent<HTMLFormElement>): void {
		event.preventDefault();
		// Typed with other capitals it is still the tag there is.
		if (typed) add(known.find((tag) => tag.toLowerCase() === typed.toLowerCase()) ?? typed);
	}

	return (
		<Popover.Root open={open} onOpenChange={setOpen}>
			<Popover.Trigger disabled={disabled} title={t("library.several.tag.add")} className={BAR_BUTTON}>
				<TagIcon aria-hidden weight="bold" className="size-4" />
				<span className={BAR_WORDS}>{t("library.several.tag.add")}</span>
			</Popover.Trigger>
			<Popover.Portal>
				<Popover.Positioner side="top" sideOffset={10} className="z-50 outline-none">
					<Popover.Popup aria-label={t("library.several.tag.add")} className={cn(MENU_POPUP, "w-72 p-3")}>
						<form onSubmit={onSubmit} className="flex gap-2">
							<input
								type="text"
								value={draft}
								autoComplete="off"
								maxLength={MOST_LETTERS}
								aria-label={t("library.several.tag.name")}
								placeholder={t("library.several.tag.name")}
								onChange={(event): void => setDraft(event.target.value)}
								className={cn(FIELD_CLASS, "min-w-0 flex-1")}
							/>
							<button
								type="submit"
								disabled={typed === ""}
								className={cn(FOCUS_RING, "h-8 rounded-full bg-foreground px-3.5 text-[13px] font-semibold text-background disabled:opacity-40")}
							>
								{t("library.several.tag.save")}
							</button>
						</form>
						{offered.length > 0 && (
							<fieldset aria-label={t("library.editor.tags.known")} className="m-0 mt-2.5 flex min-w-0 flex-wrap gap-1.5 border-0 p-0">
								{offered.map((tag) => (
									<button
										key={tag}
										type="button"
										onClick={(): void => add(tag)}
										className={cn(FOCUS_RING, "h-7 max-w-full truncate rounded-full bg-foreground/8 px-3 text-[12.5px] font-medium hover:bg-foreground/15")}
									>
										{tag}
									</button>
								))}
							</fieldset>
						)}
					</Popover.Popup>
				</Popover.Positioner>
			</Popover.Portal>
		</Popover.Root>
	);
}
