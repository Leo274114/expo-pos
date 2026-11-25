# 好攤 說明文件原稿

這個資料夾放「新攤商開店教學」「系統功能說明」「系統優點」三份 PDF 的排版原稿。要更新說明書時，只改文字、重新輸出，版面與配色維持一致。

| 路徑 | 內容 |
|---|---|
| `pdf/` | 目前發給攤商的 PDF 成品 |
| `build/開店教學.cjs` | 新攤商開店教學的排版程式（24 頁，從登入到收攤，每步附圈選編號的實際畫面） |
| `build/guide_shots.py` | 開店教學截圖：用 mock 從零建一個新攤位一路操作，邊做邊拍並畫上橘色圈選與編號，輸出到 `shots/guide/` |
| `build/系統功能說明.cjs` | 系統功能說明的排版程式（24 頁，淡橘底 #FDEBDB、標題深橘 #C85F0A、主色 #F58220） |
| `build/系統優點.cjs` | 系統優點的排版程式（20 頁，每頁實際畫面截圖） |
| `build/apply_theme.cjs` | 把配色寫進簡報主題的小工具 |
| `shots/` | 系統優點用的 App 截圖（iPad 768×1024、iPhone 375×812，v0.32 畫面、假資料，由 build/shots.py 產生；總覽頁有攤商 email，不放） |

## 重新輸出

需要 Node.js 與 LibreOffice。

```
npm install --no-save pptxgenjs react react-dom react-icons sharp
python3 docs/build/guide_shots.py docs/shots/guide   # 開店教學截圖（先開 mock 預覽）
node docs/build/開店教學.cjs          # → docs/out/好攤-新攤商開店教學.pptx
node docs/build/系統功能說明.cjs      # → docs/out/好攤-系統功能說明.pptx
node docs/build/系統優點.cjs          # → docs/out/好攤-系統優點.pptx
cd docs/out
soffice --headless --convert-to pdf *.pptx
```

把 `docs/out/` 裡的 PDF 複製到 `docs/pdf/` 取代舊檔即可（`docs/out/` 不進版控）。LEO 只需要 PDF，不用另外給 PPT。

## 目前內容

- 新攤商開店教學：v0.32.2（24 頁），示範攤位「山嵐咖啡」從登入、建場次、商品與價格、功能設定、耗材、開店點零錢、收銀結帳到收攤對帳與備份，共 20 步；管理頁用電腦寬度（1024×720）拍，收銀與零錢用 iPad 直式（768×1024）。
- 系統功能說明：v0.32.2（24 頁），新增 LINE Pay／轉帳／刷卡對帳、分析整個展期與品項數量金額、展場心得；更新改價與贈送、自動跳層、預購品項統計、耗材每天記錄等。
- 系統優點：20 頁，v0.32 畫面（假資料：南港展第二天下午），17 個優點＋「展後資料」。截圖用 `python3 docs/build/shots.py` 重拍（先開 mock 預覽，見檔案開頭）。
