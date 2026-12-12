import { createContext, useContext } from "react";
import type { ClickStyle } from "../enten-icon-click.ts";

/**
 * The look of the whole icon: `ink` is the sumi-e painting on washi, `ukiyoe` the same mark pulled as a woodblock print
 * (flat colour blocks inside indigo keylines, a bokashi sky, Hokusai's wave, a seal). Read by the parts that draw
 * differently per look; provided once by `EntenIcon`.
 */
export type EntenIconVariant = "ink" | "ukiyoe";

export const VariantContext = createContext<EntenIconVariant>("ink");

export function useVariant(): EntenIconVariant {
	return useContext(VariantContext);
}

/** Which click (`clickAnimation`) draws its effects: the parts that look different per style read it. Provided once by `EntenIcon`. */
export const ClickStyleContext = createContext<ClickStyle>("md");

export function useClickStyle(): ClickStyle {
	return useContext(ClickStyleContext);
}
