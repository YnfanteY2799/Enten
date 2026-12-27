import { Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import SourceSettingRows, { type SourceSetting } from "@/components/ui/settings/SourceSettingRows.tsx";
import SheetGroup from "@/components/ui/settings/SheetGroup.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useEffect, type ReactNode } from "react";
import { Link } from "react-router";

type SourcesSettingsSheetProps = {
	open: boolean;
	onOpenChange: (open: boolean) => void;
};

/** The sheet's groups, in order, each with the rows it shows. */
const GROUPS: ReadonlyArray<{ id: string; rows: ReadonlyArray<SourceSetting> }> = [
	{ id: "asks", rows: ["searchMode", "timeout"] },
	{ id: "checks", rows: ["checkEvery"] },
	{ id: "results", rows: ["lang"] },
	{ id: "polite", rows: ["rate"] },
	{ id: "updates", rows: ["autoUpdate"] },
];

/**
 * The gear's right sheet (F89): the six `sources.*` settings, the same rows as Settings → Sources & sync, each change with an undo toast.
 * `#/Sources?settings=1` opens it.
 *
 * @example
 * ```tsx
 * <SourcesSettingsSheet open={open} onOpenChange={setOpen} />
 * ```
 */
export default function SourcesSettingsSheet({ open, onOpenChange }: SourcesSettingsSheetProps): ReactNode {
	// Hooks
	const t = useT();

	// Effects — after the dialog's own focus, which lands on a button far down: start at the first control.
	useEffect(() => {
		if (!open) return;
		const timer = window.setTimeout(() => {
			document.getElementById("src-settings-asks")?.querySelector<HTMLElement>("button, input, [role='switch'], [role='radio']")?.focus();
		}, 50);
		return (): void => window.clearTimeout(timer);
	}, [open]);

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content
				size="lg"
				open={open}
				dismissible
				backdrop="blur"
				showCloseButton
				position="right"
				onOpenChange={onOpenChange}
				className="flex max-h-dvh flex-col"
			>
				<Header>
					<Title className="font-heading text-[24px] leading-tight font-bold tracking-tight">{t("sources.settings.title")}</Title>
					<Description className="mt-2 text-[13.5px] text-muted-foreground">{t("sources.settings.body")}</Description>
				</Header>
				<div className="-mx-2 mt-4 flex min-h-0 flex-1 flex-col gap-8 overflow-y-auto px-2 pt-2 pb-6">
					{GROUPS.map((group) => (
						<SheetGroup
							key={group.id}
							id={`src-settings-${group.id}`}
							title={t(`sources.settings.group.${group.id}`)}
							summary={t(`sources.settings.summary.${group.id}`)}
						>
							<SourceSettingRows undoable show={group.rows} />
						</SheetGroup>
					))}
				</div>
				<Footer>
					<Link to="/Settings?g=sources" className="text-[13px] font-medium text-primary underline-offset-4 hover:underline">
						{t("sources.settings.all")}
					</Link>
				</Footer>
			</Content>
		</Dialog>
	);
}
