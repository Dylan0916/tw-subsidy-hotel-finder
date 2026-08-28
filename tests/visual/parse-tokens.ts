import { readFileSync } from 'node:fs'

/**
 * 從 tokens.css 解析出 oklch 色值。
 *
 * 對比度測試必須讀真正的 tokens.css，不能在測試檔裡抄一份色值。抄一份的話
 * 測的是副本：有人改了 tokens.css 卻沒改測試檔，測試照樣通過，而「改色時
 * 自動守住無障礙」這個承諾就是空的（spec §6.1）。
 */

export type Oklch = { l: number; c: number; h: number }

/** 例如 `--surface: oklch(27.9% 0.041 260.031); /* slate-800 *\/` */
const TOKEN_PATTERN =
  /--([a-z0-9-]+)\s*:\s*oklch\(\s*([\d.]+)%\s+([\d.]+)\s+([\d.]+)\s*\)/gu

export function parseTokens(cssPath: string): Map<string, Oklch> {
  const css = readFileSync(cssPath, 'utf-8')
  const tokens = new Map<string, Oklch>()

  for (const match of css.matchAll(TOKEN_PATTERN)) {
    const [, name, l, c, h] = match

    if (name === undefined || l === undefined || c === undefined || h === undefined) {
      continue
    }

    tokens.set(name, { l: Number(l), c: Number(c), h: Number(h) })
  }

  if (tokens.size === 0) {
    throw new Error(
      `${cssPath} 解析不到任何 oklch token。` +
        `解析失敗必須爆掉，不能回傳空 Map 讓對比度測試因為沒有資料而假通過。`,
    )
  }

  return tokens
}

/**
 * 純白與純黑不是 oklch 字面值，所以不會被 TOKEN_PATTERN 抓到，
 * 但對比度計算需要它們。用 oklch 表示法補上，數值與 CSS 的 white／black 等價。
 */
export const WHITE: Oklch = { l: 100, c: 0, h: 0 }
