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
