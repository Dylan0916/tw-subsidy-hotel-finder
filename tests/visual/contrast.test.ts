import { describe, expect, it } from 'bun:test'
import { join } from 'node:path'
import { parseTokens, WHITE, type Oklch } from '@/tests/visual/parse-tokens'

const TOKENS_PATH = join(process.cwd(), 'src', 'styles', 'tokens.css')

/**
 * oklch 轉線性 sRGB。矩陣取自 Björn Ottosson 的 Oklab 定義。
 * 這是 WCAG 相對亮度計算的前置步驟，CSS 沒有辦法在測試環境求值，必須自己算。
 */
function oklchToLinearSrgb(color: Oklch): [number, number, number] {
  const lightness = color.l / 100
  const hueRadians = (color.h * Math.PI) / 180
  const a = color.c * Math.cos(hueRadians)
  const b = color.c * Math.sin(hueRadians)

  const lPrime = lightness + 0.3963377774 * a + 0.2158037573 * b
  const mPrime = lightness - 0.1055613458 * a - 0.0638541728 * b
  const sPrime = lightness - 0.0894841775 * a - 1.291485548 * b

  const l = lPrime ** 3
  const m = mPrime ** 3
  const s = sPrime ** 3

  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ]
}

function relativeLuminance(color: Oklch): number {
  const [r, g, b] = oklchToLinearSrgb(color)
  const clamp = (value: number): number => Math.min(1, Math.max(0, value))

  return 0.2126 * clamp(r) + 0.7152 * clamp(g) + 0.0722 * clamp(b)
}

function contrastRatio(foreground: Oklch, background: Oklch): number {
  const a = relativeLuminance(foreground)
  const b = relativeLuminance(background)

  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

const tokens = parseTokens(TOKENS_PATH)

function token(name: string): Oklch {
  const value = tokens.get(name)

  if (value === undefined) {
    throw new Error(`tokens.css 沒有定義 --${name}`)
  }

  return value
}

/**
 * [前景 token, 背景 token, 用途, 門檻]
 *
 * 門檻 4.5 是 WCAG AA 對一般大小文字的要求，3 是對「使用者需要看見才能操作」
 * 的邊界（輸入框、打勾框、focus 外框）的要求。純裝飾的卡片外框與分隔線
 * 不在 WCAG 1.4.11 的範圍內，因此不列入本表（spec §4.2）。
 *
 * 前景與背景一律用 token 名稱，不寫死色值。tokens.css 的 --surface 是
 * oklch(100% 0 0) 而不是 #ffffff，就是為了讓這裡能查它，不必用寫死的白色。
 */
const PAIRS: ReadonlyArray<[string, string, string, number]> = [
  ['text', 'surface', '淺 主文字 / 卡片', 4.5],
  ['text', 'page-bg', '淺 主文字 / 頁底', 4.5],
  ['text-muted', 'surface', '淺 次要文字 / 卡片', 4.5],
  ['text-muted', 'page-bg', '淺 次要文字 / 頁底', 4.5],
  ['link', 'surface', '淺 連結 / 卡片', 4.5],
  ['link', 'page-bg', '淺 連結 / 頁底', 4.5],
  ['badge-text', 'badge-bg', '淺 標籤字 / 標籤底', 4.5],
  ['border-control', 'surface', '淺 控制框線 / 卡片', 3],
  ['focus-ring', 'page-bg', '淺 focus 外框 / 頁底', 3],
  ['dark-text', 'dark-surface', '深 主文字 / 卡片', 4.5],
  ['dark-text', 'dark-page-bg', '深 主文字 / 頁底', 4.5],
  ['dark-text-muted', 'dark-surface', '深 次要文字 / 卡片', 4.5],
  ['dark-text-muted', 'dark-page-bg', '深 次要文字 / 頁底', 4.5],
  ['dark-link', 'dark-surface', '深 連結 / 卡片', 4.5],
  ['dark-link', 'dark-page-bg', '深 連結 / 頁底', 4.5],
  ['dark-badge-text', 'dark-badge-bg', '深 標籤字 / 標籤底', 4.5],
  ['dark-border-control', 'dark-surface', '深 控制框線 / 卡片', 3],
  ['dark-focus-ring', 'dark-page-bg', '深 focus 外框 / 頁底', 3],
]

describe('parseTokens', () => {
  it('should read oklch values out of the real tokens file', () => {
    const result = parseTokens(TOKENS_PATH)

    expect(result.size).toBeGreaterThan(0)
    expect(result.get('text')).toBeDefined()
  })

  it('should throw rather than return an empty map when nothing parses', () => {
    expect(() => parseTokens(join(process.cwd(), 'package.json'))).toThrow('解析不到任何 oklch token')
  })
})

describe('contrastRatio', () => {
  it('should report the known maximum for black on white', () => {
    const black: Oklch = { l: 0, c: 0, h: 0 }

    const result = contrastRatio(black, WHITE)

    expect(result).toBeCloseTo(21, 0)
  })

  it('should report 1 for a colour against itself', () => {
    const result = contrastRatio(token('text'), token('text'))

    expect(result).toBeCloseTo(1, 5)
  })
})

describe('定案配色的 WCAG 對比度', () => {
  for (const [foreground, background, use, threshold] of PAIRS) {
    it(`should meet ${threshold}:1 for ${use}`, () => {
      const fg = token(foreground)
      const bg = token(background)

      const ratio = contrastRatio(fg, bg)

      expect(ratio).toBeGreaterThanOrEqual(threshold)
    })
  }
})
