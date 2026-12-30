import { Close, Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import { ArrowRightIcon, CheckCircleIcon, CopyIcon, FileDashedIcon, FileXIcon, StackIcon, type Icon } from "@phosphor-icons/react";
import useCare, { CARE_PAGE, type CareKind } from "../../utils/useCare.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { LibraryItem } from "@/api/Library/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type CareDialogProps = {
	mode: Mode;
	open: boolean;
	items: ReadonlyArray<LibraryItem>;
	onOpenChange: (open: boolean) => void;
	/** Opens one of them by its key in the address. */
	onOpen: (page: string) => void;
};

const ICONS: Record<CareKind, Icon> = { lost: FileDashedIcon, damaged: FileXIcon, unsorted: StackIcon, duplicates: CopyIcon };

function Cares({ mode, items, onOpen }: Pick<CareDialogProps, "mode" | "items" | "onOpen">): ReactNode {
	// Hooks
	const t = useT();
	const cares = useCare(mode, items);

	if (cares.length === 0) {
		return (
			<div role="status" className="flex items-center gap-3.5 py-6">
				<CheckCircleIcon aria-hidden weight="duotone" className="size-10 shrink-0 text-emerald-700 dark:text-emerald-400" />
				<p className="text-[14px] text-pretty">{t("library.care.none")}</p>
			</div>
		);
	}

	return (
		<ul className="m-0 -mx-3 flex min-h-0 list-none flex-col gap-1 overflow-y-auto p-0 py-4">
			{cares.map(({ key, text, names }) => {
				const CareIcon = ICONS[key];
				const [name = "", ...more] = names;
				const bad = key === "lost" || key === "damaged";
				return (
					<li key={key}>
						<button
							type="button"
							data-care-kind={key}
							onClick={(): void => onOpen(CARE_PAGE[key])}
							className={cn(
								FOCUS_RING,
								"group/care flex w-full min-w-0 items-center gap-4 rounded-[16px] px-3 py-3 text-left transition-colors hover:bg-foreground/5",
							)}
						>
							<span
								aria-hidden
								className={cn(
									"grid size-11 shrink-0 place-items-center rounded-[14px]",
									bad ? "bg-amber-500/14 text-amber-700 dark:text-amber-400" : "bg-primary/12 text-primary",
								)}
							>
								<CareIcon weight="duotone" className="size-5.5" />
							</span>
							<span className="min-w-0 flex-1">
								<span className="block text-[15px] leading-snug font-semibold text-pretty tabular-nums">{text}</span>
								<span title={names.join("\n")} className="mt-0.5 block truncate text-[13px] text-muted-foreground">
									{more.length > 0 ? t("home.widget.todo.and", { name, count: more.length }) : name}
								</span>
								<span className="mt-0.5 block text-[13px] text-pretty text-muted-foreground">{t(`library.care.about.${key}`)}</span>
							</span>
							<ArrowRightIcon
								aria-hidden
								weight="bold"
								className="size-4 shrink-0 text-muted-foreground transition-transform duration-300 group-hover/care:translate-x-0.5"
							/>
						</button>
					</li>
				);
			})}
		</ul>
	);
}

/**
 * *Needs a look* (`?check=1`): what is lost, damaged, without a series, or here twice, each with the way to settle it.
 *
 * @example
 * ```tsx
 * <CareDialog mode="anime" items={items} open={open} onOpenChange={setOpen} onOpen={openPage} />
 * ```
 */
export default function CareDialog({ mode, items, open, onOpenChange, onOpen }: CareDialogProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content open={open} onOpenChange={onOpenChange} position="center" size="lg" dismissible backdrop="blur" className="max-h-[min(720px,88dvh)]">
				<Header className="shrink-0 gap-0">
					<Title className="font-heading text-[24px] leading-tight font-bold tracking-tight">{t("library.care.title")}</Title>
					<Description className="mt-2 text-[14px] leading-relaxed text-pretty text-muted-foreground">{t("library.care.body")}</Description>
				</Header>
				{open && <Cares mode={mode} items={items} onOpen={onOpen} />}
				<Footer className="shrink-0 justify-end">
					<Close
						render={
							<Button type="button" variant="ghost" className="h-9 rounded-full px-4 text-[13px]">
								{t("dialog.close")}
							</Button>
						}
					/>
				</Footer>
			</Content>
		</Dialog>
	);
}
