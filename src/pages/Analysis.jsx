import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useShop } from '../store.jsx'
import { today, soldOutTimes, preIndex, skuLabel, fmt } from '../lib/calc.js'
import { buildSeries, hoursFor, tsAt, hmOf, mdOf, timeline, fmtAmount, eventItemTotals } from '../lib/analysis.js'
import { sortCats } from '../lib/template.js'
import DaySelect, { defaultDay, eventDays, eventOnlyDays, ALL } from '../components/DaySelect.jsx'
import SalesCurve from '../components/SalesCurve.jsx'
import Help from '../components/Help.jsx'
import { HELP } from '../lib/help.js'

// 線條顏色：固定 8 色，每個品項依名稱固定一種顏色，切換時不會換色
const PALETTE = ['#2a78d6', '#eb6834', '#1baf7a', '#c98500', '#d55181', '#008300', '#6250d6', '#e34948']
const MAX_LINES = 8

export default function Analysis() {
  const s = useShop()
  const days = eventDays(s.event)
  const [day, setDay] = useState(() => defaultDay(s.event, true))
  useEffect(() => { setDay(defaultDay(s.event, true)) }, [s.event?.id])
  const [view, setView] = useState('E')
  const [mode, setMode] = useState('grams')
  const store = `analysisSel:${s.shopId}`
  const [sel, setSel] = useState(() => { try { return JSON.parse(localStorage.getItem(store)) || null } catch { return null } })
  const [msg, setMsg] = useState('')
  const [totSort, setTotSortRaw] = useState(() => { try { return localStorage.getItem('an-tot-sort') || 'order' } catch { return 'order' } })
  const setTotSort = (v) => { setTotSortRaw(v); try { localStorage.setItem('an-tot-sort', v) } catch { /* 忽略 */ } }

  const isAll = day === ALL
  const h = hoursFor(s.event, isAll ? null : day)
  // 整個展期：每天的營業時間接成一條時間軸
  const segments = useMemo(() => (isAll ? eventOnlyDays(s.event).map((d) => { const x = hoursFor(s.event, d); return { day: d, open: tsAt(d, x.open), close: tsAt(d, x.close) } }) : null), [isAll, s.event])
  const tl = segments ? timeline(segments) : null
  const open = tl ? tl.open : tsAt(day, h.open), close = tl ? tl.close : tsAt(day, h.close)
  const ticks = useMemo(() => (tl ? tl.segs.map((g) => ({ t: g.from, label: mdOf(g.open) })) : undefined), [segments])
  const realTime = (t) => (isAll ? `${mdOf(t)} ${hmOf(t)}` : hmOf(t))
  const soldOut = useMemo(() => soldOutTimes(s.stockInit, s.orders, s.adjustments), [s.stockInit, s.orders, s.adjustments])
  const series = useMemo(() => buildSeries({
    orders: s.orders, skus: s.skus, productById: s.productById, optionLists: s.optionLists,
    day, open, close, segments, soldOut, stockInit: s.stockInit, mode
  }), [s.orders, s.skus, s.productById, s.optionLists, day, open, close, segments, soldOut, s.stockInit, mode])

  // 公克模式下，沒有重量選項的品項（例：果皮茶、苦茶油）也列出來，點一下切到「件數」比較
  const qtySeries = useMemo(() => (mode === 'grams' ? buildSeries({
    orders: s.orders, skus: s.skus, productById: s.productById, optionLists: s.optionLists,
    day, open, close, segments, soldOut, stockInit: s.stockInit, mode: 'qty'
  }) : []), [s.orders, s.skus, s.productById, s.optionLists, day, open, close, segments, soldOut, s.stockInit, mode])
  const noWeight = qtySeries.filter((x) => !series.some((y) => y.key === x.key))

  const ranked = [...series].sort((a, b) => b.perHour - a.perHour)
  const topKeys = ranked.filter((x) => x.total > 0).slice(0, 5).map((x) => x.key)
  const selected = (sel || topKeys).filter((k) => series.some((x) => x.key === k))
  // 顏色：選進來時分配一個還沒被用的顏色，取消前都不變
  const colorMap = useRef({})
  const cm = colorMap.current
  for (const k of Object.keys(cm)) if (!selected.includes(k)) delete cm[k]
  for (const k of selected) if (!cm[k]) cm[k] = PALETTE.find((c) => !Object.values(cm).includes(c)) || PALETTE[0]
  const colorOf = (k) => cm[k] || '#b9c2bc'
  useEffect(() => { if (sel) try { localStorage.setItem(store, JSON.stringify(sel)) } catch { /* 忽略 */ } }, [sel])

  const toggle = (k) => {
    setMsg('')
    const cur = selected
    if (cur.includes(k)) return setSel(cur.filter((x) => x !== k))
    if (cur.length >= MAX_LINES) return setMsg(`最多同時比較 ${MAX_LINES} 個品項，請先取消一個`)
    setSel([...cur, k])
  }

  // 整個展期：各組合的數量與金額
  const totals = useMemo(() => eventItemTotals(s.orders, preIndex(s.orders)), [s.orders])

  if (!s.eventId) return <div className="page"><div className="warn">請先建立展覽場次。</div></div>

  const byCat = {}
  for (const x of series) (byCat[x.category] ||= []).push(x)
  for (const x of noWeight) (byCat[x.category] ||= []).push({ ...x, noWeight: true })
  const cats = sortCats(Object.keys(byCat), s.settings.catOrder)
  const shownRows = ranked.filter((x) => selected.includes(x.key))
  const unitOf = (x) => (mode === 'grams' ? '' : x.unit)

  const skuById = Object.fromEntries(s.skus.map((k, i) => [k.id, { k, i }]))
  const pIdx = Object.fromEntries(s.products.map((p, i) => [p.id, i]))
  const posOf = (r) => { const x = skuById[r.skuId]; return x ? (pIdx[x.k.productId] ?? 999) * 10000 + x.i : Infinity }
  const totRows = totals.rows.map((r) => {
    const x = skuById[r.skuId]
    return { ...r, label: x ? skuLabel(x.k, s.productById[x.k.productId]) : r.name, unit: (x && s.productById[x.k.productId]?.unit) || '', pos: posOf(r) }
  }).sort((a, b) => (totSort === 'amount' ? b.amount - a.amount : a.pos - b.pos) || a.label.localeCompare(b.label))
  const totCats = {}
  for (const r of totRows) { const c = (totCats[r.category] ||= { qty: 0, amount: 0, rows: [] }); c.rows.push(r); c.qty += r.qty; c.amount += r.amount }
  const totCatKeys = sortCats(Object.keys(totCats), s.settings.catOrder)
  const totAmount = totRows.reduce((a, r) => a + r.amount, 0)

  return (
    <div className="page analysis">
      <div className="row between wrap toolbar">
        <DaySelect event={s.event} value={day} onChange={setDay} allowAll />
        <div className="seg">
          <button className={view === 'E' ? 'on' : ''} onClick={() => setView('E')}>從開賣起算</button>
          <button className={view === 'C' ? 'on' : ''} onClick={() => setView('C')}>時鐘時間</button>
        </div>
        <div className="seg">
          <button className={mode === 'grams' ? 'on' : ''} onClick={() => setMode('grams')}>公克</button>
          <button className={mode === 'qty' ? 'on' : ''} onClick={() => setMode('qty')}>件數</button>
        </div>
      </div>

      <div className="card">
        <div className="row between wrap">
          <h3 style={{ margin: 0 }}>品項銷售曲線<Help>{HELP.analysis}</Help></h3>
          <span className="muted small">
            {isAll ? `${segments.length} 天，營業時間接起來（晚上不算）` : <>營業 {h.open}–{h.close}{h.custom ? '（當天另設）' : ''}</>}
            {!h.set && <>・<Link to="/admin?tab=2">設定營業時間</Link></>}
          </span>
        </div>
        {series.length === 0 && !noWeight.length ? (
          <p className="muted">{isAll ? '展期內' : '這一天'}還沒有可以比較的品項{mode === 'grams' ? '（「公克」只比較有重量選項的商品，可切換「件數」）' : ''}。</p>
        ) : (
          <>
            <div className="an-quick">
              <button className="small-btn" onClick={() => { setMsg(''); setSel(topKeys) }}>熱賣前 5</button>
              <button className="small-btn" onClick={() => { setMsg(''); setSel([]) }}>清除</button>
              {msg && <span className="warn small">{msg}</span>}
            </div>
            {cats.map((c) => (
              <div key={c} className="an-chips">
                <span className="chip-label">{c}</span>
                {byCat[c].map((x) => {
                  const on = selected.includes(x.key)
                  if (x.noWeight) {
                    return (
                      <button key={x.key} className="an-chip no-weight" title="沒有重量選項，切到「件數」比較"
                        onClick={() => { setMode('qty'); setSel([...new Set([...selected, x.key])].slice(-MAX_LINES)) }}>
                        {x.name.replace(c + '・', '')}<small>件數</small>
                      </button>
                    )
                  }
                  return (
                    <button key={x.key} className={'an-chip' + (on ? ' on' : '')} onClick={() => toggle(x.key)} aria-pressed={on}>
                      <i style={{ background: colorOf(x.key) }} />{x.name.replace(c + '・', '')}
                    </button>
                  )
                })}
              </div>
            ))}
            <SalesCurve series={series} selected={selected} view={view} mode={mode} open={open} close={close} colorOf={colorOf} resetKey={day + mode} ticks={view === 'C' ? ticks : undefined} />
            <p className="muted small an-note">
              縱軸：累計售出{mode === 'grams' ? '公克（1/4 磅＝113 g、1/2 磅＝227 g）' : '件數'}・只算銷售，不含贈與、沖泡與預購・套裝與盒裝拆成組成品項計算
              {view === 'C' ? '・還沒開賣的時段空白' : '・每條線都從各自開賣的時間起算'}{isAll ? '・橫軸只算營業時間，每天接著前一天收攤' : ''}
            </p>
            {shownRows.length > 0 && (
              <table className="an-rank">
                <thead><tr><th></th><th>品項</th><th>開賣</th><th>已售</th><th>每小時</th></tr></thead>
                <tbody>
                  {shownRows.map((x) => (
                    <tr key={x.key}>
                      <td><i className="an-sw" style={{ background: colorOf(x.key) }} /></td>
                      <td>{x.name}{x.soldOutTs && <span className="badge red">完售 {x.soldOutText}</span>}</td>
                      <td className="muted">{realTime(x.startReal)}</td>
                      <td className="num">{fmtAmount(x.total, mode)} {unitOf(x)}</td>
                      <td className="num strong">{fmtAmount(x.perHour, mode)} {unitOf(x)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </>
        )}
      </div>

      <div className="card an-totals">
        <div className="row between wrap">
          <h3 style={{ margin: 0 }}>整個展期品項數量與金額<Help>{HELP.analysisTotals}</Help></h3>
          <div className="seg small-seg">
            <button className={totSort === 'order' ? 'on' : ''} onClick={() => setTotSort('order')}>商品順序</button>
            <button className={totSort === 'amount' ? 'on' : ''} onClick={() => setTotSort('amount')}>金額高到低</button>
          </div>
        </div>
        {!totRows.length ? <p className="muted">展期內還沒有銷售。</p> : (
          <table>
            <thead><tr><th>品項</th><th className="num">數量</th><th className="num">金額</th></tr></thead>
            <tbody>
              {totCatKeys.map((c) => [
                <tr key={c} className="cat-row"><td>{c}</td><td className="num">{totCats[c].qty}</td><td className="num">{fmt(totCats[c].amount)}</td></tr>,
                ...totCats[c].rows.map((r) => (
                  <tr key={r.skuId || r.name}>
                    <td>{r.label.replace(c + '・', '')}{r.preQty > 0 && <span className="muted small">（含預購 {r.preQty}）</span>}</td>
                    <td className="num">{r.qty} {r.unit}</td>
                    <td className="num strong">{fmt(r.amount)}</td>
                  </tr>
                ))
              ])}
              <tr className="an-total-row"><td>合計</td><td className="num"></td><td className="num">{fmt(totAmount)}</td></tr>
            </tbody>
          </table>
        )}
        <p className="muted small an-note">
          整個展期、不分日期・數量含預購（取消的不算）並扣掉退貨・不含贈與與沖泡・金額是實售價（含改價），
          {totals.orderDiscount > 0 ? `整單折扣共 ${fmt(totals.orderDiscount)} 沒有分到各品項` : '整單折扣不分到各品項'}
        </p>
      </div>
    </div>
  )
}
