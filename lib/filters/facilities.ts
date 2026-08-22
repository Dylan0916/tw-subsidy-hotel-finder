/**
 * 開放給前端篩選的設施。從 44 種字彙裡挑出有足夠家數、且使用者會據此決定
 * 住哪裡的項目。家數每天隨資料變動，此處不寫死數字，實測基準為 2026-08-22。
 *
 * 停車不在此列，用 IndexEntry.hasParking，理由見該欄位的註解。
 */
export const FILTERABLE_FACILITIES = [
  '自行車友善旅宿',
  '餐廳',
  '無障礙客房',
  '接送服務',
  '寵物友善旅宿',
  '兒童遊樂設施',
  '健身房',
  '游泳池',
  '溫泉設施',
] as const

/** {@link FILTERABLE_FACILITIES} 的成員型別，讓拼錯的設施名稱在編譯期就報錯 */
export type FilterableFacility = (typeof FILTERABLE_FACILITIES)[number]
