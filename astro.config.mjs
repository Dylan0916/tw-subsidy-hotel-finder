import { defineConfig } from 'astro/config'
import tailwindcss from '@tailwindcss/vite'

// output 預設就是 static，build.format 預設就是 'directory'（產出
// <路徑>/index.html），兩者都與原本 Next.js 的 output: 'export' 加
// trailingSlash: true 行為相同，因此刻意不寫，避免看起來像有選擇過。
export default defineConfig({
  vite: { plugins: [tailwindcss()] },
})
