import { FileJsIcon, FolderOpenIcon, type Icon } from "@phosphor-icons/react";
import Button from "@/components/ui/animated/form/button/index.tsx";
import Input from "@/components/ui/animated/form/input/index.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { LayoutGroup, m } from "motion/react";

import type { LocalPick, LocalPlugin } from "../utils/useLocalPlugin.ts";
import type { ReactNode } from "react";

type LocalPickTileProps = {
	value: LocalPick;
	selected: boolean;
	disabled: boolean;
	title: string;
	hint: string;
	mark: string;
	Icon: Icon;
	reduceMotion: boolean;
	onSelect: (value: LocalPick) => void;
};

function LocalPickTile({ value, selected, disabled, title, hint, mark, Icon, reduceMotion, onSelect }: LocalPickTileProps): ReactNode {
	return (
		<m.button
			type="button"
			disabled={disabled}
			onClick={(): void => onSelect(value)}
			whileTap={reduceMotion || disabled ? undefined : { scale: 0.98 }}
			transition={{ type: "spring", duration: 0.3, bounce: 0 }}
			className={cn(
				"relative flex min-h-27 flex-col items-start gap-3 overflow-hidden rounded-[20px] border px-4 py-3.5 text-left",
				"transition-colors duration-200 ease-out",
				"focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card focus-visible:outline-none",
				selected
					? "border-primary/45 bg-card shadow-[0_0_0_1px_color-mix(in_oklab,var(--primary)_28%,transparent)]"
					: "border-border/60 bg-foreground/2 hover:border-border hover:bg-foreground/4",
			)}
		>
			<span
				aria-hidden
				className="pointer-events-none absolute -right-1 -bottom-3 font-heading text-[2.75rem] leading-none font-bold text-foreground/5.5 select-none"
			>
				{mark}
			</span>
			<div className="relative flex w-full items-center justify-between gap-2">
				<span
					className={cn(
						"grid size-9 place-items-center rounded-full transition-colors duration-200",
						selected ? "bg-primary text-primary-foreground" : "bg-foreground/[0.07] text-muted-foreground",
					)}
				>
					<Icon className="size-4" weight="bold" aria-hidden />
				</span>
				{selected && (
					<m.span
						layoutId="local-pick-dot"
						className="size-2 rounded-full bg-primary"
						transition={reduceMotion ? { duration: 0.01 } : { type: "spring", duration: 0.35, bounce: 0 }}
					/>
				)}
			</div>
			<div className="relative min-w-0">
				<p className="font-heading text-[16px] leading-tight font-bold tracking-tight text-foreground">{title}</p>
				<p className="mt-1 text-[12.5px] leading-snug text-pretty text-muted-foreground">{hint}</p>
			</div>
		</m.button>
	);
}

/**
 * Local plugin panel of the Add source dialog: manifest or folder, then a path.
 *
 * @example
 * ```tsx
 * <AddLocalSource local={local} busy={busy} reduceMotion={false} />
 * ```
 */
export default function AddLocalSource({ local, busy, reduceMotion }: { local: LocalPlugin; busy: boolean; reduceMotion: boolean }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<>
			<section className="relative overflow-hidden rounded-[22px] border border-border/70 bg-foreground/2 p-3">
				<span
					aria-hidden
					className="pointer-events-none absolute -right-2 -bottom-6 font-heading text-[6rem] leading-none font-bold text-foreground/4 select-none"
				>
					装
				</span>
				<LayoutGroup id="local-pick">
					<div className="relative grid grid-cols-1 gap-2.5 sm:grid-cols-2">
						<LocalPickTile
							value="manifest"
							Icon={FileJsIcon}
							disabled={busy}
							onSelect={local.selectPick}
							reduceMotion={reduceMotion}
							selected={local.pick === "manifest"}
							title={t("sources.add.local.manifest")}
							hint={t("sources.add.local.manifestHint")}
							mark={t("sources.add.local.manifestMark")}
						/>
						<LocalPickTile
							value="folder"
							disabled={busy}
							Icon={FolderOpenIcon}
							onSelect={local.selectPick}
							reduceMotion={reduceMotion}
							selected={local.pick === "folder"}
							title={t("sources.add.local.folder")}
							hint={t("sources.add.local.folderHint")}
							mark={t("sources.add.local.folderMark")}
						/>
					</div>
				</LayoutGroup>
			</section>

			<div className="flex flex-col gap-2.5">
				<div className="flex items-end gap-2.5">
					<Input
						size="lg"
						radius="lg"
						autoComplete="off"
						spellCheck={false}
						value={local.path ?? ""}
						labelPlacement="outside-top"
						label={t("sources.add.local.path")}
						placeholder={t(local.pick === "manifest" ? "sources.add.local.pathPlaceholder.manifest" : "sources.add.local.pathPlaceholder.folder")}
						onValueChange={local.changePath}
						startContent={
							local.pick === "folder" ? (
								<FolderOpenIcon className="size-4 shrink-0 text-muted-foreground" weight="bold" />
							) : (
								<FileJsIcon className="size-4 shrink-0 text-muted-foreground" weight="bold" />
							)
						}
						className="min-w-0 flex-1 font-mono text-[12.5px] **:data-[slot=input]:truncate"
					/>
					<Button
						size="lg"
						type="button"
						disabled={busy}
						variant="secondary"
						onClick={(): void => void local.browse()}
						className="h-11 shrink-0 rounded-full px-4"
					>
						<FolderOpenIcon className="size-4" weight="duotone" aria-hidden />
						{t("sources.add.local.browse")}
					</Button>
				</div>
				{local.path ? (
					<div className="rounded-[16px] border border-border/60 bg-card/60 px-3.5 py-3">
						<p className="flex items-center gap-2 text-[13px] font-medium text-foreground">
							<span className="size-1.5 shrink-0 rounded-full bg-primary" aria-hidden />
							{t("sources.add.local.previewReady")}
						</p>
						<p className="mt-1 text-[12px] leading-snug text-muted-foreground">{t("sources.add.local.signature")}</p>
					</div>
				) : (
					<p className="text-[12.5px] leading-relaxed text-muted-foreground">{t("sources.add.local.idle")}</p>
				)}
			</div>
		</>
	);
}
