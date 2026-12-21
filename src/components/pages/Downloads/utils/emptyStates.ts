import type { DownloadsTab } from "./index.ts";

/** Faces for each empty tab. They match the mood: sleepy for the paused ones, proud when nothing is in quarantine. */
export const EMPTY_FACES: Record<DownloadsTab, ReadonlyArray<string>> = {
	all: ["ヽ(°〇°)ﾉ", "(¯▽¯)ノ", "(・・ )?", "┐(¯ヘ¯)┌", "(°ー°〃)", "( ・ω・)ﾉ"],
	downloading: ["(・_・ )", "|ω・)", "(°ロ°)", "( ・_・)ノ", "(´・ω・`)", "(o_o)"],
	queued: ["(¯ー¯)", "φ(．．)", "(－ω－)", "( ˘ω˘ )", "(・ω・)", "ヽ(・∀・)ﾉ"],
	paused: ["(－_－) zzZ", "( ˘ω˘ ) zzZ", "(¯o¯) zzZ", "(´-ω-`)", "_(:3 」∠)_", "(－ω－) zzZ"],
	seeding: ["♪(´ε` )", "(っ´▽`)っ", "(´・ω・)っ", "(⊃｡•́‿•̀｡)⊃", "ヽ(´▽`)/", "(*´▽`*)"],
	completed: ["(´;ω;`)", "(｡•́︿•̀｡)", "(T_T)", "(╥﹏╥)", "(・_・;)", "(;_;)"],
	direct: ["( ・ω・)つ", "ヽ(・∀・)ﾉ", "(つ・・)つ", "(・o・)", "(´・ω・)つ", "┏(・o・)┛"],
	quarantine: ["(｀・ω・´)ゞ", "(¯▽¯)b", "ヽ(・∀・)ﾉ", "(*^▽^*)", "(¯^¯)ゞ", "(^_^)v"],
};
