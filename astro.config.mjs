import { defineConfig } from 'astro/config'
import tailwindcss from '@tailwindcss/vite'

// output 預設就是 static，build.format 預設就是 'directory'（產出
// <路徑>/index.html），兩者都與原本 Next.js 的 output: 'export' 加
// trailingSlash: true 行為相同，因此刻意不寫，避免看起來像有選擇過。
export default defineConfig({
  vite: {
    plugins: [tailwindcss()],
    // Astro 預設會把小的 <script> 內嵌進 HTML。實測一個 3.1KB 的島嶼會被
    // 整份寫進每一頁，而詳細頁有 4,288 頁，等於複製 4,288 份且瀏覽器無法
    // 跨頁快取。設成 0 之後改成 dist/_astro/ 底下一個共用檔案，每頁只多
    // 一個約 75 bytes 的 <script src> 標籤。
    // 實測不影響 CSS，CSS 本來就是外部檔案。
    build: { assetsInlineLimit: 0 },
  },
})
