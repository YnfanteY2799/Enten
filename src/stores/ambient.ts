import { create } from "zustand";

export type AmbientLevel = "hero" | "calm";

export type AmbientState = {
	/** Series id whose art tints the wash, or `null` for palette-only mesh. */
	focus: string | null;
	level: AmbientLevel;
	setFocus: (focus: string | null, level?: AmbientLevel) => void;
	setLevel: (level: AmbientLevel) => void;
};

/**
 * Shell ambient backdrop: which series (if any) and how strong the wash is.
 * Pages call `useAmbientFocus`; hover can retarget temporarily later.
 */
export const useAmbientStore = create<AmbientState>((set) => ({
	focus: null,
	level: "calm",
	setFocus: (focus, level): void => set(level === undefined ? { focus } : { focus, level }),
	setLevel: (level): void => set({ level }),
}));
