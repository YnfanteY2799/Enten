import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { useState, type ReactNode } from "react";
import { PlusIcon } from "@phosphor-icons/react";
import NameForm from "../line/NameForm.tsx";

type NewCategoryProps = {
	onCreate: (name: string) => Promise<string | null>;
	/** There is none yet: the button says what it is for. After that the room is for the tabs. */
	first: boolean;
};

/**
 * *New category*, at the end of the tabs. A press makes room for its name there.
 *
 * @example
 * ```tsx
 * <NewCategory first onCreate={async (name) => problemOrNull} />
 * ```
 */
export default function NewCategory({ onCreate, first }: NewCategoryProps): ReactNode {
	// State
	const [naming, setNaming] = useState<boolean>(false);

	// Hooks
	const t = useT();

	if (naming)
		return (
			<div className="shrink-0 ps-2">
				<NameForm first="" onSave={onCreate} label={t("library.cat.name")} action={t("library.cat.add")} onClose={(): void => setNaming(false)} />
			</div>
		);
	return (
		<button
			type="button"
			data-new-category
			title={first ? t("library.cat.new.hint") : t("library.cat.new")}
			onClick={(): void => setNaming(true)}
			className={cn(
				FOCUS_RING,
				"inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full text-[13.5px] font-medium text-muted-foreground transition-colors hover:bg-foreground/6 hover:text-foreground",
				first ? "px-3" : "w-8 justify-center",
			)}
		>
			<PlusIcon aria-hidden weight="bold" className="size-3.5" />
			<span className={first ? undefined : "sr-only"}>{t("library.cat.new")}</span>
		</button>
	);
}
