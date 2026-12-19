import { GlobeHemisphereEastIcon, LinkSimpleIcon } from "@phosphor-icons/react";
import Button from "@/components/ui/animated/form/button/index.tsx";
import LegalNote from "./LegalNote.tsx";

import type { Mode } from "@/components/ui/sidebar/utils/utils.ts";
import type { ReactNode } from "react";

const BEADS = [60, 120, 180] as const;

/**
 * Installed tab with nothing installed. Says why it is empty, then offers the three ways in.
 *
 * @example
 * ```tsx
 * <EmptyState mode="anime" onAddRepository={() => setTab("repos")} onPasteFeed={openAdd} />
 * ```
 */
export default function EmptyState({ mode, onAddRepository, onPasteFeed }: { mode: Mode; onAddRepository: () => void; onPasteFeed: () => void }): ReactNode {
	return (
		<div className="relative overflow-hidden rounded-[28px] border border-dashed border-border px-10 py-14 text-center max-md:px-5">
			<svg viewBox="0 0 240 70" className="mx-auto mb-6 h-17.5 w-60" aria-hidden>
				<path d="M10 35 H230" className="stroke-border" strokeWidth={2} strokeDasharray="4 6" fill="none" />
				{BEADS.map((x, index) => (
					<g key={x}>
						<circle cx={x} cy={35} r={20} className="fill-background stroke-foreground/25" strokeWidth={2} strokeDasharray={index === 1 ? undefined : "3 4"} />
						{index === 1 && <circle cx={x} cy={35} r={5} className="fill-primary" />}
					</g>
				))}
			</svg>
			<h2 className="font-heading text-[28px] leading-tight font-bold max-md:text-[23px]">Enten comes empty, on purpose.</h2>
			<p className="mx-auto mt-3 max-w-[52ch] text-[14.5px] leading-relaxed text-muted-foreground">
				There are no built-in {mode} sources. Add a repository to browse sources other people maintain, or paste an RSS or Torznab address you already use.
				Jackett and Prowlarr work.
			</p>
			<div className="mt-7 flex flex-wrap justify-center gap-2.5">
				<Button size="lg" className="h-11 rounded-full px-5" onClick={onAddRepository}>
					<GlobeHemisphereEastIcon className="size-4.5" />
					Add a repository
				</Button>
				<Button variant="outline" size="lg" className="h-11 rounded-full bg-transparent px-5" onClick={onPasteFeed}>
					<LinkSimpleIcon className="size-4.5" />
					Paste a feed
				</Button>
			</div>
			{/* ponytail: Share your list (F88) needs sources_export / sources_import_* IPC. */}
			<p className="mt-4 text-[13px] text-muted-foreground">Import a shared list lands with Share your list (F88).</p>
			<LegalNote className="mx-auto mt-8 max-w-155 text-left" />
		</div>
	);
}
