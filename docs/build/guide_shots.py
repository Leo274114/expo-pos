# 新攤商開店教學截圖：用 mock 從零建一個新攤位一路操作，邊做邊拍，並畫上橘色圈選與編號
# 先：npx vite build -c tests/vite.mock.config.js && npx vite preview -c tests/vite.mock.config.js --port 4173
# 再：python3 docs/build/guide_shots.py [輸出資料夾] [拍到哪張就停]   （預設輸出 docs/shots/guide）
import os, sys, json
from playwright.sync_api import sync_playwright
from datetime import datetime, timezone, timedelta
URL = 'http://localhost:4173/expo-pos/'
TW = timezone(timedelta(hours=8))
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), '..', 'shots', 'guide')
os.makedirs(OUT, exist_ok=True)
DESK = {'width': 1024, 'height': 720}
PAD = {'width': 768, 'height': 1024}
STOP = sys.argv[2] if len(sys.argv) > 2 else None
MARK_JS = '''(ms) => {
  const box = document.createElement('div'); box.id = '__marks'
  box.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:99999'
  for (const m of ms) {
    const r = document.createElement('div'), p = m.pad ?? 6
    r.style.cssText = `position:fixed;left:${m.x - p}px;top:${m.y - p}px;width:${m.w + 2 * p}px;height:${m.h + 2 * p}px;border:3.5px solid #F58220;border-radius:${m.round ? 999 : 12}px;box-shadow:0 0 0 4px rgba(245,130,32,.22)`
    box.appendChild(r)
    const b = document.createElement('div')
    const bx = m.side === 'right' ? m.x + m.w + p - 14 : m.x - p - 16, by = m.y - p - 16
    b.textContent = m.n
    b.style.cssText = `position:fixed;left:${Math.max(2, bx)}px;top:${Math.max(2, by)}px;width:32px;height:32px;border-radius:50%;background:#F58220;color:#fff;font:800 18px/32px system-ui,sans-serif;text-align:center;box-shadow:0 2px 6px rgba(0,0,0,.3);border:2px solid #fff`
    box.appendChild(b)
  }
  document.body.appendChild(box)
}'''
LOG = []
def shot(pg, name, marks=(), wait=700):
  pg.wait_for_timeout(wait)
  ms = []
  for m in marks:
    loc, n = m[0], m[1]
    opt = m[2] if len(m) > 2 else {}
    if isinstance(loc, str): loc = pg.locator(loc).first
    bb = loc.bounding_box()
    if not bb: print('!! no box', name, n); continue
    ms.append({'x': bb['x'], 'y': bb['y'], 'w': bb['width'], 'h': bb['height'], 'n': str(n), **opt})
  pg.evaluate("document.activeElement && document.activeElement.blur && document.activeElement.blur()")
  pg.add_style_tag(content='.toasts{display:none!important}') if not getattr(pg, '_toasthide', False) else None
  pg._toasthide = True
  pg.evaluate(MARK_JS, ms)
  pg.screenshot(path=os.path.join(OUT, name + '.jpg'), type='jpeg', quality=86)
  pg.evaluate("document.getElementById('__marks')?.remove()")
  print('shot', name, len(ms))
  if STOP == name: raise SystemExit

def go(pg, h):
  pg.goto(URL + '#' + h); pg.wait_for_timeout(1000)
  pg.evaluate("document.querySelectorAll('*').forEach((e) => { if (e.scrollTop) e.scrollTop = 0 }); window.scrollTo(0, 0)")

def text(pg, sel, t): return pg.locator(sel, has_text=t).first

def main(pg):
  pg.goto(URL); pg.wait_for_timeout(800)
  shot(pg, 'g01_login', [(pg.get_by_role('button').first, 1)])
  pg.get_by_role('button').first.click(); pg.wait_for_timeout(1500)
  pg.locator('.consent-card input').first.fill('山嵐咖啡')
  pg.locator('.consent-card input[type=checkbox]').check()
  pg.locator('.consent-text.disclaimer-box').evaluate('e => e.scrollTop = 0')
  pg.evaluate("document.querySelector('.consent-card').scrollIntoView({block:'start'})")
  shot(pg, 'g02_consent', [(pg.locator('.consent-card input').first, 1), (pg.locator('.consent-card label.check'), 2), (pg.get_by_role('button', name='同意並開始'), 3)])
  pg.get_by_role('button', name='同意並開始').click(); pg.wait_for_timeout(1500)
  shot(pg, 'g03_checklist', [(pg.locator('.onboard-steps li').nth(0), 1), (pg.locator('.onboard-steps li').nth(4), 5)])
  # 建立場次（管理頁在電腦上操作：用電腦寬度拍）
  pg.set_viewport_size(DESK)
  go(pg, '/admin?tab=2')
  card = pg.locator('h4', has_text='建立新場次').locator('xpath=..')
  card.locator('input').nth(0).fill('2026 冬季咖啡市集')
  card.locator('input[type=date]').nth(0).fill('2026-12-04')
  card.locator('input[type=date]').nth(1).fill('2026-12-07')
  pg.wait_for_timeout(400)
  card.scroll_into_view_if_needed()
  shot(pg, 'g04_event', [(card.locator('label', has_text='名稱').first, 1), (card.locator('.row.gap').first, 2), (card.locator('.hours-box'), 3), (card.get_by_role('button', name='建立'), 4)])
  card.get_by_role('button', name='建立').click(); pg.wait_for_timeout(1200)
  go(pg, '/admin?tab=0')
  shot(pg, 'g05_template', [(pg.get_by_role('button', name='載入內建範本'), 1), (pg.get_by_role('button', name='＋ 新增商品'), 2)])
  pg.get_by_role('button', name='載入內建範本').click(); pg.wait_for_timeout(1500)
  # 選項清單
  go(pg, '/admin?tab=1')
  vc = pg.locator('.card', has=pg.locator('b', has_text='品種')).first
  vc.locator('input').fill('肯亞 AA')
  shot(pg, 'g06_lists', [(vc.locator('.chips'), 1), (vc.locator('.row.gap'), 2)])
  vc.get_by_role('button', name='新增').click(); pg.wait_for_timeout(500)
  # 產生組合
  go(pg, '/admin?tab=0')
  pc = pg.locator('.card.product', has=pg.locator('b', has_text='咖啡豆')).first
  pc.locator('.row.between').first.click(); pg.wait_for_timeout(500)
  for v in ['SL-34', '波旁', '水洗', '日曬', '1/4磅', '1/2磅']:
    pc.locator('.chip', has_text=v).first.click(); pg.wait_for_timeout(120)
  pc.locator('.matrix').scroll_into_view_if_needed()
  shot(pg, 'g07_combos', [(pc.locator('.matrix .chips').nth(0), 1), (pc.locator('.matrix .chips').nth(1), 1), (pc.locator('.matrix .chips').nth(2), 1), (pc.locator('.matrix > button.primary'), 2)])
  pc.locator('.matrix > button.primary').click(); pg.wait_for_timeout(1500)
  rows = pc.locator('.sku-table tbody tr')
  prices = {'1/4磅': 350, '1/2磅': 650}
  for i in range(rows.count()):
    r = rows.nth(i); t = r.inner_text()
    ins = r.locator('input.num')
    ins.nth(0).fill(str(prices['1/4磅' if '1/4磅' in t else '1/2磅'] + (50 if '波旁' in t else 0))); ins.nth(0).press('Enter')
    ins.nth(2).fill('12' if '1/4磅' in t else '8'); ins.nth(2).press('Enter'); pg.wait_for_timeout(120)
  pg.wait_for_timeout(800)
  pc.locator('.table-wrap').evaluate("e => e.scrollTop = 0")
  pc.locator('.matrix > button.primary').evaluate("e => e.scrollIntoView({block: 'start'})"); pg.mouse.wheel(0, -40); pg.wait_for_timeout(400)
  pc.locator('.table-wrap').evaluate("e => e.scrollTop = 0"); pg.wait_for_timeout(300)
  hdr = pc.locator('.sku-table thead th')
  r0 = rows.nth(0)
  shot(pg, 'g08_prices', [(r0.locator('input.num').nth(0), 1), (r0.locator('input.num').nth(2), 2), (r0.locator('.switch'), 3, {'round': True}), (pc.locator('.sku-table tbody tr').nth(0).locator('td').first, 4)])
  # 濾掛：散包與盒裝共用庫存
  pc.locator('.row.between').first.click(); pg.wait_for_timeout(300)
  fc = pg.locator('.card.product', has=pg.locator('b', has_text='濾掛')).first
  fc.locator('.row.between').first.click(); pg.wait_for_timeout(500)
  for v in ['水洗', '日曬', '單包', '一盒']:
    fc.locator('.chip', has_text=v).first.click(); pg.wait_for_timeout(120)
  fc.locator('.matrix > button.primary').click(); pg.wait_for_timeout(1500)
  rows = fc.locator('.sku-table tbody tr')
  for i in range(rows.count()):
    r = rows.nth(i); t = r.inner_text(); ins = r.locator('input.num')
    ins.nth(0).fill('380' if '一盒' in t else '40'); ins.nth(0).press('Enter')
    if '一盒' not in t: ins.nth(2).fill('100'); ins.nth(2).press('Enter')
    pg.wait_for_timeout(120)
  box = [i for i in range(rows.count()) if '一盒' in rows.nth(i).inner_text()][0]
  rows.nth(box).locator('button', has_text='設定').click(); pg.wait_for_timeout(600)
  m = pg.locator('.modal')
  m.get_by_role('button', name='加一項').click(); pg.wait_for_timeout(300)
  sel = m.locator('select').first
  opt = [o for o in sel.locator('option').all_inner_texts() if '水洗' in o and '單包' in o][0]
  sel.select_option(label=opt)
  m.locator('.comp-row input.num').fill('10')
  shot(pg, 'g09_pack', [(m.locator('.comp-row select'), 1), (m.locator('.comp-row input.num'), 2), (m.get_by_role('button', name='儲存'), 3)])
  m.get_by_role('button', name='儲存').click(); pg.wait_for_timeout(600)
  # 日曬一盒也設定
  rows = fc.locator('.sku-table tbody tr')
  box = [i for i in range(rows.count()) if '一盒' in rows.nth(i).inner_text() and '日曬' in rows.nth(i).inner_text()][0]
  rows.nth(box).locator('button', has_text='設定').click(); pg.wait_for_timeout(500)
  m.get_by_role('button', name='加一項').click(); sel = m.locator('select').first
  sel.select_option(label=[o for o in sel.locator('option').all_inner_texts() if '日曬' in o and '單包' in o][0])
  m.locator('.comp-row input.num').fill('10'); m.get_by_role('button', name='儲存').click(); pg.wait_for_timeout(600)
  # 功能設定
  go(pg, '/admin?tab=5')
  T = lambda t: pg.locator('.setting-row', has_text=t).first
  shot(pg, 'g10_settings_top', [])
  pg.locator('h4', has_text='功能開關').evaluate("e => e.scrollIntoView({block: 'start'})")
  pg.mouse.wheel(0, -130); pg.wait_for_timeout(400)
  shot(pg, 'g10_settings', [(T('零錢數量管理'), 1), (T('付款方式：轉帳'), 2), (T('付款方式：刷卡'), 2), (T('預購&宅配'), 3), (T('未開賣'), 4)])
  # 耗材
  go(pg, '/admin?tab=3')
  tb = pg.locator('table').first
  for i, v in enumerate(['300', '20', '80', '6']):
    inp = tb.locator('tbody tr').nth(i).locator('input').first
    inp.fill(v); inp.press('Tab'); pg.wait_for_timeout(150)
  shot(pg, 'g11_supplies', [(tb.locator('tbody tr').nth(0).locator('input').first, 1), (tb.locator('tbody tr').nth(0).locator('input').nth(1), 2)])
  rows = pg.locator('.supply-item-row[data-sort]')
  wi = [i for i in range(rows.count()) if rows.nth(i).locator('input').first.input_value() == '波爾水'][0]
  rows.nth(0).scroll_into_view_if_needed(); pg.mouse.wheel(0, 120); pg.wait_for_timeout(400)
  shot(pg, 'g11b_supply_list', [(rows.nth(wi).locator('.daily-check'), 1), (rows.nth(wi).locator('.switch'), 2), (pg.locator('.supply-item-row').last, 3)])
  # 價目表
  go(pg, '/admin?tab=6')
  shot(pg, 'g12_data', [(pg.get_by_role('button', name='下載價目表（.xlsx）'), 1), (pg.get_by_role('button', name='預覽／列印價目表'), 1)])
  # ---- 現場：iPad ----
  pg.set_viewport_size(PAD)
  go(pg, '/cash')
  oc = pg.locator('.card.count').first
  for d, n in [('1000', 2), ('500', 4), ('100', 20), ('50', 10), ('10', 30), ('5', 10)]:
    oc.locator('.denom', has_text=f'{d} 元').first.locator('input.num').fill(str(n))
  shot(pg, 'g13_cash_open', [(oc.locator('.denom').first, 1), (oc.locator('.total'), 2), (oc.locator('.save-row button.primary'), 3)])
  oc.locator('.save-row button.primary').click(); pg.wait_for_timeout(800)
  # 收銀
  go(pg, '/')
  shot(pg, 'g14_pos', [(pg.locator('.tabs.scroll'), 1), (pg.locator('.grid .pbtn').first, 2), (pg.locator('.cust-tabs, .customer-tabs').first if pg.locator('.cust-tabs, .customer-tabs').count() else pg.get_by_role('button', name='客人1').first, 3)])
  pg.locator('.grid .pbtn', has_text='SL-34').first.click(); pg.wait_for_timeout(500)
  shot(pg, 'g15_pick', [(pg.locator('.modal .pbtn').first, 1), (pg.locator('.modal .pbtn').nth(1), 1)])
  pg.locator('.modal .pbtn', has_text='日曬').first.click(); pg.wait_for_timeout(400)
  shot(pg, 'g15b_pick2', [(pg.locator('.modal .pbtn').nth(1), 1)])
  pg.locator('.modal .pbtn').nth(1).click(); pg.wait_for_timeout(500)
  pg.locator('.tabs.scroll button', has_text='濾掛').first.click(); pg.wait_for_timeout(300)
  pg.locator('.grid .pbtn').first.click(); pg.wait_for_timeout(500)
  if pg.locator('.modal .pbtn').count():
    pg.locator('.modal .pbtn', has_text='單包').first.click(); pg.wait_for_timeout(500)
  if pg.locator('.modal .pbtn').count():
    pg.locator('.modal .pbtn').first.click(); pg.wait_for_timeout(500)
  shot(pg, 'g16_cart', [(pg.locator('.cart-line').first, 1), (pg.locator('.grid .pbtn').first.locator('.pstock'), 2), (pg.get_by_role('button', name='結帳').first, 3)])
  pg.get_by_role('button', name='結帳').first.click(); pg.wait_for_timeout(600)
  m = pg.locator('.modal')
  m.get_by_role('button', name='＋1000').click(); pg.wait_for_timeout(500)
  shot(pg, 'g17_checkout', [(m.locator('.seg').nth(1), 1), (m.locator('.bills'), 2), (m.locator('.pad-change'), 3), (m.get_by_role('button', name='確認完成'), 4)])
  m.get_by_role('button', name='確認完成').click(); pg.wait_for_timeout(1000)
  # 收攤
  pg.clock.set_fixed_time(datetime(2026, 12, 4, 18, 10, tzinfo=TW))
  go(pg, '/cash')
  cc = pg.locator('.card.count').nth(1)
  for d, n in [('1000', 3), ('500', 4), ('100', 17), ('50', 10), ('10', 30), ('5', 8)]:
    cc.locator('.denom', has_text=f'{d} 元').first.locator('input.num').fill(str(n))
  cc.locator('.close-usage input').fill('1.5')
  cc.locator('.close-usage h5').click(); pg.wait_for_timeout(400)
  cc.scroll_into_view_if_needed()
  shot(pg, 'g18_close', [(cc.locator('.denom').first, 1), (cc.locator('.save-row button.primary'), 2), (cc.locator('.usage-row'), 3)])
  cc.locator('.save-row button.primary').click(); pg.wait_for_timeout(800)
  rc = pg.locator('.card', has=pg.locator('h4', has_text='現金對帳')).first
  rc.evaluate("e => e.scrollIntoView({block: 'end'})"); pg.mouse.wheel(0, 110); pg.wait_for_timeout(500)
  dv = pg.locator('.card', has=pg.locator('text=上傳 Google 雲端')).first
  shot(pg, 'g19_reconcile', [(dv.get_by_role('button', name='上傳 Google 雲端'), 1), (rc, 2, {'pad': 4})])

with sync_playwright() as p:
  b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--lang=zh-TW'], env={**os.environ, 'LANG': 'zh_TW.UTF-8', 'LANGUAGE': 'zh_TW'})
  ctx = b.new_context(viewport={'width': 768, 'height': 1024}, device_scale_factor=2, locale='zh-TW', timezone_id='Asia/Taipei')
  pg = ctx.new_page()
  pg.clock.set_fixed_time(datetime(2026, 12, 4, 9, 20, tzinfo=TW))
  pg.on('pageerror', lambda e: print('ERR', e))
  pg.on('dialog', lambda d: d.accept())
  try: main(pg)
  finally: b.close()
