import Button from "@/components/ui/animated/form/button/index.tsx";
import Input from "@/components/ui/animated/form/input/index.tsx";
import { FolderOpenIcon, type Icon } from "@phosphor-icons/react";
import { cn } from "@/utils/functions/helpers.ts";

import type { ReactNode } from "react";

export type FolderCardProps = {
	Icon: Icon;
	mark: string;
	body: string;
	title: string;
	value: string;
	empty: boolean;
	emptyHint: string;
	browseLabel: string;
	placeholder: string;
	onBrowse: () => void;
	ink: "anime" | "manga";
	onChange: (value: string) => void;
	/** What is asked about the folder, below its path. */
	children?: ReactNode;
};

/**
 * Setup / Settings folder picker card with mode ink and a Browse control.
 *
 * @example
 * ```tsx
 * <FolderCard mark="庫" ink="anime" Icon={TelevisionSimpleIcon} title="Anime" … />
 * ```
 */
export default function FolderCard(props: FolderCardProps): ReactNode {
	// Props
	const { mark, title, body, value, placeholder, empty, emptyHint, browseLabel, Icon, ink, onChange, onBrowse, children } = props;

	// Constants
	const inkVar = ink === "anime" ? "var(--anime)" : "var(--manga)";
	const inkFg = ink === "anime" ? "var(--anime-foreground)" : "var(--manga-foreground)";

	return (
		<div
			className={cn(
				"relative flex flex-col gap-3 overflow-hidden rounded-2xl border p-4",
				"border-border/70 bg-foreground/2.5 transition-colors duration-200 ease-out",
				"hover:border-border hover:bg-foreground/4",
				empty ? "border-dashed" : "border-solid",
			)}
		>
			<span
				aria-hidden
				className="pointer-events-none absolute -right-0.5 -bottom-5 font-heading text-[5.25rem] leading-none font-bold text-foreground/6 select-none"
			>
				{mark}
			</span>

			<div className="relative flex items-start gap-3">
				<span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full" style={{ backgroundColor: inkVar, color: inkFg }}>
					<Icon size={18} weight="fill" aria-hidden />
				</span>
				<div className="min-w-0 flex-1 pt-0.5">
					<p className="font-heading text-[17px] leading-none font-bold tracking-[-0.02em]">{title}</p>
					<p className="mt-1.5 max-w-[36ch] text-[12.5px] leading-snug text-pretty text-muted-foreground">{body}</p>
				</div>
				<Button type="button" variant="secondary" size="sm" className="relative shrink-0" onClick={onBrowse}>
					<FolderOpenIcon size={15} weight="duotone" aria-hidden />
					{browseLabel}
				</Button>
			</div>

			<div className="relative">
				<Input
					spellCheck={false}
					autoComplete="off"
					value={value}
					aria-label={title}
					onValueChange={onChange}
					placeholder={placeholder}
					className="font-mono text-[12.5px] **:data-[slot=input]:truncate"
				/>
				{empty && (
					<p role="status" className="mt-2 text-[12px] text-muted-foreground">
						{emptyHint}
					</p>
				)}
			</div>
			{children && <div className="relative">{children}</div>}
		</div>
	);
}
