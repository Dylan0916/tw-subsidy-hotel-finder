import type { ScrapedRow } from '../../lib/types'

const ROW_PATTERN = /<tr>\s*<td>(.*?)<\/td>\s*<td class="fs-7 fw-bold">(.*?)<\/td>\s*<\/tr>/gs
const NAME_PATTERN = /class="fw-bold text-dark mb-1 h5">(.*?)<\/div>/s

// 各欄位必須對標其特定的 icon class，而非按位置取用。
// 如果官網在地址欄與電話欄之間插入欄位或重新排列，位置取法會導致電話號碼偏移。
// 但因為 row count 不會變成 0，Task 11 的健康檢查無法捕捉該失敗。
// 對 icon class 的錨定讓結構變化導致欄位為空，才是能被偵測到的失敗方向。
const ADDRESS_PATTERN = /class="fas fa-map-marker-alt me-1"><\/i>(.*?)<\/div>/s
const LANDLINE_PATTERN = /class="fas fa-phone-alt me-1"><\/i>(.*?)<\/div>/s
const MOBILE_PATTERN = /class="fa-solid fa-mobile-screen-button me-1"><\/i>(.*?)<\/div>/s

const ENTITIES: ReadonlyArray<[RegExp, string]> = [
  [/&nbsp;/g, ' '],
  [/&quot;/g, '"'],
  [/&#39;/g, "'"],
  [/&lt;/g, '<'],
  [/&gt;/g, '>'],
  [/&amp;/g, '&'],
]

export function decodeEntities(text: string): string {
  // &amp; 必須最後處理，否則 &amp;lt; 會被解成 < 而非 &lt;
  return ENTITIES.reduce((acc, [pattern, replacement]) => acc.replace(pattern, replacement), text)
}

function stripTags(html: string): string {
  return html.replace(/<[^>]*>/g, '')
}

function toPlainText(html: string): string {
  return decodeEntities(stripTags(html)).trim()
}

/** 官網用 `-` 表示「沒有這支電話」 */
function isMissingPhone(value: string): boolean {
  return value === '' || value === '-'
}

function parsePromo(html: string): string {
  const withNewlines = html.replace(/<br\s*\/?>/gi, '\n')

  return decodeEntities(stripTags(withNewlines))
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .join('\n')
}

function extractField(infoCell: string, pattern: RegExp): string {
  const match = pattern.exec(infoCell)

  return toPlainText(match?.[1] ?? '')
}

function parseRow(infoCell: string, promoCell: string): ScrapedRow | null {
  const nameMatch = NAME_PATTERN.exec(infoCell)

  if (nameMatch === null) {
    return null
  }

  const name = toPlainText(nameMatch[1] ?? '')

  if (name === '') {
    return null
  }

  const addressFromOfficial = extractField(infoCell, ADDRESS_PATTERN)
  const landline = extractField(infoCell, LANDLINE_PATTERN)
  const mobile = extractField(infoCell, MOBILE_PATTERN)
  const tel = [landline, mobile].filter((value) => !isMissingPhone(value))

  return {
    name,
    addressFromOfficial,
    tel,
    promoRaw: parsePromo(promoCell),
  }
}

/**
 * 計算回應中的列候選數。與 parseListing 使用相同的 ROW_PATTERN，
 * 所以去重衛兵可以比較原始列數與已解析列數，偵測官網結構變化導致的列遺失。
 */
export function countRowCandidates(html: string): number {
  return [...html.matchAll(ROW_PATTERN)].length
}

export function parseListing(html: string): ScrapedRow[] {
  const rows: ScrapedRow[] = []

  for (const match of html.matchAll(ROW_PATTERN)) {
    const row = parseRow(match[1] ?? '', match[2] ?? '')

    if (row !== null) {
      rows.push(row)
    }
  }

  return rows
}
