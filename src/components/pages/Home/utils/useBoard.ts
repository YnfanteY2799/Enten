import {
	homeBlocksDataKey,
	homeListBlocksOptions,
	homeResetLayout,
	homeSaveLayout,
	type HomeBlock,
	type HomeBlockConfig,
	type HomeBlockType,
} from "@/api/Home/index.ts";
import { newBlock, presetBlocks, type PresetId } from "./catalog.ts";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { showToast } from "@/stores/undoStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { sectionTitle } from "./words.ts";

import type { Mode } from "@/types/common.ts";

export type Board = {
	blocks: ReadonlyArray<HomeBlock>;
	loading: boolean;
	/** The layout could not be read. */
	failed: boolean;
	retry: () => void;
	/** Returns the new section's id. `before` puts it right before another one (`null`: at the end). */
	add: (type: HomeBlockType, config?: Partial<HomeBlockConfig>, before?: string | null) => string;
	remove: (id: string) => void;
	update: (id: string, config: Partial<HomeBlockConfig>) => void;
	reorder: (ids: ReadonlyArray<string>) => void;
	move: (id: string, direction: -1 | 1) => void;
	/** Moves one right before another, or to the end (`null`). */
	place: (id: string, before: string | null) => void;
	/** Puts another layout in this one's place. */
	start: (preset: PresetId) => void;
};

/** One save after the other, whichever screen asks: an older layout must never land on a newer one. */
let saving: Promise<unknown> = Promise.resolve();

function placed(blocks: ReadonlyArray<HomeBlock>): Array<HomeBlock> {
	return blocks.map((block, position) => ({ ...block, position }));
}

/** The layout with `block` right before the one called `before`, or last. */
function putBefore(blocks: ReadonlyArray<HomeBlock>, block: HomeBlock, before: string | null): Array<HomeBlock> {
	const others = blocks.filter((other) => other.id !== block.id);
	const at = others.findIndex((other) => other.id === before);
	return at < 0 ? [...others, block] : [...others.slice(0, at), block, ...others.slice(at)];
}

/**
 * One mode's Home layout and every way to change it. A change shows at once and is saved behind it; removing and starting over can be undone.
 *
 * Trap: the query cache is the only copy. Home and the section builder both read it, so neither may keep blocks in its own state.
 *
 * @example
 * ```ts
 * const board = useBoard(mode);
 * board.add("tonight_30");
 * ```
 */
export default function useBoard(mode: Mode): Board {
	// Hooks
	const t = useT();
	const client = useQueryClient();
	const options = homeListBlocksOptions(mode);
	const { data, isPending, isError, refetch } = useQuery({
		...options,
		enabled: isTauriRuntime(),
		initialData: isTauriRuntime() ? undefined : (): Array<HomeBlock> => placed(presetBlocks("default", mode)),
	});

	// Constants
	const { queryKey } = options;

	// Functions
	/** The newest layout, also from a toast's Undo long after this render. */
	function now(): Array<HomeBlock> {
		return client.getQueryData(queryKey) ?? [];
	}

	function run(work: () => Promise<Array<HomeBlock>>, failure: string): void {
		if (!isTauriRuntime()) return;
		saving = saving
			.then(work)
			.then(() => {
				// Not waited for: a source that takes its time would hold back the next save.
				void client.invalidateQueries({ queryKey: homeBlocksDataKey(mode) });
			})
			.catch((cause: unknown) => {
				showToast({ key: "home-save", tone: "error", text: ipcMessage(cause, t(failure)) });
				void client.invalidateQueries({ queryKey });
			});
	}

	function save(next: ReadonlyArray<HomeBlock>): void {
		const blocks = placed(next);
		// A read still under way would put the old layout back.
		void client.cancelQueries({ queryKey });
		client.setQueryData(queryKey, blocks);
		run(() => homeSaveLayout(mode, blocks), "home.error.save");
	}

	function add(type: HomeBlockType, config?: Partial<HomeBlockConfig>, before?: string | null): string {
		const block = newBlock(mode, type, config);
		if (before !== undefined) {
			save(putBefore(now(), block, before));
			return block.id;
		}
		// Spotlight is the page's cover: it goes on top.
		save(type === "hero" ? [block, ...now()] : [...now(), block]);
		return block.id;
	}

	function remove(id: string): void {
		const before = now();
		const index = before.findIndex((block) => block.id === id);
		const block = before[index];
		if (!block) return;
		save(before.filter((other) => other.id !== id));
		showToast({
			key: `home-remove:${id}`,
			text: t("home.removed", { name: sectionTitle(block, undefined, t) }),
			undo: () => {
				const current = now();
				if (current.some((other) => other.id === id)) return;
				save([...current.slice(0, index), block, ...current.slice(index)]);
			},
		});
	}

	function update(id: string, config: Partial<HomeBlockConfig>): void {
		save(now().map((block) => (block.id === id ? { ...block, config: { ...block.config, ...config } } : block)));
	}

	function reorder(ids: ReadonlyArray<string>): void {
		const place = new Map(ids.map((id, index) => [id, index]));
		save([...now()].sort((a, b) => (place.get(a.id) ?? ids.length) - (place.get(b.id) ?? ids.length)));
	}

	function move(id: string, direction: -1 | 1): void {
		const ids = now().map((block) => block.id);
		const from = ids.indexOf(id);
		const to = from + direction;
		if (from < 0 || to < 0 || to >= ids.length) return;
		ids.splice(to, 0, ...ids.splice(from, 1));
		reorder(ids);
	}

	function place(id: string, before: string | null): void {
		const block = now().find((other) => other.id === id);
		if (block) save(putBefore(now(), block, before));
	}

	function start(preset: PresetId): void {
		const before = now();
		if (preset === "default" && isTauriRuntime()) {
			// Rust owns the first-run layout.
			run(async () => {
				const blocks = await homeResetLayout(mode);
				client.setQueryData(queryKey, blocks);
				return blocks;
			}, "home.error.reset");
		} else save(presetBlocks(preset, mode));
		showToast({ key: `home-start:${mode}`, tone: "done", text: t("home.started", { name: t(`home.preset.${preset}`) }), undo: () => save(before) });
	}

	return {
		blocks: data ?? [],
		loading: isPending,
		failed: isError,
		retry: () => void refetch(),
		add,
		remove,
		update,
		reorder,
		move,
		place,
		start,
	};
}
