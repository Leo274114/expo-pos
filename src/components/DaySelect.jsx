import { daysBetween, today } from '../lib/calc.js'

export function eventDays(event) {
  const days = daysBetween(event?.start, event?.end)
  const t = today()
  if (!days.includes(t)) days.push(t)
  return days.sort()
}

// 預設日期：今天在展期內就看今天；不在（看舊場次或展覽已結束）就看整個展期，不能選整個展期時看最後一天
export function defaultDay(event, allowAll) {
  const t = today()
  if (!event?.start || !event?.end || (t >= event.start && t <= event.end)) return t
  return allowAll ? 'all' : t > event.end ? event.end : event.start
}

// 選「整個展期」時 value ＝ 'all'（要傳 allowAll 才會出現）
export const ALL = 'all'
export const eventOnlyDays = (event) => daysBetween(event?.start, event?.end)

export default function DaySelect({ event, value, onChange, allowAll }) {
  const days = eventDays(event)
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      {allowAll && <option value={ALL}>整個展期（{eventOnlyDays(event).length} 天）</option>}
      {days.map((d) => (
        <option key={d} value={d}>{d.slice(5).replace('-', '/')}{d === today() ? '（今天）' : ''}</option>
      ))}
    </select>
  )
}
