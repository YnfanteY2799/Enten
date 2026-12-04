import type { ReactNode } from "react";

function ShortcutKbd({ children }: { children: ReactNode }): ReactNode {
	return <kbd className="rounded border border-current/25 bg-current/15 px-1 py-px font-mono text-[10px] text-current/90">{children}</kbd>;
}

export default function TipBody({ icon, label, shortcut }: { icon?: ReactNode; label: ReactNode; shortcut?: string }): ReactNode {
	return (
		<>
			{icon !== null && icon !== undefined ? (
				<span className="shrink-0 [&_svg]:size-3.5" aria-hidden>
					{icon}
				</span>
			) : null}
			{/* min-w-0 only matters when max-w-xs forces wrap; keep the label shrinkable then. */}
			<span className="min-w-0 shrink">{label}</span>
			{shortcut !== undefined && shortcut !== "" ? (
				<span className="shrink-0">
					<ShortcutKbd>{shortcut}</ShortcutKbd>
				</span>
			) : null}
		</>
	);
}
