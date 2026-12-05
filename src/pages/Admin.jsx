import { useMemo, useState, useEffect, useRef } from 'react'
import { collection, getDocs, doc, writeBatch } from 'firebase/firestore'
import { signOut } from 'firebase/auth'
import { auth, db } from '../firebase.js'
import { useShop, useUi, commit, deviceId } from '../store.jsx'
import { TEMPLATE_LISTS, TEMPLATE_PRODUCTS, ADJUST_REASONS, CATEGORY_ORDER, CATEGORY_HINT, sortCats, THEME_PRESETS, textOn } from '../lib/template.js'
import { preIndex, componentAvail, fmt, PAY_TYPE_LABEL, skuLabel, today, dayOf, timeOf, daysBetween } from '../lib/calc.js'
import { exportEventExcel, exportPriceList, priceListRows } from '../lib/excel.js'
import DriveBackup from '../components/DriveBackup.jsx'
import Modal from '../components/Modal.jsx'
import { useSearchParams } from 'react-router-dom'
import SortGroup, { moveItem } from '../components/SortGroup.jsx'
import Icon from '../components/Icon.jsx'
import { VERSION, CHANGELOG } from '../version.js'
import { aliasesToText, textToAliases } from '../lib/voice.js'
import Help from '../components/Help.jsx'
import ChipSorter from '../components/ChipSorter.jsx'
import { NotesHistory } from '../components/Notes.jsx'
import { SuppliesTab } from '../components/Supplies.jsx'
import { HELP } from '../lib/help.js'
import { withLog, DEFAULT_HOURS } from '../lib/analysis.js'

const TABS = ['商品與價格', '選項清單', '展覽場次', '耗材', '庫存調整', '功能設定', '資料下載', `版本 ${VERSION}`]

export default function Admin() {
  const [params] = useSearchParams()
  const [tab, setTab] = useState(() => Math.min(TABS.length - 1, Math.max(0, Number(params.get('tab')) || 0)))
  useEffect(() => { const n = Number(params.get('tab')); if (!Number.isNaN(n) && params.get('tab') !== null) setTab(n) }, [params])
  return (
    <div className="page admin">
      <div className="tabs toolbar">
        {TABS.map((t, i) => (
          <button key={t} className={i === tab ? 'on' : ''} onClick={() => setTab(i)}>{t}</button>
        ))}
      </div>
      {tab === 0 && <ProductsTab />}
      {tab === 1 && <ListsTab />}
      {tab === 2 && <EventsTab />}
      {tab === 3 && <SuppliesTab />}
      {tab === 4 && <AdjustTab />}
      {tab === 5 && <SettingsTab />}
      {tab === 6 && <DataTab />}
      {tab === 7 && <VersionTab />}
    </div>
  )
}

// 拖曳排序後：依新順序重新編號寫回 order
function reorderTo(shopPath, coll, list, from, to) {
  const next = moveItem(list, from, to)
  const b = writeBatch(db)
  next.forEach((x, k) => { if (x.order !== (k + 1) * 10) b.set(doc(db, shopPath, coll, x.id), { order: (k + 1) * 10 }, { merge: true }) })
  commit(b)
}

// ---------------- 商品與價格 ----------------
function ProductsTab() {
  const s = useShop()
  const { toast } = useUi()
  const [adding, setAdding] = useState(null) // 預設類別
  const [open, setOpen] = useState(null)

  const seedTemplate = () => {
    const b = writeBatch(db)
    let added = 0
    TEMPLATE_LISTS.forEach((l, i) => {
      const cur = s.optionLists.find((x) => x.id === l.key)
      if (!cur) { b.set(doc(db, s.shopPath, 'optionLists', l.key), { name: l.name, values: l.values, disabled: [], order: i }); added++ }
      else {
        // 範本新增的選項（例如生豆的 1公斤、厭氧）補進已經存在的清單，攤主自己加的保留
        // 攤主刪掉的（removed）不再補回
        const miss = l.values.filter((v) => !cur.values.includes(v) && !(cur.removed || []).includes(v))
        if (miss.length) { b.set(doc(db, s.shopPath, 'optionLists', l.key), { values: [...cur.values, ...miss] }, { merge: true }); added += miss.length }
      }
    })
    TEMPLATE_PRODUCTS.forEach((p, i) => {
      const cur = s.products.find((x) => x.name === p.name)
      if (cur) {
        // 舊版範本的生豆用「重量」，改用「生豆重量」；只在還沒有任何組合時自動換
        if (p.name === '生豆' && (cur.levels || []).includes('weight') && !s.skus.some((k) => k.productId === cur.id)) {
          b.set(doc(db, s.shopPath, 'products', cur.id), { levels: (cur.levels || []).map((x) => (x === 'weight' ? 'greenWeight' : x)) }, { merge: true })
          added++
        }
        return
      }
      added++
      const pid = s.newId(`${s.shopPath}/products`)
      b.set(doc(db, s.shopPath, 'products', pid), { ...p, active: true, order: 100 + i })
      if (!p.levels.length) {
        const sid = s.newId(`${s.shopPath}/skus`)
        b.set(doc(db, s.shopPath, 'skus', sid), { productId: pid, opts: [], price: 0, promoPrice: null, active: true, order: 100 + i })
      }
    })
    if (!added) return toast('範本內容都已經有了')
    commit(b)
    toast('已載入內建範本（已有的會保留），請設定組合與價格')
  }

  // 開賣前用：清空所有商品、組合、選項清單與初始庫存，再重新載入範本
  const resetAll = async () => {
    if (prompt('將刪除所有商品、組合、選項清單與目前場次的初始庫存（已完成的銷售單不受影響），並重新載入內建範本。\n確定請輸入：重設') !== '重設') return
    const refs = [
      ...s.products.map((p) => doc(db, s.shopPath, 'products', p.id)),
      ...s.skus.map((k) => doc(db, s.shopPath, 'skus', k.id)),
      ...s.optionLists.map((l) => doc(db, s.shopPath, 'optionLists', l.id)),
      ...(s.eventPath ? Object.keys(s.stockInit).map((id) => doc(db, s.eventPath, 'stock', id)) : [])
    ]
    for (let i = 0; i < refs.length; i += 400) {
      const b = writeBatch(db)
      refs.slice(i, i + 400).forEach((r) => b.delete(r))
      await b.commit()
    }
    const b = writeBatch(db)
    TEMPLATE_LISTS.forEach((l, i) => b.set(doc(db, s.shopPath, 'optionLists', l.key), { name: l.name, values: l.values, disabled: [], removed: [], order: i }))
    TEMPLATE_PRODUCTS.forEach((p, i) => {
      const pid = s.newId(`${s.shopPath}/products`)
      b.set(doc(db, s.shopPath, 'products', pid), { ...p, active: true, order: 100 + i })
      if (!p.levels.length) b.set(doc(db, s.shopPath, 'skus', s.newId(`${s.shopPath}/skus`)), { productId: pid, opts: [], price: 0, promoPrice: null, active: true, order: 100 + i })
    })
    await b.commit()
    toast('已重設為內建範本')
  }

  const hidden = s.settings.hiddenCats || []
  const extra = s.settings.extraCats || []
  const grouped = useMemo(() => {
    const g = {}
    if (s.products.length) for (const c of CATEGORY_ORDER) if (!hidden.includes(c)) g[c] = []
    for (const c of extra) g[c] ||= []
    for (const p of s.products) (g[p.category || '未分類'] ||= []).push(p)
    return sortCats(Object.keys(g), s.settings.catOrder).map((c) => [c, g[c]])
  }, [s.products, s.settings.catOrder, hidden.join('|'), extra.join('|')])

  // 類別：新增、改名、刪除（只影響自己的攤位）
  const addCat = () => {
    const name = (prompt('新類別名稱，例如：掛耳禮盒') || '').trim()
    if (!name) return
    if (grouped.some(([c]) => c === name)) return toast('已經有這個類別')
    s.saveSettings({ extraCats: [...extra, name], hiddenCats: hidden.filter((c) => c !== name) })
  }
  const renameCat = (cat, ps) => {
    const name = (prompt(`把「${cat}」改名為：`, cat) || '').trim()
    if (!name || name === cat) return
    if (grouped.some(([c]) => c === name) && !confirm(`已經有「${name}」類別，要把「${cat}」的商品併過去嗎？`)) return
    const b = writeBatch(db)
    ps.forEach((p) => b.set(doc(db, s.shopPath, 'products', p.id), { category: name }, { merge: true }))
    commit(b)
    s.saveSettings({
      hiddenCats: [...new Set([...hidden.filter((c) => c !== name), ...(CATEGORY_ORDER.includes(cat) ? [cat] : [])])],
      extraCats: [...new Set([...extra.filter((c) => c !== cat), name])],
      catOrder: (s.settings.catOrder || []).map((c) => (c === cat ? name : c))
    })
    toast(`已改名為「${name}」`)
  }
  const deleteCat = (cat, ps) => {
    if (ps.length) {
      const n = ps.reduce((a, p) => a + s.skus.filter((k) => k.productId === p.id).length, 0)
      if (!confirm(`刪除類別「${cat}」，以及其中 ${ps.length} 個商品、${n} 個組合？\n已完成的銷售單不受影響。`)) return
      const b = writeBatch(db)
      ps.forEach((p) => {
        s.skus.filter((k) => k.productId === p.id).forEach((k) => b.delete(doc(db, s.shopPath, 'skus', k.id)))
        b.delete(doc(db, s.shopPath, 'products', p.id))
      })
      commit(b)
    } else if (!confirm(`刪除空的類別「${cat}」？`)) return
    s.saveSettings({
      hiddenCats: CATEGORY_ORDER.includes(cat) ? [...new Set([...hidden, cat])] : hidden,
      extraCats: extra.filter((c) => c !== cat),
      catOrder: (s.settings.catOrder || []).filter((c) => c !== cat)
    })
    toast(`已刪除類別「${cat}」`)
  }

  return (
    <div>
      {!s.eventId && <div className="warn">尚未選擇展覽場次，請先到「展覽場次」建立並設為目前場次，才能填初始庫存。</div>}
      <div className="row gap wrap admin-tools">
        <button className="primary" onClick={() => setAdding('')}>＋ 新增商品</button>
        <button onClick={seedTemplate}>載入內建範本</button>
        <button onClick={addCat}>＋ 新增類別</button>
        {s.products.length > 0 && <span className="row"><button className="danger-outline" onClick={resetAll}>重設為內建範本</button><Help>{HELP.reset}</Help></span>}
      </div>
      <SortGroup items={grouped} onDrop={(a, b) => s.saveSettings({ catOrder: moveItem(grouped.map(([c]) => c), a, b) })}>
      {([cat, ps], ci, catGrip) => (
        <section key={cat} data-sort className="cat-section">
          <h3 className="cat row between"><span className="row">{catGrip}{cat}</span>
            <span className="row gap cat-actions">
              <button className="small-btn ghost" onClick={() => renameCat(cat, ps)}>改名</button>
              <button className="small-btn ghost danger-text" onClick={() => deleteCat(cat, ps)}>刪除</button>
              <button className="small-btn" onClick={() => setAdding(cat)}>＋ 新增到{cat}</button>
            </span>
          </h3>
          {!ps.length && <p className="muted">{CATEGORY_HINT[cat] || '此類別沒有商品'}</p>}
          <SortGroup items={ps} onDrop={(a, b) => reorderTo(s.shopPath, 'products', ps, a, b)}>
            {(p, i, grip) => (
              <div key={p.id} data-sort>
                <ProductCard p={p} open={open === p.id} onToggle={() => setOpen(open === p.id ? null : p.id)} move={grip} />
              </div>
            )}
          </SortGroup>
        </section>
      )}
      </SortGroup>
      {!s.products.length && <p className="muted">還沒有商品。可以先「載入內建範本」，再修改。</p>}
      {adding !== null && <ProductForm initialCategory={adding} onClose={() => setAdding(null)} />}
    </div>
  )
}

function ProductForm({ product, onClose, initialCategory = '' }) {
  const s = useShop()
  const [f, setF] = useState(product || { name: '', category: initialCategory, unit: initialCategory === '周邊產品' ? '個' : initialCategory === '套裝組合' ? '組' : '包', levels: [], trackStock: true, active: true })
  const mySkus = product ? s.skus.filter((k) => k.productId === product.id) : []
  const hasCombos = mySkus.some((k) => (k.opts || []).length)
  const cats = sortCats([...new Set([...s.products.map((p) => p.category), ...CATEGORY_ORDER.filter((c) => !(s.settings.hiddenCats || []).includes(c)), ...(s.settings.extraCats || [])])].filter(Boolean), s.settings.catOrder)
  const levelsNow = f.levels.filter(Boolean)
  const levelsChanged = product && levelsNow.join('|') !== (product.levels || []).filter(Boolean).join('|')
  const save = () => {
    if (!f.name.trim()) return
    if (levelsChanged && hasCombos && !confirm(`修改選項層會刪除「${product.name}」現有的 ${mySkus.length} 個組合（含價格與初始庫存），已完成的銷售單不受影響。確定？`)) return
    const b = writeBatch(db)
    const levels = levelsNow
    const pid = product ? product.id : s.newId(`${s.shopPath}/products`)
    if (product) {
      b.set(doc(db, s.shopPath, 'products', pid), { ...f, levels }, { merge: true })
      if (levelsChanged) {
        mySkus.forEach((k) => {
          b.delete(doc(db, s.shopPath, 'skus', k.id))
          if (s.eventPath) b.delete(doc(db, s.eventPath, 'stock', k.id))
        })
      }
    } else {
      b.set(doc(db, s.shopPath, 'products', pid), { ...f, levels, order: Date.now() })
    }
    if (!levels.length && (!product || levelsChanged)) {
      b.set(doc(db, s.shopPath, 'skus', s.newId(`${s.shopPath}/skus`)), { productId: pid, opts: [], price: 0, promoPrice: null, active: true, order: Date.now() })
    }
    commit(b)
    onClose()
  }
  const setLevel = (i, v) => { const l = [...f.levels]; l[i] = v; setF({ ...f, levels: l }) }
  return (
    <Modal title={product ? '編輯商品' : '新增商品'} onClose={onClose}
      footer={<><button onClick={onClose}>取消</button><button className="primary" onClick={save}>儲存</button></>}>
      <label>名稱<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="例：咖啡豆" /></label>
      <label>類別<input list="cats" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} placeholder="例：咖啡豆" /></label>
      <datalist id="cats">{cats.map((c) => <option key={c} value={c} />)}</datalist>
      <label>單位<input value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} placeholder="包、盒、瓶、杯" /></label>
      <label className="check"><input type="checkbox" checked={f.trackStock} onChange={(e) => setF({ ...f, trackStock: e.target.checked })} />計算庫存（現場飲品可取消）</label>
      <fieldset>
        <legend>選項層（最多三層）<Help>{HELP.levels}</Help></legend>
        {levelsChanged && mySkus.length > 0 && <p className="warn">修改選項層會刪除現有的 {mySkus.length} 個組合，儲存後請重新產生組合並填價格。</p>}
        {[0, 1, 2].map((i) => (
          <select key={i} value={f.levels[i] || ''} onChange={(e) => setLevel(i, e.target.value)}>
            <option value="">— 第 {i + 1} 層：不使用 —</option>
            {s.optionLists.filter((l) => l.id !== 'award').map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        ))}
        {!s.optionLists.length && <p className="muted">沒有選項清單，請先到「選項清單」建立，或載入內建範本。</p>}
      </fieldset>
    </Modal>
  )
}

function ProductCard({ p, open, onToggle, move }) {
  const s = useShop()
  const { toast } = useUi()
  const tableRef = useRef(null)
  const [fresh, setFresh] = useState([]) // 剛產生的組合，亮一下
  const [edit, setEdit] = useState(false)
  const skus = s.skus.filter((k) => k.productId === p.id)
  const levels = (p.levels || []).map((id) => s.optionLists.find((l) => l.id === id)).filter(Boolean)
  const [pick, setPick] = useState(() => levels.map(() => []))

  const togglePick = (i, v) => setPick((pk) => {
    const n = pk.map((a) => [...a])
    while (n.length < levels.length) n.push([])
    n[i] = n[i].includes(v) ? n[i].filter((x) => x !== v) : [...n[i], v]
    return n
  })
  const combos = () => {
    let out = [[]]
    for (let i = 0; i < levels.length; i++) {
      const vals = pick[i] || []
      if (!vals.length) return []
      out = out.flatMap((c) => vals.map((v) => [...c, v]))
    }
    return out
  }
  const generate = () => {
    const exists = new Set(skus.map((k) => (k.opts || []).join('|')))
    const b = writeBatch(db)
    let n = 0
    const ids = []
    combos().forEach((c, i) => {
      if (exists.has(c.join('|'))) return
      const id = s.newId(`${s.shopPath}/skus`)
      ids.push(id)
      b.set(doc(db, s.shopPath, 'skus', id), { productId: p.id, opts: c, price: 0, promoPrice: null, active: true, order: Date.now() + i })
      n++
    })
    const skipped = combos().length - n
    setPick(levels.map(() => []))
    if (!n) return toast('勾選的組合都已經有了，請在下方表格填價格與庫存')
    commit(b)
    setFresh(ids)
    toast(`已產生 ${n} 個組合${skipped ? `（${skipped} 個已存在略過）` : ''}，請在下方表格填定價與初始庫存`)
    // 手機上表格在畫面下方，自動捲過去，不然會以為沒反應
    setTimeout(() => tableRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 300)
    setTimeout(() => setFresh([]), 4000)
  }
  const removeProduct = () => {
    if (!confirm(`刪除「${p.name}」與所有組合？已完成的銷售單不受影響。`)) return
    const b = writeBatch(db)
    skus.forEach((k) => b.delete(doc(db, s.shopPath, 'skus', k.id)))
    b.delete(doc(db, s.shopPath, 'products', p.id))
    commit(b)
  }

  return (
    <div className={'card product' + (p.active === false ? ' off' : '')}>
      <div className="row between" onClick={onToggle} style={{ cursor: 'pointer' }}>
        <div className="row gap">{move}<b>{p.name}</b> <span className="muted">｜{p.unit}｜{skus.length} 個組合{p.trackStock === false ? '｜不計庫存' : ''}</span></div>
        <span>{open ? '▲' : '▼'}</span>
      </div>
      {open && (
        <div className="product-body">
          <div className="row gap">
            <button onClick={() => setEdit(true)}>編輯商品</button>
            <button onClick={() => commit(writeBatch(db).set(doc(db, s.shopPath, 'products', p.id), withLog(p, p.active === false), { merge: true }))}>
              {p.active === false ? '啟用' : '停用'}
            </button>
            <button className="danger" onClick={removeProduct}>刪除</button>
          </div>
          {levels.length > 0 && (
            <div className="matrix">
              <h4>產生組合：每一層勾選要的選項<Help>{HELP.combos}</Help></h4>
              {levels.map((l, i) => (
                <div key={l.id} className="chips">
                  <span className="chip-label">{l.name}</span>
                  {l.values.map((v) => (
                    <button key={v} className={'chip' + ((pick[i] || []).includes(v) ? ' on' : '')} onClick={() => togglePick(i, v)}>{v}</button>
                  ))}
                </div>
              ))}
              <button className="primary" disabled={!combos().length} onClick={generate}>產生 {combos().length} 個組合（已存在的會略過）</button>
            </div>
          )}
          {(p.levels || []).includes('pack') && <p className="hint">散包和盒裝共用庫存：在「一盒」那一列按「組成」，選同處理法的「單包」× 每盒包數。之後只要填單包的庫存。</p>}
          <div ref={tableRef} style={{ scrollMarginTop: 70 }}><SkuTable product={p} skus={skus} fresh={fresh} /></div>
        </div>
      )}
      {edit && <ProductForm product={p} onClose={() => setEdit(false)} />}
    </div>
  )
}

function SkuTable({ product, skus, fresh = [] }) {
  const s = useShop()
  const [compFor, setCompFor] = useState(null)
  const setSku = (id, patch) => commit(writeBatch(db).set(doc(db, s.shopPath, 'skus', id), patch, { merge: true }))
  const setInit = (id, v) => s.eventPath && commit(writeBatch(db).set(doc(db, s.eventPath, 'stock', id), { initial: Number(v) || 0 }, { merge: true }))
  const del = (k) => { if (confirm('刪除這個組合？')) commit(writeBatch(db).delete(doc(db, s.shopPath, 'skus', k.id))) }
  const tracked = (id) => { const k = s.skuById[id]; return !!k && s.productById[k.productId]?.trackStock !== false }
  const showStock = product.trackStock !== false
  // 獎項欄：咖啡豆、生豆（或有品種層、已設過獎項）才顯示
  // 還沒建立「獎項」清單的攤位先用內建的
  const awardList = s.optionLists.find((l) => l.id === 'award') || TEMPLATE_LISTS.find((l) => l.key === 'award')
  const showAward = (['咖啡豆', '生豆'].includes(product.category) || (product.levels || []).includes('variety') || skus.some((k) => k.award))
  const levels = (product.levels || []).map((id) => s.optionLists.find((l) => l.id === id))
  const wi = levels.findIndex((l) => l && (l.id === 'weight' || l.id === 'greenWeight' || /重量/.test(l.name || '')))
  const sameLot = (a, b) => (a.opts || []).every((o, i) => i === wi || o === (b.opts || [])[i])
  // 設定獎項：同品種、同處理法（重量以外的選項都相同）的組合一起套用
  const setAward = (k, award) => {
    const b = writeBatch(db)
    skus.filter((x) => x.id === k.id || sameLot(x, k)).forEach((x) => b.set(doc(db, s.shopPath, 'skus', x.id), { award: award || null }, { merge: true }))
    commit(b)
  }
  if (!skus.length) return <p className="muted">還沒有組合。</p>
  return (
    <div className="table-wrap scroll-head">
      <table className="sku-table">
        <thead>
          <tr><th className="sku-sticky">組合</th>{showAward && <th>獎項<Help>{HELP.award}</Help></th>}<th>定價</th><th>活動價<Help>{HELP.promoPrice}</Help></th>{showStock && <><th>初始庫存<Help>{HELP.initStock}</Help></th><th>目前</th></>}<th>組成<Help>{HELP.components}</Help></th><th>啟用</th><th></th></tr>
        </thead>
        <SortGroup as="tbody" items={skus} onDrop={(a, b) => reorderTo(s.shopPath, 'skus', skus, a, b)}>
          {(k, i, grip) => {
            const comps = k.components || []
            const canMake = comps.length ? componentAvail(comps, (id) => (tracked(id) ? s.stock[id] ?? 0 : Infinity)) : null
            return (
              <tr key={k.id} data-sort className={(k.active === false ? 'off' : '') + (fresh.includes(k.id) ? ' fresh' : '')}>
                <td className="sku-sticky">
                  <div className="sku-name">{grip}<span className="sku-opts">{k.award && <em className="award-tag">{k.award}</em>}{(k.opts || []).length ? k.opts.map((o, j) => <span key={j}>{o}</span>) : <span>{product.name}</span>}</span></div>
                </td>
                {showAward && (
                  <td>
                    <select className="award-select" value={k.award || ''} onChange={(e) => setAward(k, e.target.value)}>
                      <option value="">—</option>
                      {[...new Set([...(awardList.values || []), ...(k.award ? [k.award] : [])])].map((v) => <option key={v} value={v}>{v}</option>)}
                    </select>
                  </td>
                )}
                <td><NumCell value={k.price} onSave={(v) => setSku(k.id, { price: Number(v) || 0 })} /></td>
                <td><NumCell value={k.promoPrice ?? ''} placeholder="無" onSave={(v) => setSku(k.id, { promoPrice: v === '' ? null : Number(v) })} /></td>
                {showStock && (comps.length ? (
                  <>
                    <td className="muted small">扣組成的庫存</td>
                    <td className={canMake <= 0 ? 'neg' : ''}>{canMake === Infinity ? '—' : `可組 ${canMake}`}</td>
                  </>
                ) : (
                  <>
                    <td><NumCell value={s.eventId ? (s.stockInit[k.id]?.initial ?? '') : ''} onSave={(v) => setInit(k.id, v)} disabled={!s.eventId} /></td>
                    <td className={(s.stock[k.id] ?? 0) <= 0 ? 'neg' : ''}>{s.stock[k.id] ?? 0}</td>
                  </>
                ))}
                <td>
                  <button className="small-btn" onClick={() => setCompFor(k)}>
                    {comps.length ? comps.map((c) => `${s.labelOf(c.skuId).split('・').slice(-2).join('・')}×${c.qty}`).join('＋') : '設定'}
                  </button>
                </td>
                <td><Switch checked={k.active !== false} onChange={(v) => setSku(k.id, withLog(k, v))} /></td>
                <td><button className="icon" onClick={() => del(k)} aria-label="刪除"><Icon name="trash" size={20} /></button></td>
              </tr>
            )
          }}
        </SortGroup>
      </table>
      {compFor && <ComponentsModal sku={compFor} product={product} onClose={() => setCompFor(null)}
        onSave={(components) => { setSku(compFor.id, { components }); setCompFor(null) }} />}
    </div>
  )
}

export function Switch({ checked, onChange, label }) {
  return (
    <label className="switch" title={label}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span aria-hidden="true" />
      {label && <em>{label}</em>}
    </label>
  )
}

// 組成：套裝（A+B+C）或盒裝（＝單包×10），賣出時扣組成的庫存
function ComponentsModal({ sku, product, onClose, onSave }) {
  const s = useShop()
  const [rows, setRows] = useState(() => (sku.components || []).map((c) => ({ ...c })))
  const options = s.skus.filter((k) => k.id !== sku.id && !(k.components || []).length)
    .map((k) => ({ k, label: s.labelOf(k.id) }))
  const sum = rows.reduce((a, r) => a + (Number(s.skuById[r.skuId]?.price) || 0) * (Number(r.qty) || 0), 0)
  const valid = rows.filter((r) => r.skuId && Number(r.qty) > 0)
  return (
    <Modal title={`組成：${s.labelOf(sku.id)}`} wide onClose={onClose}
      footer={<>
        {(sku.components || []).length > 0 && <button className="danger-outline" onClick={() => onSave([])}>取消組成（改回自己的庫存）</button>}
        <button onClick={onClose}>取消</button>
        <button className="primary" onClick={() => onSave(valid.map((r) => ({ skuId: r.skuId, qty: Number(r.qty) })))}>儲存</button>
      </>}>
      <p className="muted small">賣出這個品項時，改扣下面這些品項的庫存。例：套裝＝A×1＋B×1＋C×1；濾掛一盒＝濾掛單包×10（散包與盒裝共用庫存）。</p>
      {rows.map((r, i) => (
        <div key={i} className="comp-row">
          <select value={r.skuId || ''} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, skuId: e.target.value } : x)))}>
            <option value="">— 選擇品項 —</option>
            {options.map(({ k, label }) => <option key={k.id} value={k.id}>{label}</option>)}
          </select>
          <span>×</span>
          <input className="num" inputMode="numeric" value={r.qty} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, qty: e.target.value.replace(/[^\d]/g, '') } : x)))} />
          <button className="icon" onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label="移除"><Icon name="close" size={18} /></button>
        </div>
      ))}
      <button onClick={() => setRows([...rows, { skuId: '', qty: 1 }])}><Icon name="plus" size={18} />加一項</button>
      {valid.length > 0 && (
        <p className="muted">內含品項定價合計 {fmt(sum)}{Number(sku.price) > 0 && sum > Number(sku.price) ? `，套裝價 ${fmt(sku.price)}，客人省 ${fmt(sum - sku.price)}` : ''}</p>
      )}
    </Modal>
  )
}

function NumCell({ value, onSave, placeholder, disabled }) {
  const v0 = value
  const [v, setV] = useState(null)
  const shown = v === null ? v0 : v
  return (
    <input className="num" inputMode="numeric" value={shown ?? ''} placeholder={placeholder} disabled={disabled}
      onChange={(e) => setV(e.target.value.replace(/[^\d]/g, ''))}
      onBlur={() => { if (v !== null && String(v) !== String(v0 ?? '')) onSave(v); setV(null) }}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
  )
}

// ---------------- 選項清單 ----------------
function ListsTab() {
  const s = useShop()
  const [newName, setNewName] = useState('')
  const addList = () => {
    if (!newName.trim()) return
    commit(writeBatch(db).set(doc(db, s.shopPath, 'optionLists', s.newId(`${s.shopPath}/optionLists`)), { name: newName.trim(), values: [], disabled: [], order: Date.now() }))
    setNewName('')
  }
  return (
    <div>
      <p className="muted">品種、處理法、重量等選項。按住選項左右拖曳換順序；拖到右邊垃圾桶就刪除（已建好的組合不受影響，之後需要再新增即可；載入內建範本也不會再補回來）。</p>
      {s.optionLists.map((l) => <ListCard key={l.id} l={l} />)}
      {!s.optionLists.some((l) => l.id === 'award') && (
        <div className="card">
          <b>獎項</b> <span className="muted small">咖啡豆、生豆組合表的「獎項」欄用（內建頭等獎、金質獎、銀質獎、優選）</span>
          <p><button onClick={() => { const t = TEMPLATE_LISTS.find((l) => l.key === 'award'); commit(writeBatch(db).set(doc(db, s.shopPath, 'optionLists', 'award'), { name: t.name, values: t.values, removed: [], order: Date.now() })) }}>建立獎項清單</button></p>
        </div>
      )}
      <div className="row gap">
        <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="新的選項清單名稱，例：烘焙度" />
        <button onClick={addList}>＋ 新增清單</button>
      </div>
    </div>
  )
}

function ListCard({ l }) {
  const s = useShop()
  const ui = useUi()
  const [v, setV] = useState('')
  const save = (patch) => commit(writeBatch(db).set(doc(db, s.shopPath, 'optionLists', l.id), patch, { merge: true }))
  const add = () => {
    const x = v.trim()
    if (!x || l.values.includes(x)) return
    save({ values: [...l.values, x], removed: removed.filter((r) => r !== x) }); setV('')
  }
  const removed = l.removed || []
  const move = (from, to) => {
    const next = [...l.values]
    const [x] = next.splice(from, 1)
    next.splice(to, 0, x)
    save({ values: next })
  }
  const trash = (i) => {
    const x = l.values[i]
    save({ values: l.values.filter((_, k) => k !== i), disabled: [], removed: [...removed.filter((r) => r !== x), x] })
    ui.toast(`已刪除「${x}」`, { ms: 6000, action: { label: '復原', onClick: () => {
      const vals = l.values.includes(x) ? l.values : [...l.values.slice(0, i), x, ...l.values.slice(i)]
      save({ values: vals, removed: removed.filter((r) => r !== x) })
    } } })
  }
  return (
    <div className="card">
      <b>{l.name}</b>
      <ChipSorter items={l.values} onMove={move} onTrash={trash} />
      <div className="row gap">
        <input value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} placeholder={`新增${l.name}`} />
        <button onClick={add}>新增</button>
      </div>
    </div>
  )
}

// ---------------- 展覽場次 ----------------
function EventsTab() {
  const s = useShop()
  const { toast } = useUi()
  const [f, setF] = useState({ name: '', start: '', end: '', hours: { ...DEFAULT_HOURS, days: {} } })
  const [share, setShare] = useState(true)
  const [dup, setDup] = useState(null) // 清單上已有同名同開始日的展覽
  const [clearAsk, setClearAsk] = useState(null)
  // 展覽清單（所有攤商共用：只有名稱、日期、營業時間）
  const [expos, setExpos] = useState(null)
  const loadExpos = () => getDocs(collection(db, 'expos'))
    .then((snap) => setExpos(snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.start || '').localeCompare(b.start || ''))))
    .catch(() => setExpos([]))
  useEffect(() => { loadExpos() }, [])
  const usedExpo = new Set(s.events.map((e) => e.expoId).filter(Boolean))
  const openExpos = (expos || []).filter((x) => x.end >= today() && !usedExpo.has(x.id))
  const canEditExpo = (x) => x && (x.createdBy === s.user?.uid || s.isAdmin)

  const addEvent = (data) => {
    const id = s.newId(`${s.shopPath}/events`)
    const b = writeBatch(db)
    b.set(doc(db, s.shopPath, 'events', id), { ...data, createdAt: Date.now() })
    b.set(doc(db, s.shopPath), { currentEventId: id }, { merge: true })
    s.viewEvent(null) // 新場次＝目前場次，這台也回到目前場次
    return b
  }
  const useExpo = (x) => {
    commit(addEvent({ name: x.name, start: x.start, end: x.end, hours: x.hours || { ...DEFAULT_HOURS, days: {} }, expoId: x.id }))
    setDup(null)
    toast(`已用展覽清單建立「${x.name}」並設為目前場次`)
  }
  const create = (force) => {
    const name = f.name.trim()
    if (!name || !f.start || !f.end || f.end < f.start) return toast('請填寫名稱與正確日期', { kind: 'error' })
    const same = (expos || []).find((x) => x.name.trim() === name && x.start === f.start)
    if (same && !force) return setDup(same)
    const shareIt = share && !same
    const eid = shareIt ? s.newId('expos') : null
    // 自己的場次也記住來源（expoId），總覽才能把同一個展覽的攤位放在一起
    const b = addEvent({ ...f, name, ...(eid ? { expoId: eid } : {}) })
    commit(b)
    // 展覽清單分開寫：就算安全規則還沒發布、分享失敗，自己的場次也會建好
    if (eid) commit(writeBatch(db).set(doc(db, 'expos', eid), { name, start: f.start, end: f.end, hours: f.hours, createdBy: s.user.uid, createdAt: Date.now() }))
    if (eid) setTimeout(loadExpos, 800)
    setDup(null)
    setF({ name: '', start: '', end: '', hours: { ...DEFAULT_HOURS, days: {} } })
    toast(shareIt ? '已建立並分享到展覽清單' : '已建立並設為目前場次')
  }
  const shareEvent = (e) => {
    const eid = s.newId('expos')
    writeBatch(db).set(doc(db, 'expos', eid), { name: e.name, start: e.start, end: e.end, hours: e.hours || { ...DEFAULT_HOURS, days: {} }, createdBy: s.user.uid, createdAt: Date.now() })
      .commit()
      .then(() => commit(writeBatch(db).set(doc(db, s.shopPath, 'events', e.id), { expoId: eid }, { merge: true })))
      .catch((x) => toast('分享失敗：' + (x.code === 'permission-denied' ? '安全規則還沒更新' : x.message), { kind: 'error' }))
    toast('已分享到展覽清單')
    setTimeout(loadExpos, 800)
  }
  const pushExpo = (e) => {
    const x = (expos || []).find((y) => y.id === e.expoId)
    if (!canEditExpo(x)) return
    commit(writeBatch(db).set(doc(db, 'expos', x.id), { name: e.name, start: e.start, end: e.end, hours: e.hours || x.hours }, { merge: true }))
    toast('展覽清單已更新（已使用的攤商不會自動改，請各自調整）')
    setTimeout(loadExpos, 800)
  }
  const removeExpo = (x) => {
    commit(writeBatch(db).delete(doc(db, 'expos', x.id)))
    toast(`已從展覽清單移除「${x.name}」（各攤已建立的場次不受影響）`)
    setTimeout(loadExpos, 800)
  }

  // 清除測試資料：只刪目前場次「開始日期之前」的單據、收件資料、庫存調整、現金調整（零錢點算保留）
  const testData = (e) => {
    if (e.id !== s.eventId || !e.start) return null
    const before = (ts) => ts && dayOf(ts) < e.start
    const orders = s.orders.filter((o) => before(o.ts))
    const ids = new Set(orders.map((o) => o.id))
    return {
      orders,
      shipping: Object.keys(s.shipping || {}).filter((id) => ids.has(id) || before(s.shipping[id]?.ts)),
      adjustments: s.adjustments.filter((a) => before(a.ts)),
      // 零錢點算的數量保留（開店零用金常在開展前一晚就點好），只刪現金調整
      cashCounts: [],
      cashMoves: s.cashMoves.filter((m) => (m.day ? m.day < e.start : before(m.ts))),
      payChecks: Object.entries(s.payChecks || {}).filter(([, c]) => c.day < e.start).map(([id]) => id)
    }
  }
  const clearTest = async (e) => {
    const t = testData(e)
    if (!t) return
    const refs = [
      ...t.orders.map((o) => doc(db, s.eventPath, 'orders', o.id)),
      ...t.shipping.map((id) => doc(db, s.eventPath, 'shipping', id)),
      ...t.adjustments.map((a) => doc(db, s.eventPath, 'adjustments', a.id)),
      ...t.cashCounts.map((id) => doc(db, s.eventPath, 'cashCounts', id)),
      ...t.cashMoves.map((m) => doc(db, s.eventPath, 'cashMoves', m.id)),
      ...t.payChecks.map((id) => doc(db, s.eventPath, 'payChecks', id))
    ]
    for (let i = 0; i < refs.length; i += 400) {
      const b = writeBatch(db)
      refs.slice(i, i + 400).forEach((r) => b.delete(r))
      await commit(b)
    }
    // 記下清除時間：每台裝置的客人編號會回到客人1
    commit(writeBatch(db).set(doc(db, s.shopPath, 'events', e.id), { testClearedAt: Date.now() }, { merge: true }))
    setClearAsk(null)
    toast(`已清除 ${refs.length} 筆測試資料，庫存回到初始數量，客人編號從 1 開始`)
  }
  const setCurrent = (id) => commit(writeBatch(db).set(doc(db, s.shopPath), { currentEventId: id }, { merge: true }))
  const saveEv = (e, patch) => commit(writeBatch(db).set(doc(db, s.shopPath, 'events', e.id), patch, { merge: true }))

  const wipe = async (e) => {
    const word = prompt(`將永久刪除「${e.name}」的所有資料（銷售、庫存、零錢、收件資料、耗材）。\n請先下載 Excel。\n確定刪除請輸入：刪除`)
    if (word !== '刪除') return
    const subs = ['orders', 'stock', 'adjustments', 'cashCounts', 'cashMoves', 'shipping', 'supplies', 'payChecks']
    let n = 0
    for (const c of subs) {
      const snap = await getDocs(collection(db, s.shopPath, 'events', e.id, c))
      for (let i = 0; i < snap.docs.length; i += 400) {
        const b = writeBatch(db)
        snap.docs.slice(i, i + 400).forEach((d) => { b.delete(d.ref); n++ })
        await b.commit()
      }
    }
    const b = writeBatch(db)
    b.delete(doc(db, s.shopPath, 'events', e.id))
    if (s.currentEventId === e.id) b.set(doc(db, s.shopPath), { currentEventId: null }, { merge: true })
    await b.commit()
    if (s.viewing && s.eventId === e.id) s.viewEvent(null)
    toast(`已刪除 ${n} 筆資料`)
  }

  return (
    <div>
      {s.events.map((e) => {
        const del = s.deleteAfterOf(e)
        const expired = del && today() >= del
        return (
          <div key={e.id} className={'card' + (e.id === s.currentEventId ? ' current' : '')}>
            <div className="row between wrap">
              <b>{e.name}{e.id === s.currentEventId && <span className="badge">目前場次</span>}{s.viewing && e.id === s.eventId && <span className="badge orange">這台查看中</span>}</b>
              {e.id !== s.currentEventId && (
                <span className="row gap">
                  {e.id !== s.eventId && <button onClick={() => s.viewEvent(e.id)}>只在這台查看</button>}
                  <button onClick={() => { setCurrent(e.id); s.viewEvent(null) }}>設為目前場次</button>
                </span>
              )}
            </div>
            <div className="row gap">
              <label>開始<input type="date" value={e.start} onChange={(x) => saveEv(e, { start: x.target.value })} /></label>
              <label>結束<input type="date" value={e.end} onChange={(x) => saveEv(e, { end: x.target.value })} /></label>
            </div>
            <HoursEditor value={e.hours} start={e.start} end={e.end} onChange={(hours) => saveEv(e, { hours })} />
            {del ? (
              <p className={expired ? 'warn' : 'muted'}>
                資料保留至 {del}（展覽結束後 14 天）{expired && '：已到期，請下載 Excel 後刪除'}
              </p>
            ) : <p className="muted">系統管理者帳號：資料永久保留，不會被清除</p>}
            {(() => {
              const x = e.expoId && (expos || []).find((y) => y.id === e.expoId)
              if (!e.expoId && expos && e.end >= today()) {
                const same = expos.find((y) => y.name.trim() === (e.name || '').trim() && y.start === e.start)
                return (
                  <p className="row gap wrap small">
                    <span className="muted">{same ? '展覽清單上已有同名同日期的展覽。' : '其他攤商也要參加這個展覽？'}</span>
                    {same
                      ? <button className="small-btn" onClick={() => saveEv(e, { expoId: same.id })}>連結到清單上的展覽</button>
                      : <button className="small-btn" onClick={() => shareEvent(e)}>分享到展覽清單</button>}
                  </p>
                )
              }
              return x && canEditExpo(x) && (
                <p className="row gap wrap small">
                  <span className="muted">這個場次已分享到展覽清單。</span>
                  <button className="small-btn" onClick={() => pushExpo(e)}>把目前名稱、日期、營業時間更新到清單</button>
                </p>
              )
            })()}
            {!s.isAdmin && <button className="danger" onClick={() => wipe(e)}>刪除此場次資料</button>}
          </div>
        )
      })}
      {s.event && (() => {
        const e = s.event
        const t = testData(e)
        const n = t ? t.orders.length + t.shipping.length + t.adjustments.length + t.cashCounts.length + t.cashMoves.length : 0
        return t && (
          <div className="card test-clear-card">
            <h4>清除測試資料<Help>{HELP.clearTest}</Help></h4>
            <p className="muted">目前場次「{e.name}」開始日期（{e.start}）之前：{n ? `${t.orders.length} 筆單據、${t.adjustments.length} 筆庫存調整、${t.cashMoves.length} 筆現金調整。` : '沒有資料。'}清除後庫存回到初始數量。</p>
            <button className="danger" disabled={!n} onClick={() => setClearAsk(e)}>清除開始日之前的測試資料</button>
          </div>
        )
      })()}
      <NotesHistory />
      <div className="card">
        <h4>從展覽清單建立<Help>{HELP.expos}</Help></h4>
        {expos === null ? <p className="muted">讀取中…</p> : !openExpos.length ? (
          <p className="muted">清單上目前沒有可用的展覽。自己建立新場次時勾選「分享到展覽清單」，其他攤商就能直接使用。</p>
        ) : (
          <div className="expo-list">
            {openExpos.map((x) => (
              <div key={x.id} className="expo-row">
                <div>
                  <b>{x.name}</b>
                  <div className="muted small">{x.start}～{x.end}　{x.hours?.open || DEFAULT_HOURS.open}–{x.hours?.close || DEFAULT_HOURS.close}{Object.values(x.hours?.days || {}).some(Boolean) ? '（部分日期不同）' : ''}</div>
                </div>
                <div className="row gap">
                  {canEditExpo(x) && <button className="small-btn" onClick={() => removeExpo(x)}>從清單移除</button>}
                  <button className="primary" onClick={() => useExpo(x)}>使用</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="card">
        <h4>建立新場次<Help>{HELP.events}</Help></h4>
        <label>名稱<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
        <div className="row gap">
          <label>開始<input type="date" value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} /></label>
          <label>結束<input type="date" value={f.end} onChange={(e) => setF({ ...f, end: e.target.value })} /></label>
        </div>
        <HoursEditor value={f.hours} start={f.start} end={f.end} onChange={(hours) => setF({ ...f, hours })} />
        <label className="check"><input type="checkbox" checked={share} onChange={(e) => setShare(e.target.checked)} /> 分享到展覽清單，讓其他攤商直接使用（只分享名稱、日期、營業時間）</label>
        <button className="primary" onClick={() => create(false)}>建立</button>
      </div>
      {dup && (
        <Modal title="清單上已經有了" onClose={() => setDup(null)}
          footer={<><button onClick={() => create(true)}>仍然自己建立</button><button className="primary" onClick={() => useExpo(dup)}>直接使用</button></>}>
          <p className="big-text">展覽清單上已經有「{dup.name}」（{dup.start}～{dup.end}），要直接使用嗎？</p>
          <p className="muted">直接使用會複製名稱、日期與營業時間到你的攤位，之後可以自己改。</p>
        </Modal>
      )}
      {clearAsk && <ClearTestModal e={clearAsk} onClose={() => setClearAsk(null)} onOk={() => clearTest(clearAsk)} />}
    </div>
  )
}

function ClearTestModal({ e, onClose, onOk }) {
  const [w, setW] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <Modal title="清除測試資料" onClose={onClose}
      footer={<><button onClick={onClose}>取消</button><button className="danger" disabled={w !== '刪除' || busy} onClick={() => { setBusy(true); onOk() }}>{busy ? '清除中…' : '清除'}</button></>}>
      <p>將永久刪除「{e.name}」開始日期（{e.start}）<b>之前</b>的銷售單、預購收件資料、庫存調整與現金調整。</p>
      <p className="muted">初始庫存、商品、價格、營業時間、耗材準備數量、零錢點算的數量都保留；開始日當天以後的資料不會刪。刪完庫存回到初始數量，報表也不再計算測試單，每台裝置的客人編號回到客人1（還沒結帳、有品項的卡片保留）。</p>
      <label>確定請輸入「刪除」<input value={w} onChange={(x) => setW(x.target.value)} placeholder="刪除" /></label>
    </Modal>
  )
}

// 營業時間：填一組自動套用到每一天，哪天不同再另外改
function HoursEditor({ value, start, end, onChange }) {
  const v = { open: value?.open || DEFAULT_HOURS.open, close: value?.close || DEFAULT_HOURS.close, days: value?.days || {} }
  const days = daysBetween(start, end)
  const setBase = (patch) => onChange({ ...v, ...patch })
  const setDay = (d, patch) => {
    const cur = { open: v.days[d]?.open || v.open, close: v.days[d]?.close || v.close, ...patch }
    const days2 = { ...v.days }
    // 用 null 表示「同上方時間」（合併寫入時刪除鍵不會生效）
    days2[d] = cur.open === v.open && cur.close === v.close ? null : cur
    onChange({ ...v, days: days2 })
  }
  return (
    <div className="hours-box">
      <h4 style={{ margin: '10px 0 4px' }}>營業時間<Help>{HELP.hours}</Help></h4>
      <div className="row gap">
        <label>開門<input type="time" value={v.open} onChange={(x) => x.target.value && setBase({ open: x.target.value })} /></label>
        <label>收攤<input type="time" value={v.close} onChange={(x) => x.target.value && setBase({ close: x.target.value })} /></label>
      </div>
      {days.length > 1 && (
        <div className="hours-grid">
          {days.map((d) => {
            const o = v.days[d]
            return [
              <span key={d + 'd'}>{d.slice(5).replace('-', '/')}</span>,
              <input key={d + 'o'} type="time" aria-label={`${d} 開門`} value={o?.open || v.open} onChange={(x) => x.target.value && setDay(d, { open: x.target.value })} />,
              <input key={d + 'c'} type="time" aria-label={`${d} 收攤`} value={o?.close || v.close} onChange={(x) => x.target.value && setDay(d, { close: x.target.value })} />,
              o ? <button key={d + 'r'} className="small-btn" onClick={() => setDay(d, { open: v.open, close: v.close })}>同上</button> : <span key={d + 'r'} className="muted">同上方時間</span>
            ]
          })}
        </div>
      )}
    </div>
  )
}

// ---------------- 庫存調整 ----------------
export function SkuPicker({ value, onChange, onlyStock = true }) {
  const s = useShop()
  const [q, setQ] = useState('')
  const list = s.skus
    .filter((k) => !onlyStock || s.productById[k.productId]?.trackStock !== false)
    .map((k) => ({ k, label: skuLabel(k, s.productById[k.productId]) }))
    .filter((x) => !q || x.label.toLowerCase().includes(q.toLowerCase()))
  return (
    <div>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="搜尋品項" />
      <select size={6} value={value || ''} onChange={(e) => onChange(e.target.value)} className="picker">
        {list.map(({ k, label }) => <option key={k.id} value={k.id}>{label}（庫存 {s.stock[k.id] ?? 0}）</option>)}
      </select>
    </div>
  )
}

function AdjustTab() {
  const s = useShop()
  const { toast } = useUi()
  const [skuId, setSkuId] = useState('')
  const [delta, setDelta] = useState('')
  const [reason, setReason] = useState(ADJUST_REASONS[0])
  const [note, setNote] = useState('')
  if (!s.eventId) return <div className="warn">請先建立展覽場次。</div>
  const save = () => {
    const d = Number(delta)
    if (!skuId || !d) return toast('請選品項並輸入數量（可為負數）', { kind: 'error' })
    const now = Date.now()
    commit(writeBatch(db).set(doc(db, s.eventPath, 'adjustments', s.newId(`${s.eventPath}/adjustments`)),
      { skuId, name: s.labelOf(skuId), delta: d, reason, note, ts: now, day: dayOf(now), device: deviceId }))
    toast(`已調整 ${s.labelOf(skuId)} ${d > 0 ? '+' : ''}${d}`)
    setDelta(''); setNote('')
  }
  return (
    <div className="grid2">
      <div className="card">
        <h4>新增庫存調整（註銷）<Help>{HELP.adjust}</Help></h4>
        <SkuPicker value={skuId} onChange={setSkuId} />
        <label>差異數量（少了請輸入負數，例如 -2）
          <input inputMode="numeric" value={delta} onChange={(e) => setDelta(e.target.value.replace(/[^\d-]/g, ''))} />
        </label>
        <label>原因<select value={reason} onChange={(e) => setReason(e.target.value)}>{ADJUST_REASONS.map((r) => <option key={r}>{r}</option>)}</select></label>
        <label>備註<input value={note} onChange={(e) => setNote(e.target.value)} /></label>
        <button className="primary" onClick={save}>送出調整</button>
      </div>
      <div className="card">
        <h4>調整紀錄</h4>
        {s.adjustments.map((a) => (
          <div key={a.id} className="line">
            <span>{a.day.slice(5)} {timeOf(a.ts)}</span>
            <span>{a.name}</span>
            <b className={a.delta < 0 ? 'neg' : 'pos'}>{a.delta > 0 ? '+' : ''}{a.delta}</b>
            <span className="muted">{a.reason}{a.note ? '・' + a.note : ''}</span>
          </div>
        ))}
        {!s.adjustments.length && <p className="muted">沒有紀錄</p>}
      </div>
    </div>
  )
}

// ---------------- 功能設定 ----------------
function SettingsTab() {
  const s = useShop()
  const { toast } = useUi()
  const st = s.settings
  const [name, setName] = useState(s.shop?.name || '')
  const T = ({ k, children }) => (
    <div className="setting-row"><span>{children}{HELP[k] && <Help>{HELP[k]}</Help>}</span><Switch checked={!!st[k]} onChange={(v) => s.saveSettings({ [k]: v })} /></div>
  )
  const payTypes = st.prePayTypes || {}
  return (
    <div className="card settings">
      <label><span>攤位名稱 <span className="req">*</span></span>
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={30} className={!name.trim() ? 'need' : ''}
          onBlur={() => { if (!name.trim()) { setName(s.shop?.name || ''); toast('攤位名稱不能空白'); return } commit(writeBatch(db).set(doc(db, s.shopPath), { name: name.trim() }, { merge: true })) }} />
      </label>

      <h4>攤位 Logo<Help>{HELP.logo}</Help></h4>
      <LogoUpload logo={s.shop?.logo} onSave={(logo) => commit(writeBatch(db).set(doc(db, s.shopPath), { logo }, { merge: true }))} />
      <h4>畫面上方顏色<Help>{HELP.theme}</Help></h4>
      <div className="theme-row">
        {THEME_PRESETS.map((x) => (
          <button key={x.color} className={'theme-swatch' + ((st.themeColor || '#183d2e').toLowerCase() === x.color.toLowerCase() ? ' on' : '')}
            onClick={() => s.saveSettings({ themeColor: x.color })}>
            <i style={{ background: x.color }} />{x.name}
          </button>
        ))}
        <label className="theme-custom check">
          <input type="color" defaultValue={st.themeColor || '#183d2e'} key={st.themeColor}
            onChange={(e) => { const v = e.target.value; clearTimeout(window.__themeT); window.__themeT = setTimeout(() => s.saveSettings({ themeColor: v }), 400) }} />自己調
        </label>
      </div>
      <div className="theme-preview" style={{ background: st.themeColor || '#183d2e', color: textOn(st.themeColor || '#183d2e') }}>{s.shop?.name || '我的攤位'}　預覽</div>

      <h4>功能開關</h4>
      <T k="cashCount">零錢數量管理（開店、收攤點各面額數量）</T>
      <T k="payTransfer">付款方式：轉帳（結帳可選，可填帳號後五碼）</T>
      <T k="payCard">付款方式：刷卡（只做標記，不串接刷卡機）</T>
      <T k="coin1">1 元面額</T>
      <T k="giftEnabled">贈與單</T>
      <T k="brewEnabled">沖泡耗用單</T>
      <T k="preorderEnabled">預購&amp;宅配</T>
      <T k="showWaiting">收銀畫面顯示「未開賣」品項（灰色按鈕，點一下即可開賣）</T>
      <T k="voiceEnabled">語音點單（收銀畫面出現「語音點單」按鈕；點選按鈕永遠可用）</T>

      <h4>預購付款方式（至少一種）<Help>{HELP.prePay}</Help></h4>
      {Object.entries(PAY_TYPE_LABEL).map(([k, label]) => (
        <label key={k} className="check">
          <input type="checkbox" checked={!!payTypes[k]}
            onChange={(e) => {
              const next = { ...payTypes, [k]: e.target.checked }
              if (!Object.values(next).some(Boolean)) return
              s.saveSettings({ prePayTypes: next })
            }} />{label}
        </label>
      ))}

      <h4>滿額活動<Help>{HELP.promos}</Help></h4>
      <PromoEditor promos={st.promos || []} onSave={(promos) => s.saveSettings({ promos })} />

      <h4>滿額免運門檻<Help>{HELP.freeShip}</Help></h4>
      <label>商品合計達此金額時運費自動帶 0（0 = 不設定）
        <input className="num" inputMode="numeric" defaultValue={st.freeShipThreshold || 0}
          onBlur={(e) => s.saveSettings({ freeShipThreshold: Number(e.target.value) || 0 })} />
      </label>

      <h4>低庫存通知門檻<Help>{HELP.lowStock}</Help></h4>
      <div className="row gap">
        {[5, 3, 1].map((t) => (
          <label key={t} className="check">
            <input type="checkbox" checked={!!st.lowStock?.[t]} onChange={(e) => s.saveSettings({ lowStock: { ...st.lowStock, [t]: e.target.checked } })} />剩 {t} 包
          </label>
        ))}
      </div>

      <h4>語音別名<Help>{HELP.aliases}</Help></h4>
      <p className="muted small">客人或你習慣的說法，每行一筆「說法=系統名稱」。內建已有：半磅=1/2磅、四分之一磅=1/4磅、藝妓=藝伎、日晒=日曬、金軒=金萱 等。</p>
      <textarea rows={5} defaultValue={aliasesToText(st.aliases || {})} placeholder={'招牌豆=SL-34\n紅玉=紅茶'}
        onBlur={(e) => s.saveSettings({ aliases: textToAliases(e.target.value) })} />
    </div>
  )
}

// ---------------- 資料下載 ----------------
function DataTab() {
  const s = useShop()
  const { toast } = useUi()
  const del = s.deleteAfterOf(s.event)
  const preOf = preIndex(s.orders)
  const pending = s.orders.filter((o) => o.status !== 'void' && o.pre && !preOf(o).cancelled && !o.pre.shipped).length
  const [sheet, setSheet] = useState(false)
  const logout = () => {
    if (!navigator.onLine && !confirm('目前離線中！離線登出後無法再登入，也無法結帳。確定要登出？')) return
    if (s.pendingCount > 0 && !confirm(`還有 ${s.pendingCount} 筆資料尚未上傳，登出會遺失這些資料。確定要登出？`)) return
    signOut(auth)
  }
  return (
    <div className="card">
      <h4>下載 Excel</h4>
      {s.event ? (
        <>
          <p>場次：{s.event.name}（{s.event.start} ～ {s.event.end}）</p>
          <p className="muted">{del ? `資料保留至 ${del}，請於期限內下載。` : '系統管理者帳號：資料永久保留。'}</p>
          <p className={s.event.downloadedAt ? 'pos small' : 'muted small'}>{s.event.downloadedAt ? `✓ 上次下載：${new Date(s.event.downloadedAt).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', hour12: false })}（下載後浩子那邊會顯示已備份）` : '這個場次還沒下載過 Excel'}</p>
          <p className="muted small">電腦用 Chrome／Edge 會跳出視窗讓你選存放的資料夾；其他瀏覽器會存到「下載」資料夾。</p>
          {pending > 0 && <p className="warn">還有 {pending} 筆預購未出貨，收件資料在「預購單」工作表。</p>}
          <button className="primary" onClick={() => exportEventExcel(s).then((ok) => ok && toast('已下載')).catch((e) => toast('下載失敗：' + e.message, { kind: 'error' }))}>
            下載 Excel（.xlsx）
          </button>
          <hr />
          <h4>上傳 Google 雲端</h4>
          <DriveBackup />
        </>
      ) : <p className="muted">尚未選擇場次</p>}
      <hr />
      <h4>價目表</h4>
      <p className="muted small">列出所有上架中的品項與價格。建議展前下載一份或印出來，萬一系統出狀況，照價目表手寫也能繼續賣。</p>
      <div className="row gap">
        <button className="primary" onClick={() => exportPriceList(s).then((ok) => ok && toast('已下載價目表')).catch((e) => toast('下載失敗：' + e.message, { kind: 'error' }))}>下載價目表（.xlsx）</button>
        <button onClick={() => setSheet(true)}>預覽／列印價目表</button>
      </div>
      <hr />
      <p className="muted">登入帳號：{s.user?.email}</p>
      <p className="muted small">帳號 ID：<code>{s.user?.uid}</code>{s.isAdmin && <span className="badge">系統管理者</span>}</p>
      {s.pendingCount > 0 && <p className="warn">這台裝置還有 {s.pendingCount} 筆資料尚未上傳。現在登出，這些資料會遺失！</p>}
      <button onClick={logout}>登出</button>
      {sheet && <PriceSheet onClose={() => setSheet(false)} />}
    </div>
  )
}

// 價目表預覽：按「列印」可印出或在 iPad 上存成 PDF
function PriceSheet({ onClose }) {
  const s = useShop()
  const rows = priceListRows(s)
  const hasPromo = rows.some((r) => r.活動價 !== '')
  let last = null
  return (
    <Modal title="價目表" onClose={onClose} wide>
      <div className="print-area price-sheet">
        <h2>{s.shop?.name || '我的攤位'}　價目表</h2>
        <p className="muted small">{new Date().toLocaleDateString('zh-TW')} 製表{s.event ? '・' + s.event.name : ''}</p>
        <table className="table">
          <thead><tr><th>品項</th><th>規格</th><th className="r">定價</th>{hasPromo && <th className="r">活動價</th>}</tr></thead>
          <tbody>
            {rows.map((r, i) => {
              const head = r.類別 !== last ? (last = r.類別, <tr key={'c' + i} className="cat-row"><td colSpan={hasPromo ? 4 : 3}>{r.類別}</td></tr>) : null
              return [head, (
                <tr key={i}><td>{r.品項}</td><td>{r.規格 || '—'}</td><td className="r num">{fmt(r.定價)}{r.單位 ? ' /' + r.單位 : ''}</td>{hasPromo && <td className="r num">{r.活動價 !== '' ? fmt(r.活動價) : ''}</td>}</tr>
              )]
            })}
          </tbody>
        </table>
        {!rows.length && <p className="muted">尚無上架品項</p>}
      </div>
      <div className="row gap no-print">
        <button className="primary" onClick={() => window.print()}>列印／存成 PDF</button>
        <button onClick={onClose}>關閉</button>
      </div>
    </Modal>
  )
}


// ---------------- 版本 ----------------
function VersionTab() {
  return (
    <div className="card changelog">
      <p>目前版本 <b className="num">v{VERSION}</b>。iPad 上看到的版本號和這裡一樣，就代表已經更新到最新。</p>
      <p className="muted small">沒有更新時：關掉 App 再打開；仍舊沒有，在 Safari 重新整理一次。</p>
      {CHANGELOG.map((c) => (
        <section key={c.v} className={c.v === VERSION ? 'current' : ''}>
          <h4><span className="num">v{c.v}</span><span className="muted small">{c.date}</span></h4>
          <ul>{c.items.map((x) => <li key={x}>{x}</li>)}</ul>
        </section>
      ))}
    </div>
  )
}

// 滿額活動：單筆商品金額（扣折扣、不含運費）達門檻時，結帳畫面提醒
function PromoEditor({ promos, onSave }) {
  const [list, setList] = useState(promos)
  const save = (next) => { setList(next); onSave(next) }
  const set = (i, patch) => save(list.map((p, j) => (j === i ? { ...p, ...patch } : p)))
  return (
    <div className="promo-editor">
      <p className="muted small">單筆消費（扣掉折扣、不含運費）達到門檻時，結帳畫面會提醒你發贈品；快達到時，購物車也會提示「再買多少」。</p>
      {list.map((p, i) => (
        <div key={p.id} className="promo-row">
          <label>門檻<input className="num" inputMode="numeric" defaultValue={p.threshold || ''} placeholder="2500"
            onBlur={(e) => set(i, { threshold: Number(e.target.value) || 0 })} /></label>
          <label className="grow">送什麼／要做什麼<input defaultValue={p.text} placeholder="例：套餐兌換券一份、抽扭蛋一顆"
            onBlur={(e) => set(i, { text: e.target.value.trim() })} /></label>
          <span className="row"><label className="check small"><input type="checkbox" checked={!!p.repeat} onChange={(e) => set(i, { repeat: e.target.checked })} />每滿一次送一份</label><Help>{HELP.promoRepeat}</Help></span>
          <label className="check small"><input type="checkbox" checked={p.on !== false} onChange={(e) => set(i, { on: e.target.checked })} />啟用</label>
          <button className="icon" onClick={() => { if (confirm('刪除這個活動？')) save(list.filter((_, j) => j !== i)) }} aria-label="刪除"><Icon name="trash" size={20} /></button>
        </div>
      ))}
      <button onClick={() => save([...list, { id: Date.now().toString(36), threshold: 0, text: '', repeat: false, on: true }])}>＋ 新增滿額活動</button>
    </div>
  )
}

// 攤位 Logo：選圖後可拖曳、放大縮小決定範圍，輸出 256×256（存進攤位資料，不需要另外的圖片空間）
function LogoUpload({ logo, onSave }) {
  const [err, setErr] = useState('')
  const [src, setSrc] = useState(null)
  const pick = (e) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    if (!f.type.startsWith('image/')) return setErr('請選擇圖片檔')
    setErr('')
    setSrc(URL.createObjectURL(f))
  }
  return (
    <div className="logo-row">
      <div className="logo-preview">{logo ? <img src={logo} alt="攤位 Logo" /> : <span className="muted small">尚未上傳</span>}</div>
      <label className="file-btn">{logo ? '更換圖片' : '上傳圖片'}<input type="file" accept="image/*" onChange={pick} /></label>
      {logo && <button className="danger-outline" onClick={() => { if (confirm('移除 Logo？')) onSave(null) }}>移除</button>}
      {err && <span className="neg small">{err}</span>}
      {src && <LogoCrop src={src} onClose={() => { URL.revokeObjectURL(src); setSrc(null) }}
        onDone={(data) => { URL.revokeObjectURL(src); setSrc(null); if (data.length > 400000) setErr('圖片太大，請縮小範圍或換一張'); else onSave(data) }} />}
    </div>
  )
}

const BOX = 260
function LogoCrop({ src, onClose, onDone }) {
  const [img, setImg] = useState(null)
  const [scale, setScale] = useState(1)
  const [off, setOff] = useState({ x: 0, y: 0 })
  const drag = useRef(null)
  useEffect(() => { const im = new Image(); im.onload = () => setImg(im); im.src = src }, [src])
  const fit = img ? BOX / Math.max(img.width, img.height) : 1
  const dw = img ? img.width * fit * scale : 0
  const dh = img ? img.height * fit * scale : 0
  const left = BOX / 2 - dw / 2 + off.x
  const top = BOX / 2 - dh / 2 + off.y
  const down = (e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, o: off } }
  const move = (e) => { if (!drag.current) return; const d = drag.current; setOff({ x: d.o.x + e.clientX - d.x, y: d.o.y + e.clientY - d.y }) }
  const up = () => { drag.current = null }
  const zoom = (z) => setScale((v) => Math.min(4, Math.max(0.3, +(v * z).toFixed(3))))
  const done = () => {
    const c = document.createElement('canvas')
    const S = 256, r = S / BOX
    c.width = S; c.height = S
    c.getContext('2d').drawImage(img, left * r, top * r, dw * r, dh * r)
    onDone(c.toDataURL('image/png'))
  }
  return (
    <Modal title="調整 Logo 範圍" onClose={onClose}
      footer={<><button onClick={onClose}>取消</button><button className="primary" disabled={!img} onClick={done}>完成</button></>}>
      <p className="muted small">拖曳圖片移動位置，用下方滑桿放大或縮小。方框內就是顯示的範圍。</p>
      <div className="crop-wrap">
        <div className="crop-box" style={{ width: BOX, height: BOX }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
          onWheel={(e) => zoom(e.deltaY < 0 ? 1.08 : 1 / 1.08)}>
          {img && <img src={src} alt="" draggable={false} style={{ left, top, width: dw, height: dh }} />}
        </div>
      </div>
      <div className="crop-zoom">
        <button onClick={() => zoom(1 / 1.15)} aria-label="縮小"><Icon name="minus" size={18} /></button>
        <input type="range" min="0.3" max="4" step="0.01" value={scale} onChange={(e) => setScale(Number(e.target.value))} aria-label="縮放" />
        <button onClick={() => zoom(1.15)} aria-label="放大"><Icon name="plus" size={18} /></button>
        <button className="link small" onClick={() => { setScale(1); setOff({ x: 0, y: 0 }) }}>重設</button>
      </div>
    </Modal>
  )
}
