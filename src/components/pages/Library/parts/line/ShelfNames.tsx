import ShelfMenu, { type ShelfMenuProps } from "./ShelfMenu.tsx";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import { useState, type ReactNode } from "react";
import NameForm from "./NameForm.tsx";
import { LINK } from "./classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

type ShelfNamesProps = {
	/** *Keep as a shelf*, with the name it starts with. `null`: there is nothing to keep, or no room. */
	keep: { first: string; onKeep: (name: string) => void } | null;
	/** The category, or the user's own shelf, that is open. */
	own: (Omit<ShelfMenuProps, "onRename"> & { id: string; onRename: (name: string) => Promise<string | null> | null }) | null;
};

/**
 * The part of the line over the shelf that is about names: *Keep as a shelf*, and what can be done with the category or the own shelf that is open.
 * One name is written at a time, in place of both.
 *
 * @example
 * ```tsx
 * <ShelfNames keep={keep} own={null} />
 * ```
 */
export default function ShelfNames({ keep, own }: ShelfNamesProps): ReactNode {
	// State
	/** What the name is for: a category can be renamed, and also be kept as a shelf with its filter. */
	const [naming, setNaming] = useState<"keep" | "rename" | null>(null);

	// Hooks
	const t = useT();
	const [, patchParams] = useUrlParams();

	return (
		<>
			{keep && !naming && (
				<button type="button" data-keep-shelf onClick={(): void => setNaming("keep")} className={LINK}>
					{t("library.own.keep")}
				</button>
			)}
			{own && !naming && (
				<ShelfMenu
					kind={own.kind}
					name={own.name}
					place={own.place}
					count={own.count}
					onMove={own.onMove}
					takesNew={own.takesNew}
					hidden={own.hidden}
					onCleanup={own.kind === "category" ? (): void => patchParams({ clean: own.id }) : undefined}
					onRemove={own.onRemove}
					onRename={(): void => setNaming("rename")}
				/>
			)}
			{naming === "rename" && own && (
				<NameForm
					key={own.id}
					first={own.name}
					onSave={own.onRename}
					action={t("library.own.rename.save")}
					onClose={(): void => setNaming(null)}
					label={t(own.kind === "category" ? "library.cat.name" : "library.own.name")}
				/>
			)}
			{naming === "keep" && keep && (
				<NameForm
					first={keep.first}
					label={t("library.own.name")}
					action={t("library.own.keep.save")}
					onClose={(): void => setNaming(null)}
					onSave={(name): null => {
						keep.onKeep(name);
						return null;
					}}
				/>
			)}
		</>
	);
}
