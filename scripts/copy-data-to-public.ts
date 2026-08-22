import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'

/**
 * 把 data/ 複製到 public/data/，讓瀏覽器端 fetch 得到。
 *
 * pipeline 不直接寫 public/data/：data/ 是 CI 每日 commit 的產物，健康檢查也要
 * 讀上一次的 meta.json。把它移進 Next.js 的目錄結構，等於讓資料血脈依賴前端
 * 框架的版面配置。
 *
 * 先刪除再複製，避免上一次 build 留下的過期縣市檔殘留在 public/data/。
 * pipeline 本身已有 pruneStaleCityFiles 做同樣的事，這裡是複本，同樣需要。
 */

/** 錨定到腳本自身位置而非 process.cwd()，因為下面有一個遞迴刪除 */
const projectRoot = join(import.meta.dir, '..')
const source = join(projectRoot, 'data')
const target = join(projectRoot, 'public', 'data')

if (!existsSync(source)) {
  console.error('找不到 data/，先跑 bun run pipeline')
  process.exit(1)
}

if (existsSync(target)) {
  rmSync(target, { recursive: true })
}

mkdirSync(join(projectRoot, 'public'), { recursive: true })
cpSync(source, target, { recursive: true })

console.log(`已複製 data/ 到 public/data/`)
