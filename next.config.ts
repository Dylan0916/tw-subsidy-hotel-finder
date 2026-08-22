import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // 純靜態輸出。沒有 server，因此沒有動態路由、沒有 server 端 searchParams。
  output: 'export',
  // 靜態輸出不能用 Next.js 的影像最佳化服務
  images: { unoptimized: true },
  // 讓 out/ 產生 /hotel/xxx/index.html，靜態託管的路由才會正確
  trailingSlash: true,
}

export default nextConfig
