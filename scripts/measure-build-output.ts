import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { readMeta } from '../lib/data/build-time'

/** out/ 超過這個大小就停下來找人，因為退路是架構改動而不是微調 */
const ESCALATION_BYTES = 500 * 1024 * 1024

function directorySize(dir: string): { bytes: number; files: number } {
  let bytes = 0
  let files = 0

  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)

    if (entry.isDirectory()) {
      const nested = directorySize(full)
      bytes += nested.bytes
      files += nested.files
    } else {
      bytes += statSync(full).size
      files += 1
    }
  }

  return { bytes, files }
}

function countHtml(dir: string): number {
  let count = 0

  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      count += countHtml(join(dir, entry.name))
    } else if (entry.name.endsWith('.html')) {
      count += 1
    }
  }

  return count
}

const out = join(process.cwd(), 'out')
const { bytes, files } = directorySize(out)
const html = countHtml(out)
const meta = readMeta()
const expectedHotelPages = meta.totalHotels

console.log(`out/ 總大小：${(bytes / 1024 / 1024).toFixed(1)} MB`)
console.log(`out/ 檔案數：${files}`)
console.log(`HTML 頁數：${html}`)
console.log(`meta.totalHotels：${expectedHotelPages}`)

if (html < expectedHotelPages) {
  console.error(
    `HTML 頁數 ${html} 少於旅宿數 ${expectedHotelPages}，有頁面沒產生出來，不是大小問題`,
  )
  process.exit(1)
}

if (bytes > ESCALATION_BYTES) {
  console.error(
    `out/ 超過 ${ESCALATION_BYTES / 1024 / 1024} MB。停下來找人決定，` +
      `因為退路是把詳細頁改成瀏覽器端渲染，那是架構改動。`,
  )
  process.exit(1)
}

console.log('可行性通過')
