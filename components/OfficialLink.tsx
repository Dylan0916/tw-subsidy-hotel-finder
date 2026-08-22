const OFFICIAL_URL = 'https://taiwantravel.tad.gov.tw/'

/**
 * 到官方查證的連結。本站不對任何一家旅宿的補助資格做保證：
 * 訂房資格規則只有二手來源（官方 Q&A 頁面實測回 HTTP 404），
 * 而規則寫錯的代價是使用者實際損失 2,000 元。
 */
export function OfficialLink({ name }: { name: string }) {
  return (
    <p>
      <a href={OFFICIAL_URL} target="_blank" rel="noopener noreferrer">
        到交通部觀光署官網查證「{name}」是否參與活動
      </a>
    </p>
  )
}

/**
 * 到官方查證的連結（精簡版，供清單卡片使用）。可見文字刻意精簡：清單一頁可能有
 * 上百張卡片（例如花蓮縣 632 家），若每張都放完整版的長句子，會變成螢幕閱讀器
 * 使用者的連結洪水，也讓每個縣市頁多出可觀的 HTML 重量。
 *
 * 用 `aria-label` 帶入旅宿名稱作為無障礙名稱，讓輔助技術使用者仍能在同一頁大量
 * 「到官網查證」連結裡分辨每一個指向哪一家（WCAG 2.4.4 link purpose）。
 * `aria-label` 開頭必須逐字保留可見文字「到官網查證」，不能只保留語意，
 * 否則語音操控使用者說出可見文字時配不到這個連結（WCAG 2.5.3 label in name）。
 */
export function CompactOfficialLink({ name }: { name: string }) {
  return (
    <a
      href={OFFICIAL_URL}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`到官網查證「${name}」是否參與活動`}
    >
      到官網查證
    </a>
  )
}

/**
 * 到官網的連結（無特定旅宿版）。供規則頁等沒有對應到單一旅宿的頁面使用，
 * 不吃 `name`：spec §10.3 要求規則頁固定顯示「到觀光署官網查證」的連結，
 * 頁面上多處寫「請以官網公告為準」卻沒有可點的連結，等於叫使用者自己去找，
 * 違反這個頁面「帶使用者去官方查證，而不是取代官方」的立場。
 */
export function OfficialAnnouncementLink() {
  return (
    <a href={OFFICIAL_URL} target="_blank" rel="noopener noreferrer">
      到交通部觀光署官網查看活動公告
    </a>
  )
}
