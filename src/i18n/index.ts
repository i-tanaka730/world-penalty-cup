import { ja } from './ja';
/** Add a language: create `en.ts` with the same keys and register it here. Missing keys fall back to Japanese. */
export type Dict = Record<keyof typeof ja, string>;
const LANGS: Record<string, Partial<Dict>> = { ja };
let lang = 'ja';
export const setLang = (l: string) => { if (LANGS[l]) { lang = l; document.documentElement.lang = l; } };
export const t = (k: keyof Dict, v: Record<string, string | number> = {}) => (LANGS[lang][k] ?? ja[k]).replace(/\{(\w+)\}/g, (_, n: string) => String(v[n] ?? ''));
