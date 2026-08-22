import type { ScrapedRow } from '../../lib/types'

const ROW_PATTERN = /<tr>\s*<td>(.*?)<\/td>\s*<td class="fs-7 fw-bold">(.*?)<\/td>\s*<\/tr>/gs
const NAME_PATTERN = /class="fw-bold text-dark mb-1 h5">(.*?)<\/div>/s
const FIELD_PATTERN = /me-1"><\/i>(.*?)<\/div>/gs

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

function parseRow(infoCell: string, promoCell: string): ScrapedRow | null {
  const nameMatch = NAME_PATTERN.exec(infoCell)

  if (nameMatch === null) {
    return null
  }

  const name = toPlainText(nameMatch[1] ?? '')

  if (name === '') {
    return null
  }

  const fields = [...infoCell.matchAll(FIELD_PATTERN)].map((match) => toPlainText(match[1] ?? ''))
  const [addressFromOfficial = '', landline = '', mobile = ''] = fields
  const tel = [landline, mobile].filter((value) => !isMissingPhone(value))

  return {
    name,
    addressFromOfficial,
    tel,
    promoRaw: parsePromo(promoCell),
  }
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
