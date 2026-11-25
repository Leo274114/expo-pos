// 好攤 新攤商開店教學：node docs/build/開店教學.cjs → docs/out/好攤-新攤商開店教學.pptx，再轉 PDF（見 docs/README.md）
// 截圖：docs/shots/guide/*.jpg，由 docs/build/guide_shots.py 用 mock 從零操作一次拍出（圈選與編號已畫在截圖上）
const pptxgen = require('pptxgenjs');
const React = require('react');
const RDS = require('react-dom/server');
const sharp = require('sharp');
const fs = require('fs');
const fa = require('react-icons/fa');
const path = require('path');
const { applyTheme } = require('./apply_theme.cjs');

const FONT = 'Microsoft JhengHei';
const OUT = path.join(__dirname, '../out/好攤-新攤商開店教學.pptx');
const VERSION = 'v0.32.2';
const THEME = {
  name: '琥珀橘', headFontFace: FONT, bodyFontFace: FONT,
  colors: { dk1: '3B2412', lt1: 'FFFFFF', dk2: '7A4A1E', lt2: 'FDEBDB', accent1: 'F58220', accent2: 'C85F0A', accent3: '3B2412', accent4: 'FDEBDB', accent5: '2E7D4F', accent6: 'B23A2E', hlink: 'C85F0A', folHlink: '7A4A1E' },
};
const BG = 'FDEBDB', ORANGE = 'F58220', DEEP = 'C85F0A', INK = '3B2412', LINE = 'F3C9A3';
const img = (n) => 'image/jpeg;base64,' + fs.readFileSync(path.join(__dirname, '../shots/guide', n + '.jpg')).toString('base64');
async function icon(Comp, color) {
  const svg = RDS.renderToStaticMarkup(React.createElement(Comp, { size: 256, color }));
  return 'image/png;base64,' + (await sharp(Buffer.from(svg)).resize(256, 256).png().toBuffer()).toString('base64');
}
const PAD = 768 / 1024, DESK = 1024 / 720;

(async () => {
  fs.mkdirSync(path.join(__dirname, '../out'), { recursive: true });
  const pres = new pptxgen();
  pres.layout = 'LAYOUT_16x9';
  pres.theme = { headFontFace: FONT, bodyFontFace: FONT };
  pres.title = '好攤 新攤商開店教學';
  const C = pres.SchemeColor;

  pres.defineSlideMaster({
    title: 'COVER', background: { color: BG },
    objects: [
      { placeholder: { options: { name: 'title', type: 'title', x: 0.6, y: 1.35, w: 5.6, h: 1.4, fontSize: 36, bold: true, color: C.accent2, align: 'left', valign: 'bottom', margin: 0 }, text: '' } },
      { placeholder: { options: { name: 'body', type: 'body', x: 0.6, y: 2.9, w: 5.4, h: 1.9, fontSize: 15, color: C.text1, align: 'left', valign: 'top', margin: 0 }, text: '' } },
    ],
  });
  pres.defineSlideMaster({
    title: 'STEP', background: { color: BG },
    objects: [
      { placeholder: { options: { name: 'title', type: 'title', x: 1.3, y: 0.28, w: 8.2, h: 0.6, fontSize: 24, bold: true, color: C.accent2, align: 'left', valign: 'middle', margin: 0 }, text: '' } },
      { text: { text: '好攤 新攤商開店教學', options: { x: 0.5, y: 5.28, w: 5, h: 0.22, fontSize: 9, color: C.text1, margin: 0 } } },
    ],
    slideNumber: { x: 9.0, y: 5.28, w: 0.5, h: 0.22, fontSize: 9, color: INK, align: 'right' },
  });

  const I = {};
  for (const [k, c] of Object.entries({ store: fa.FaStore, user: fa.FaUserCheck, cal: fa.FaCalendarAlt, box: fa.FaBoxes, cog: fa.FaCog, coins: fa.FaCoins, cash: fa.FaCashRegister, moon: fa.FaMoon, check: fa.FaClipboardCheck, wifi: fa.FaWifi, ipad: fa.FaTabletAlt, desk: fa.FaDesktop, google: fa.FaGoogle, home: fa.FaPlusSquare, plug: fa.FaBatteryFull, print: fa.FaPrint, cloud: fa.FaCloudUploadAlt, bulb: fa.FaLightbulb }))
    I[k] = await icon(c, '#FFFFFF');

  function shot(s, name, x, y, h, ratio) {
    const w = h * ratio, pad = 0.06;
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: x - pad, y: y - pad, w: w + 2 * pad, h: h + 2 * pad, rectRadius: 0.08, fill: { color: 'FFFFFF' }, line: { color: LINE, width: 0.75 }, shadow: { type: 'outer', color: '7A4A1E', opacity: 0.18, blur: 8, offset: 3, angle: 90 }, objectName: '截圖框 ' + name });
    s.addImage({ data: img(name), x, y, w, h, altText: '畫面：' + name, objectName: '截圖 ' + name });
    return w;
  }
  function badge(s, x, y, n, d = 0.34, fs = 13) {
    s.addShape(pres.shapes.OVAL, { x, y, w: d, h: d, fill: { color: ORANGE }, line: { color: 'FFFFFF', width: 1.25 }, objectName: '編號 ' + n });
    s.addText(String(n), { x, y, w: d, h: d, fontSize: fs, bold: true, color: 'FFFFFF', align: 'center', valign: 'middle', margin: 0, isTextBox: true });
  }
  let stepNo = 0;
  function step(title, iconKey, { numbered = true } = {}) {
    const s = pres.addSlide({ masterName: 'STEP' });
    s.addShape(pres.shapes.OVAL, { x: 0.5, y: 0.26, w: 0.62, h: 0.62, fill: { color: ORANGE }, line: { color: ORANGE }, objectName: '標題圖示底' });
    s.addImage({ data: I[iconKey], x: 0.64, y: 0.4, w: 0.34, h: 0.34, objectName: '標題圖示' });
    if (numbered) stepNo++;
    s.addText(numbered ? [{ text: `步驟 ${stepNo}　`, options: { color: ORANGE } }, { text: title }] : title, { placeholder: 'title' });
    return s;
  }
  // 右側說明：編號對應截圖上的圈選
  function points(s, x, y, w, list, { gap = 0.1, tip } = {}) {
    const avail = (tip ? 4.25 : 5.05) - y
    const each = Math.min(1.05, (avail - gap * (list.length - 1)) / list.length)
    list.forEach(([n, h, d], i) => {
      const yy = y + i * (each + gap);
      s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y: yy, w, h: each, rectRadius: 0.08, fill: { color: 'FFFFFF' }, line: { color: LINE, width: 0.75 }, objectName: '說明卡 ' + h });
      if (n !== null) badge(s, x + 0.12, yy + 0.12, n);
      const tx = n !== null ? x + 0.56 : x + 0.16;
      s.addText([{ text: h, options: { bold: true, color: DEEP, fontSize: 12.5, breakLine: !!d } }, ...(d ? [{ text: d, options: { fontSize: list.length >= 4 ? 10 : 10.5, color: INK } }] : [])],
        { x: tx, y: yy + 0.05, w: w - (tx - x) - 0.12, h: each - 0.1, margin: 0, valign: 'middle', isTextBox: true, paraSpaceAfter: 2, objectName: '說明 ' + h });
    });
    if (tip) {
      const ty = 4.38;
      s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y: ty, w, h: 0.72, rectRadius: 0.08, fill: { color: 'FFF7EF' }, line: { color: ORANGE, width: 1, dashType: 'dash' }, objectName: '小提醒框' });
      s.addText([{ text: '小提醒　', options: { bold: true, color: ORANGE } }, { text: tip, options: { color: INK } }],
        { x: x + 0.14, y: ty + 0.04, w: w - 0.28, h: 0.64, fontSize: 10.5, margin: 0, valign: 'middle', isTextBox: true, objectName: '小提醒' });
    }
  }
  // 版面：iPad 直式截圖在左；電腦橫式截圖在左上
  function padStep(title, iconKey, name, list, tip) {
    const s = step(title, iconKey);
    const w = shot(s, name, 0.55, 1.05, 4.05, PAD);
    points(s, 0.55 + w + 0.4, 1.05, 9.5 - (0.55 + w + 0.4), list, { tip });
    return s;
  }
  function deskStep(title, iconKey, name, list, tip) {
    const s = step(title, iconKey);
    const w = shot(s, name, 0.5, 1.05, 4.0, DESK);
    points(s, 0.5 + w + 0.3, 1.05, 9.5 - (0.5 + w + 0.3), list, { tip });
    return s;
  }

  // ---------- 封面 ----------
  let s = pres.addSlide({ masterName: 'COVER' });
  s.addShape(pres.shapes.OVAL, { x: 0.6, y: 0.55, w: 0.75, h: 0.75, fill: { color: ORANGE }, line: { color: ORANGE } });
  s.addImage({ data: I.store, x: 0.77, y: 0.72, w: 0.41, h: 0.41 });
  s.addText('新攤商開店教學', { placeholder: 'title' });
  s.addText([
    { text: '從登入、建商品到第一筆結帳，跟著做就能開店', options: { bold: true, breakLine: true } },
    { text: '每一步都附實際畫面，橘色圈和編號對應右邊的說明', options: { breakLine: true } },
    { text: `好攤 ${VERSION}｜示範攤位「山嵐咖啡」，資料為示範用` },
  ], { placeholder: 'body' });
  shot(s, 'g16_cart', 6.55, 0.5, 4.6, PAD);

  // ---------- 開始之前 ----------
  s = step('開始之前：準備這幾樣', 'check', { numbered: false });
  const prep = [
    ['google', 'Google 帳號', '用自己的 Google 帳號登入，資料存在自己的攤位'],
    ['home', '網址加到主畫面', 'iPad／iPhone 用 Safari 開 leo274114.github.io/expo-pos，按「分享 → 加入主畫面」'],
    ['desk', '商品設定用電腦', '建場次、商品、價格與庫存在電腦上做最快，畫面也比較大'],
    ['ipad', '收銀用 iPad 或 iPhone', '同一個帳號可以兩台一起用，資料即時同步'],
    ['wifi', '先在有網路的地方登入', '登入後斷網也能結帳；再帶一台行動網路分享器備用'],
    ['plug', '行動電源、紙本記帳簿', '萬一沒電或出狀況，照印好的價目表手寫也能繼續賣'],
  ];
  prep.forEach(([ic, h, d], i) => {
    const col = i % 3, row = Math.floor(i / 3);
    const x = 0.5 + col * 3.05, y = 1.15 + row * 1.95, w = 2.85, hh = 1.78;
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w, h: hh, rectRadius: 0.1, fill: { color: 'FFFFFF' }, line: { color: LINE, width: 0.75 } });
    s.addShape(pres.shapes.OVAL, { x: x + 0.2, y: y + 0.2, w: 0.55, h: 0.55, fill: { color: ORANGE }, line: { color: ORANGE } });
    s.addImage({ data: I[ic], x: x + 0.33, y: y + 0.33, w: 0.29, h: 0.29 });
    s.addText(h, { x: x + 0.9, y: y + 0.2, w: w - 1.05, h: 0.55, fontSize: 14, bold: true, color: DEEP, margin: 0, valign: 'middle', isTextBox: true });
    s.addText(d, { x: x + 0.2, y: y + 0.85, w: w - 0.4, h: 0.82, fontSize: 11, color: INK, margin: 0, valign: 'top', isTextBox: true });
  });

  // ---------- 流程總覽 ----------
  s = step('整個流程一覽', 'store', { numbered: false });
  const flow = [
    ['user', '登入與加入', '步驟 1–3', '登入、填攤位名稱、看開店清單'],
    ['cal', '建立場次', '步驟 4', '展覽名稱、日期、營業時間'],
    ['box', '商品與價格', '步驟 5–9', '範本、選項、組合、價格、庫存'],
    ['cog', '功能與耗材', '步驟 10–13', '付款方式、耗材、價目表'],
    ['coins', '開店點零錢', '步驟 14', '每天開店點一次零用金'],
    ['cash', '收銀結帳', '步驟 15–18', '選商品、結帳、找零'],
    ['moon', '收攤', '步驟 19–20', '點現金、記用量、備份'],
  ];
  flow.forEach(([ic, h, st, d], i) => {
    const x = 0.45 + i * 1.32, y = 1.35, w = 1.2;
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w, h: 2.85, rectRadius: 0.1, fill: { color: 'FFFFFF' }, line: { color: LINE, width: 0.75 } });
    s.addShape(pres.shapes.OVAL, { x: x + 0.3, y: y + 0.2, w: 0.6, h: 0.6, fill: { color: ORANGE }, line: { color: ORANGE } });
    s.addImage({ data: I[ic], x: x + 0.45, y: y + 0.35, w: 0.3, h: 0.3 });
    s.addText(h, { x: x + 0.05, y: y + 0.95, w: w - 0.1, h: 0.45, fontSize: 13, bold: true, color: DEEP, align: 'center', margin: 0, isTextBox: true });
    s.addText(st, { x: x + 0.05, y: y + 1.38, w: w - 0.1, h: 0.3, fontSize: 10, color: ORANGE, bold: true, align: 'center', margin: 0, isTextBox: true });
    s.addText(d, { x: x + 0.1, y: y + 1.7, w: w - 0.2, h: 1.0, fontSize: 10, color: INK, align: 'center', valign: 'top', margin: 0, isTextBox: true });
    if (i < flow.length - 1) s.addShape(pres.shapes.RIGHT_TRIANGLE, { x: x + w + 0.025, y: y + 1.3, w: 0.07, h: 0.2, fill: { color: ORANGE }, line: { color: ORANGE }, rotate: 0 });
  });
  s.addText('第一次大約 30 分鐘；之後每場展覽只要建新場次、填庫存就能開店（商品與價格會保留）。', { x: 0.5, y: 4.45, w: 9.0, h: 0.5, fontSize: 13, bold: true, color: DEEP, margin: 0, valign: 'middle', isTextBox: true });

  // ---------- 步驟 ----------
  padStep('用 Google 帳號登入', 'google', 'g01_login', [
    [1, '按「使用 Google 帳號登入」', '選自己的 Google 帳號。每位攤商有自己的攤位與資料，別人看不到你的庫存與客人資料。'],
    [null, '從 LINE 點開網址的話', 'LINE 的內建瀏覽器不能登入，好攤會自動改用 Safari 開啟；其他 App 請按「複製網址」到 Safari 貼上。'],
  ], '登入一次之後會記住，下次打開就直接進到收銀畫面。');

  padStep('第一次加入：攤位名稱與同意聲明', 'user', 'g02_consent', [
    [1, '填攤位名稱（必填）', '會顯示在畫面上方、價目表和 Excel，之後可以在「管理 → 功能設定」改。'],
    [2, '讀完再勾選同意', '同意聲明與使用須知：斷網不要登出、還沒上傳的資料只在這台裝置、展覽結束 14 天後資料會清除。'],
    [3, '按「同意並開始」', '進到 App，畫面會出現開店清單。'],
  ]);

  padStep('跟著「開店清單」一步一步做', 'check', 'g03_checklist', [
    [1, '從第 1 步開始按「前往」', '會直接打開要設定的頁面；做完的步驟自動打勾。'],
    [5, '開店點零錢每天都要做', '零錢頁點完開店零用金就完成；不想管零錢可在功能設定關掉。'],
    [null, '耗材可以略過', '第 4 步「填耗材準備數量」不填也能開店，按「略過，下一步」即可。'],
  ], '收銀畫面上方也會一直提示「下一步」，全部完成後提示自動消失。');

  deskStep('建立展覽場次', 'cal', 'g04_event', [
    [1, '場次名稱', '例：2026 冬季咖啡市集。'],
    [2, '開始與結束日期', '展期幾天就填幾天。'],
    [3, '營業時間', '填一組會套用到每一天；哪天提早收攤就單獨改那一天。'],
    [4, '按「建立」', '建好後畫面上方會顯示場次名稱。'],
  ], '勾「分享到展覽清單」，其他攤商可以直接「使用」，不用重打。');

  deskStep('載入內建商品範本', 'box', 'g05_template', [
    [1, '載入內建範本', '咖啡豆、生豆、濾掛、茶葉、周邊茶等商品與選項一次建好；已經有的不會被覆蓋。'],
    [2, '＋ 新增商品', '範本沒有的商品自己加：填名稱、類別、單位，選要用哪幾層選項。'],
  ], '類別可以改名、刪除、拖曳排序，收銀畫面會照這個順序。');

  deskStep('整理選項清單（品種、處理法、重量）', 'box', 'g06_lists', [
    [1, '選項小卡', '按住左右拖曳換順序；拖到右邊垃圾桶就刪除，可以復原。'],
    [2, '新增選項', '輸入後按「新增」，例：肯亞 AA。'],
  ], '複合處理法（例：厭氧水洗）直接新增成一個選項就好。');

  deskStep('勾選選項，一次產生所有組合', 'box', 'g07_combos', [
    [1, '每一層點選這次要賣的', '深色＝已選。例：品種 SL-34、波旁 × 處理法 水洗、日曬 × 重量 1/4磅、1/2磅。'],
    [2, '按「產生 N 個組合」', '上例 2×2×2＝8 個組合；已經存在的會自動略過，之後可以再加。'],
  ], '點商品名稱那一列可以展開或收合。');

  deskStep('填定價、初始庫存與啟用', 'box', 'g08_prices', [
    [1, '定價', '每個組合各自的售價。活動價可以之後再填。'],
    [2, '初始庫存', '這個場次帶了幾包；賣出後「目前」會自動減少。'],
    [3, '啟用開關', '關掉＝先不賣，收銀顯示灰色「未開賣」，點一下就開賣。'],
    [4, '按住 ⋮⋮ 拖曳排序', '收銀畫面照這個順序顯示。'],
  ], '庫存是跟著場次走的：下一場只要重新填初始庫存，價格都保留。');

  deskStep('盒裝與套裝：共用單包庫存（可略過）', 'box', 'g09_pack', [
    [1, '在「一盒」那列按「組成」，選單包', '例：濾掛・水洗・單包。'],
    [2, '填數量', '一盒＝10 包；套裝就加多項，例：A×1＋B×1。'],
    [3, '儲存', '賣一盒自動扣 10 包，只要管單包的庫存；畫面會顯示套裝幫客人省多少。'],
  ]);

  deskStep('功能設定：依攤位需求開關', 'cog', 'g10_settings', [
    [1, '零錢數量管理', '開店、收攤點各面額張數，系統自動對帳。'],
    [2, '轉帳、刷卡', '有收才打開，結帳時才會出現這兩個選項。'],
    [3, '預購&宅配', '賣完時可以改成預購，記下收件資料。'],
    [4, '顯示「未開賣」品項', '關掉的組合在收銀顯示灰色按鈕，點一下就開賣。'],
  ], '同一頁上方可以改攤位名稱、上傳 Logo、換畫面顏色；滿額活動、低庫存提醒也在這頁。');

  deskStep('耗材：這次帶了多少（可略過）', 'cog', 'g11_supplies', [
    [1, '展前準備', '試飲杯、濾紙、手提袋、波爾水…這次帶了多少。'],
    [2, '展後剩餘', '最後一天收攤後填，系統自動算出本次用量，下次照著準備。'],
  ], '可以填小數一位，例：1.5 桶。');

  deskStep('耗材清單：每天記錄與這次有沒有用', 'cog', 'g11b_supply_list', [
    [1, '每天記錄', '打勾的耗材（例：波爾水），每天收攤時會問「今天用了幾桶」。'],
    [2, '這次有用', '關掉＝這次不帶，清單保留，下次要用再打開。'],
    [3, '新增自己的耗材', '輸入名稱、選單位後按「新增」。'],
  ]);

  deskStep('印一份價目表帶到現場', 'print', 'g12_data', [
    [1, '下載或列印價目表', '列出所有上架品項與價格；萬一系統出狀況，照價目表手寫也能繼續賣。'],
    [null, '同一頁的資料備份', '「下載 Excel」與「上傳 Google 雲端」在展後用來保存資料，見步驟 20。'],
  ]);

  padStep('開店：點一次零用金', 'coins', 'g13_cash_open', [
    [1, '每個面額點張數', '按＋－或直接輸入數字。'],
    [2, '合計自動算', '這就是今天的開店零用金。'],
    [3, '按「儲存」', '還沒存時按鈕會變橘色閃動，換頁前也會提醒。'],
  ], '第二天起會自動帶入前一天收攤的數量，確認無誤按儲存就好。');

  padStep('收銀畫面介紹', 'cash', 'g14_pos', [
    [1, '類別', '點一下切換；第一個「熱賣」是今天賣最多的。'],
    [2, '商品按鈕', '顯示有幾種規格、總共還剩幾包。'],
    [3, '客人卡片', '每位客人一張；按＋可以同時幫好幾位客人點單，左右滑動切換。'],
  ], '上方搜尋框可以直接打品項，例：SL-34 日曬。');

  {
    const s2 = step('點選規格，不用打字', 'cash');
    const w1 = shot(s2, 'g15_pick', 0.55, 1.05, 4.05, PAD);
    shot(s2, 'g15b_pick2', 0.55 + w1 + 0.25, 1.05, 4.05, PAD);
    points(s2, 0.55 + 2 * w1 + 0.65, 1.05, 9.5 - (0.55 + 2 * w1 + 0.65), [
      [1, '逐層點選', '先選處理法，再選重量；按鈕上有價格和剩幾包。'],
      [null, '只有一個選擇的層會自動跳過', '選到最後一層就直接加入購物車。'],
    ]);
  }

  padStep('確認購物車', 'cash', 'g16_cart', [
    [1, '購物車品項', '＋－改數量；點價格可以改價或贈送；垃圾桶刪除可以復原。'],
    [2, '剩餘數量', '賣完會顯示「售完」，不會超賣；有開預購可以改成預購。'],
    [3, '按「結帳」', ''],
  ]);

  padStep('結帳與找零', 'cash', 'g17_checkout', [
    [1, '付款方式', '現金或 LINE Pay；轉帳、刷卡要先在功能設定打開。'],
    [2, '收多少錢', '按「剛好」、＋100／＋500／＋1000，或直接按數字。'],
    [3, '找零大字顯示', '下方還有建議找法，例：100×3、10×1。'],
    [4, '按「確認完成」', '扣庫存、記一筆銷售，清空這位客人的購物車。'],
  ]);

  padStep('收攤：點現金、記用量', 'moon', 'g18_close', [
    [1, '收攤點算', '一樣點各面額張數。'],
    [2, '按「儲存」', '存了才會出現現金對帳結果。'],
    [3, '今天用了幾桶', '勾了「每天記錄」的耗材會出現在這裡；離開欄位就自動存，可填小數一位。'],
  ]);

  padStep('對帳與備份', 'cloud', 'g19_reconcile', [
    [1, '上傳 Google 雲端', '資料存到自己的雲端硬碟「好攤」資料夾，每場一個試算表。'],
    [2, '現金對帳', '應有現金＝零用金＋現金收入；和實點一樣顯示「✓ 相符」，不一樣會寫多或少多少。'],
  ], '展覽結束 14 天後資料會清除，請在那之前上傳雲端或下載 Excel。');

  // ---------- 檢查清單 ----------
  s = step('開店前最後檢查', 'check', { numbered: false });
  const chk = [
    ['兩台裝置「管理 → 版本」都是最新版', '沒更新就把 App 關掉再開，或在 Safari 重新整理'],
    ['開店清單全部打勾', '場次、營業時間、商品、價格、庫存都填好'],
    ['這次不賣的組合先關掉', '要賣時在收銀點灰色「未開賣」按鈕就能開賣'],
    ['印好價目表、帶紙本記帳簿', '萬一系統出狀況可以手寫'],
    ['畫面上方顯示「已全部同步」', '斷網時看到「N 筆尚未上傳」不要登出，等恢復連線'],
    ['先試結一筆再作廢', '在「銷售」頁把試單作廢，庫存會自動補回'],
  ];
  chk.forEach(([h, d], i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = 0.5 + col * 4.55, y = 1.15 + row * 1.3, w = 4.4;
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w, h: 1.15, rectRadius: 0.1, fill: { color: 'FFFFFF' }, line: { color: LINE, width: 0.75 } });
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: x + 0.2, y: y + 0.36, w: 0.42, h: 0.42, rectRadius: 0.06, fill: { color: 'FFFFFF' }, line: { color: ORANGE, width: 2 } });
    s.addText([{ text: h, options: { bold: true, color: DEEP, fontSize: 13, breakLine: true } }, { text: d, options: { fontSize: 10.5, color: INK } }],
      { x: x + 0.8, y: y + 0.08, w: w - 0.95, h: 1.0, margin: 0, valign: 'middle', isTextBox: true });
  });
  s.addText('有問題先看右上角「Q&A」，每個「？」點一下也有說明。', { x: 0.5, y: 5.0, w: 8, h: 0.25, fontSize: 10.5, color: DEEP, bold: true, margin: 0, isTextBox: true });

  await pres.writeFile({ fileName: OUT });
  await applyTheme(OUT, THEME);
  console.log('done', OUT);
})();
