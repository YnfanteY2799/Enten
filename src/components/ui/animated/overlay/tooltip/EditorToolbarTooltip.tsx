import { TextBIcon, TextItalicIcon, TextStrikethroughIcon, TextUnderlineIcon, type Icon } from "@phosphor-icons/react";
import Tooltip from "@/components/ui/animated/overlay/tooltip/index.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";

import type { ReactNode } from "react";

export type EditorToolbarTooltipItem = { icon: Icon; label: string; shortcut: string };
export type EditorToolbarTooltipProps = { items?: ReadonlyArray<EditorToolbarTooltipItem>; className?: string; delay?: number };

const DEFAULT_ITEMS: ReadonlyArray<EditorToolbarTooltipItem> = [
	{ icon: TextBIcon, label: "Bold", shortcut: "Ctrl+B" },
	{ icon: TextItalicIcon, label: "Italic", shortcut: "Ctrl+I" },
	{ icon: TextUnderlineIcon, label: "Underline", shortcut: "Ctrl+U" },
	{ icon: TextStrikethroughIcon, label: "Strikethrough", shortcut: "Ctrl+Shift+S" },
];

/**
 * Recipe: formatting bar on `Tooltip.Root` — icon row + label/shortcut tips.
 *
 * @example
 * ```tsx
 * <EditorToolbarTooltip delay={280} />
 * ```
 */
export default function EditorToolbarTooltip({ items = DEFAULT_ITEMS, delay = 300, className }: EditorToolbarTooltipProps): ReactNode {
	return (
		<Tooltip.Root delay={delay} className={className}>
			<div className="z-10 flex items-center gap-1 rounded-lg border border-border/60 bg-background p-1">
				{items.map((item) => {
					const ItemIcon = item.icon;
					return (
						<Tooltip.Trigger
							key={item.label}
							label={item.label}
							shortcut={item.shortcut}
							render={
								<Button type="button" variant="ghost" size="icon-sm" aria-label={item.label} className="text-muted-foreground hover:text-foreground">
									<ItemIcon />
								</Button>
							}
						/>
					);
				})}
			</div>
		</Tooltip.Root>
	);
}
