# 資材台帳・全遷移先のUI統一

## 基準
- 承認済み資材一覧の水彩・見出し・ゴシック本文・稲穂色の数値・細い罫線・余白を適用。
- AGENTS.mdに、入口だけでなく全遷移先と状態のUI確認を完了条件とするルールを追加。
- 保存形式、在庫・購入・使用計算、snapshotは変更していない。
- 共通作業入力は資材台帳起点のときだけ同じ見た目とする。別起点・別画面に移ると専用classを除去する。
- 外部の農薬登録情報サイト・メーカーサイトはアプリのUI変更対象外。

## 確認
- 新テストcheck_material_all_views.cjsで16状態＋元作業入力を360/390/412/1280px確認。移動・取消後の保存JSON一致、横幅、上部画像、入力の操作領域を検証。
- スマホ幅では高さ550pxの縮小表示領域でも保存へスクロールして届くことを確認。実機キーボードの確認とは区別。
- controls/planning/deliveryは360/390/1280px成功。注文取消・保存失敗・不明価格・単位換算・元作業への復帰・購入予定を確認。
- catalog/watercolorは4幅成功。承認済み一覧を維持し、新規入力も確認。verifyスクリプト全103件成功。
- 状態観測用属性と操作ボタンの属性衝突を検出。data-ledger-modeへ改名し、新規・編集・エラー表示を再検証。
- 見出しの重複、長名の孤立改行、納品日の途中改行、元作業見出しと共通戻るの競合を調整。
- 元作業入力に残っていた全選択・履歴メニューなどの小さい操作領域も、台帳起点の限定範囲で44px以上へ調整。専用テストで可視ボタン・summaryの最小高さを確認。
- 履歴メニューの旧オフセットを除去し、トリガー直下へ配置。開いた履歴を前面に出し、実座標とelementFromPointで隣の履歴に操作を覆われないことを検証。
- Android Chrome/iPhone Safari実機、OSの共有・実機キーボードは未確認。412pxはPixel 7エミュレーション。
- 独立UI担当が360/390の全16状態＋共通作業入力を再現。保存JSON不変、メニューの全ボタンが44px以上で正しくヒットすること、通常の作業入力へスタイルが波及しないことを確認。データ保護担当も保存・計算・snapshot不変を監査。
- 実画面は隔離テストデータ。commit・pushなし。

## 全画面サンプル

### 資材一覧
![資材一覧](material-all-views-20261202/rice-material-all-catalog-390.png)

### 購入履歴
![購入履歴](material-all-views-20261202/rice-material-all-purchases-390.png)

### 納品待ち
![納品待ち](material-all-views-20261202/rice-material-all-pending-390.png)

### 資材詳細
![資材詳細](material-all-views-20261202/rice-material-all-detail-390.png)

### 在庫の計算根拠
![在庫の計算根拠](material-all-views-20261202/rice-material-all-evidence-390.png)

### 在庫調整
![在庫調整](material-all-views-20261202/rice-material-all-stock-editor-390.png)

### 製品情報編集
![製品情報編集](material-all-views-20261202/rice-material-all-product-editor-390.png)

### 購入追加
![購入追加](material-all-views-20261202/rice-material-all-purchase-new-390.png)

### 資材別購入履歴
![資材別購入履歴](material-all-views-20261202/rice-material-all-product-purchases-390.png)

### 購入詳細
![購入詳細](material-all-views-20261202/rice-material-all-purchase-detail-390.png)

### 購入編集
![購入編集](material-all-views-20261202/rice-material-all-purchase-editor-390.png)

### 納品・入庫
![納品・入庫](material-all-views-20261202/rice-material-all-receipt-editor-390.png)

### 注文取消
![注文取消](material-all-views-20261202/rice-material-all-cancellation-editor-390.png)

### 購入費と使用費
![購入費と使用費](material-all-views-20261202/rice-material-all-costs-390.png)

### 翌年の購入準備
![翌年の購入準備](material-all-views-20261202/rice-material-all-preparation-390.png)

### 購入予定
![購入予定](material-all-views-20261202/rice-material-all-plan-editor-390.png)

### 元の作業入力
![元の作業入力](material-all-views-20261202/rice-material-all-source-work-390.png)
