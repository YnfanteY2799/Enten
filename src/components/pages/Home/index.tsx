import { homeListBlocksOptions, homeResetLayout, homeSaveLayout, type HomeBlock, type HomeBlockType } from "@/api/Home/index.ts";
import { useLayout } from "@/components/providers/MainAppProvider/utils/useLayout.ts";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import useAmbientFocus from "@/components/ui/Ambient/useAmbientFocus.ts";
import { demoBlocks, newBlock } from "./utils/index.ts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { sourcesListOptions } from "@/api/Sources/index.ts";
import HomeSourcePrompt from "./parts/HomeSourcePrompt.tsx";
import HomeBlockSection from "./parts/HomeBlockSection.tsx";
import HomeConfigSheet from "./parts/HomeConfigSheet.tsx";
import PageShell from "@/components/ui/Shell/Page.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import HomeAddSheet from "./parts/HomeAddSheet.tsx";
import HomeHeader from "./parts/HomeHeader.tsx";
import { useSearchParams } from "react-router";

/**
 * Configurable Home board: per-mode blocks, customize, source_latest prompt.
 *
 * Trap: layouts never mix anime/manga — `home_list_blocks` is keyed by mode.
 *
 * @example
 * ```tsx
 * <Route path="/" element={<HomePage />} />
 * ```
 */
export default function HomePage(): ReactNode {
	// Hooks
	const { mode } = useLayout();

	// State
	const [configBlock, setConfigBlock] = useState<HomeBlock | null>(null);
	const [promptDismissed, setPromptDismissed] = useState<boolean>(false);
	const [blocks, setBlocks] = useState<Array<HomeBlock> | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [addOpen, setAddOpen] = useState<boolean>(false);
	const [prevMode, setPrevMode] = useState(mode);

	// Hooks
	const t = useT();
	const queryClient = useQueryClient();
	const [searchParams, setSearchParams] = useSearchParams();
	useAmbientFocus(null, "hero");

	const editing = searchParams.get("edit") === "1";
	const listQuery = useQuery({ ...homeListBlocksOptions(mode), enabled: isTauriRuntime(), placeholderData: isTauriRuntime() ? undefined : demoBlocks(mode) });
	const { data: sources = [] } = useQuery({ ...sourcesListOptions(mode), enabled: isTauriRuntime() });

	// Memoized Constants
	const firstSource = sources[0] ?? null;
	const board = useMemo((): Array<HomeBlock> => blocks ?? listQuery.data ?? (isTauriRuntime() ? [] : demoBlocks(mode)), [blocks, listQuery.data, mode]);

	const hasHero = board.some((block) => block.type === "hero");
	const hasSourceLatest = board.some((block) => block.type === "source_latest");
	const showSourcePrompt = !editing && !promptDismissed && !hasSourceLatest && firstSource !== null && isTauriRuntime();

	const visibleBoard = useMemo(() => (editing ? board : board.filter((block) => !block.config.hidden)), [board, editing]);

	// Effects
	useEffect(() => {
		if (listQuery.data) setBlocks(listQuery.data);
	}, [listQuery.data]);

	if (prevMode !== mode) {
		setPrevMode(mode);
		setBlocks(null);
		setPromptDismissed(false);
		setError(null);
	}

	// Functions
	async function persist(next: Array<HomeBlock>): Promise<void> {
		setBlocks(next);
		if (!isTauriRuntime()) return;
		try {
			const saved = await homeSaveLayout(mode, next);
			setBlocks(saved);
			void queryClient.invalidateQueries({ queryKey: ["home-blocks", mode] });
			void queryClient.invalidateQueries({ queryKey: ["home-block-data", mode] });
		} catch (cause) {
			setError(ipcMessage(cause, t("home.error.save")));
		}
	}

	function setEditing(next: boolean): void {
		setSearchParams(
			(prev) => {
				const params = new URLSearchParams(prev);
				if (next) params.set("edit", "1");
				else params.delete("edit");
				return params;
			},
			{ replace: true },
		);
	}

	function moveBlock(id: string, direction: -1 | 1): void {
		const index = board.findIndex((block) => block.id === id);
		if (index < 0) return;
		const target = index + direction;
		if (target < 0 || target >= board.length) return;
		const next = [...board];
		const [row] = next.splice(index, 1);
		if (!row) return;
		next.splice(target, 0, row);
		void persist(next.map((block, position) => ({ ...block, position })));
	}

	function removeBlock(id: string): void {
		void persist(board.filter((block) => block.id !== id).map((block, position) => ({ ...block, position })));
	}

	function addBlock(type: HomeBlockType): void {
		if (type === "hero" && hasHero) return;
		const next = [...board, newBlock(mode, type, board.length)];
		void persist(next);
	}

	function saveConfig(block: HomeBlock): void {
		void persist(board.map((row) => (row.id === block.id ? block : row)));
	}

	async function resetBoard(): Promise<void> {
		if (!isTauriRuntime()) {
			setBlocks(demoBlocks(mode));
			return;
		}
		try {
			const next = await homeResetLayout(mode);
			setBlocks(next);
			void queryClient.invalidateQueries({ queryKey: ["home-blocks", mode] });
			void queryClient.invalidateQueries({ queryKey: ["home-block-data", mode] });
		} catch (cause) {
			setError(ipcMessage(cause, t("home.error.reset")));
		}
	}

	function acceptSourcePrompt(): void {
		if (!firstSource) return;
		const next = [...board, newBlock(mode, "source_latest", board.length, firstSource.id)];
		void persist(next);
		setPromptDismissed(true);
	}

	return (
		<PageShell>
			<PageShell.Item>
				<HomeHeader
					mode={mode}
					editing={editing}
					onToggleEdit={(): void => setEditing(!editing)}
					onReset={(): void => {
						void resetBoard();
					}}
				/>
			</PageShell.Item>
			{showSourcePrompt && (
				<PageShell.Item>
					<HomeSourcePrompt sourceName={firstSource.name} onAccept={acceptSourcePrompt} onDismiss={(): void => setPromptDismissed(true)} />
				</PageShell.Item>
			)}
			{error && (
				<PageShell.Item>
					<p role="alert" className="text-[13px] text-destructive">
						{error}
					</p>
				</PageShell.Item>
			)}
			{listQuery.isLoading && isTauriRuntime() && (
				<PageShell.Item>
					<p className="text-[14px] text-muted-foreground">{t("home.loading")}</p>
				</PageShell.Item>
			)}
			{visibleBoard.map((block, index) => (
				<PageShell.Item key={block.id}>
					<HomeBlockSection
						block={block}
						mode={mode}
						editing={editing}
						isFirst={index === 0}
						isLast={index === visibleBoard.length - 1}
						onMove={(direction): void => moveBlock(block.id, direction)}
						onRemove={(): void => removeBlock(block.id)}
						onConfigure={(): void => setConfigBlock(block)}
					/>
				</PageShell.Item>
			))}
			{editing && (
				<PageShell.Item>
					<button
						type="button"
						className="w-full rounded-[28px] border border-dashed border-border px-6 py-8 text-center text-[14.5px] font-medium text-muted-foreground hover:border-primary/40 hover:text-foreground"
						onClick={(): void => setAddOpen(true)}
					>
						{t("home.add.cta")}
					</button>
				</PageShell.Item>
			)}
			<HomeAddSheet open={addOpen} hasHero={hasHero} onOpenChange={setAddOpen} onAdd={addBlock} />
			{configBlock && (
				<HomeConfigSheet
					key={configBlock.id}
					block={configBlock}
					onOpenChange={(open): void => {
						if (!open) setConfigBlock(null);
					}}
					onSave={saveConfig}
				/>
			)}
		</PageShell>
	);
}
