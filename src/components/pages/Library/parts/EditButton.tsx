import { PencilSimpleIcon } from "@phosphor-icons/react";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { ReactNode } from "react";

/**
 * The pencil that opens the editor of a series.
 *
 * @example
 * ```tsx
 * <EditButton title={item.title} onClick={() => edits.open(item.seriesId)} />
 * ```
 */
export default function EditButton({
	title,
	onClick,
	onArt = false,
	className,
}: {
	title: string;
	onClick: () => void;
	onArt?: boolean;
	className?: string;
}): ReactNode {
	// Hooks
	const t = useT();

	return (
		<button
			type="button"
			onClick={onClick}
			title={t("library.editor.action")}
			aria-label={t("library.editor.label", { name: title })}
			className={cn(
				FOCUS_RING,
				"grid size-8 shrink-0 place-items-center rounded-full transition-colors",
				onArt ? "bg-black/65 text-white hover:bg-black/80" : "text-muted-foreground hover:bg-foreground/8 hover:text-foreground",
				className,
			)}
		>
			<PencilSimpleIcon aria-hidden weight="bold" className="size-4" />
		</button>
	);
}
