import { NAMES, type LibraryNames } from "@/stores/settingsStore.ts";
import { AnimatePresence, m } from "motion/react";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useRef, type ReactNode } from "react";
import { cn } from "@/utils/functions/helpers.ts";
import NameEditor from "./NameEditor.tsx";
import NamePath from "@/components/ui/cards/folder/NamePath.tsx";

import type { NameKind } from "../../utils/namePieces.ts";

const GROW = { initial: { opacity: 0, height: 0 }, animate: { opacity: 1, height: "auto" }, exit: { opacity: 0, height: 0 } } as const;

type NameRowProps = {
	kind: NameKind;
	names: LibraryNames;
	/** A file of the library with the name that is in use. */
	now: string | undefined;
	open: boolean;
	ready: boolean;
	onOpen: (open: boolean) => void;
	onSave: (template: string) => void;
};

/**
 * How one kind of file is called: an example, and *Change* for the editor below it.
 *
 * @example
 * ```tsx
 * <NameRow kind="episode" names={names} now={path} open={open} ready onOpen={setOpen} onSave={save} />
 * ```
 */
export default function NameRow({ kind, names, now, open, ready, onOpen, onSave }: NameRowProps): ReactNode {
	// Refs
	const changeRef = useRef<HTMLButtonElement>(null);

	// Hooks
	const t = useT();

	// Constants
	const title = t(`settings.names.${kind}`);
	const own = names[kind] !== NAMES[kind];

	// Functions
	/** The editor had the focus, and it is gone. */
	function close(): void {
		onOpen(false);
		window.setTimeout(() => changeRef.current?.focus(), 0);
	}

	return (
		<div data-name={kind} className="border-b border-border/50 py-3.5 last:border-b-0">
			<div className="flex items-center justify-between gap-6">
				<div className="min-w-0">
					<h4 className="text-[13.5px] font-medium">
						{title}
						{own && <span className="ml-2 text-[12px] font-normal text-muted-foreground">{t("settings.names.yours")}</span>}
					</h4>
					{/* The editor shows them all. */}
					{now !== undefined && !open && <NamePath path={now} className="mt-1 block" />}
				</div>
				<button
					type="button"
					ref={changeRef}
					disabled={!ready}
					aria-expanded={open}
					data-change-name={kind}
					aria-label={t("settings.names.changeLabel", { kind: title })}
					onClick={(): void => (open ? close() : onOpen(true))}
					className={cn(
						FOCUS_RING,
						"h-8 shrink-0 rounded-full border border-border px-4 text-[13px] font-medium transition-colors hover:bg-foreground/5 disabled:opacity-45",
					)}
				>
					{t("settings.names.change")}
				</button>
			</div>
			<AnimatePresence initial={false}>
				{open && (
					<m.div
						{...GROW}
						role="group"
						aria-label={title}
						className="overflow-clip [overflow-clip-margin:4px]"
						transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}
						onKeyDown={(event): void => {
							if (event.key === "Escape" && !event.nativeEvent.isComposing) close();
						}}
					>
						<NameEditor
							kind={kind}
							names={names}
							onCancel={close}
							onSave={(template): void => {
								onSave(template);
								close();
							}}
						/>
					</m.div>
				)}
			</AnimatePresence>
		</div>
	);
}
