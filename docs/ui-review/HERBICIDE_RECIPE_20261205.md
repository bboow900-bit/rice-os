# 栽培レシピ風の除草体系

## ver339 公開確認

ユーザーは横並び生育画像を削除した実画面を基本ベースとして承認。AGENTS.mdにその基準画像を記録し、20261205_ver339として公開する。以下の「版変更・プッシュなし」は試作時点の記録で、今回の公開判断とは区別する。

- 既存検証103本・変更JS構文・差分チェック成功。
- 最終版のrecipe UI試験4幅、既存watercolor試験4幅、共通戻る試験4幅に成功。
- `check_herbicide_recipe_save.cjs`: 360/390pxでグループ2圃場への実画面割当保存、置換の拒否・承認、保存失敗時の入力保持・再保存、マスター変更後の過去snapshot不変を確認。保存失敗は隔離テストでsaveProgramを一時的に失敗へ差し替えて再現し、テスト内で復元。
- Service Worker導入・画像キャッシュ・通常オフライン、およびver338相当からの更新前データ退避・ver339再読込・記録保持に成功。
- 独立確認2名とも今回範囲の修正必須指摘なし。UI担当は390px操作試験も独立再実行。
- Android/iPhone実機と実機PWAは未確認。新しいUIを両実機確認済みと扱わない。
- 今回対象外のDrive連携、添付、未使用画像、個人マニュアルは公開へ含めない。公開前は17017f1（ver338）で、Git履歴を保持する。

## 承認基準

2026-12-05の「進めて」を受け、承認画像 `herbicide-recipe-20261205/approved-mock.png` と現在の栽培レシピ詳細UIを基準に実装。画像内の例示商品・効能・時期は本データへ追加しない。

## 変更

- 詳細: 体系名を主見出しへ。水彩の処理の流れ、区分・実登録の資材名・予定時期を細い罫線の一覧にする。
- 各処理はタップで展開。長い名前・選択理由は展開時に全文表示する。
- 選択理由・メモ、過去の体系・効果は折りたたみ。履歴は変更前の割当・当時の資材名・既存の観察も表示する。
- 年度・圃場の件数は、当該体系の最新の有効割当年度と、その年度の圃場IDの重複を除いた件数。割当なしは未割当。
- 上部編集と下段「体系を編集」は同じ既存編集処理へ接続。削除は「体系の管理」に保持する。
- 一覧・新規・編集・年度割当も同じ書体・罫線・水彩見出しへ統一。
- 既存CSSのカード・工程余白を整理。振り返り側 `renderReview` は変更しない。
- 保存形式・core・栽培判断・割当snapshot・移行処理は変更しない。Service Workerは画像の事前キャッシュ1件のみ追加、版変更・プッシュなし。

## 画像

`assets/images/herbicide/recipe-watercolor-atlas.png` を組み込み。承認モックの筆致を参照し、built-in image_genで作成。透明の3列2行に、稲と無銘容器・若い苗・葉の増えた苗・分げつ株・ノート・圃場を配置するプロンプトを使用した。図は処理区分の視覚的な目印で、圃場の生育推定や農薬使用可否の判定ではない。未知区分には苗の段階を割り当てずノートを使う。

生成プロンプト（参照画像は承認モック、transparent_background=true）:

> Create only watercolor ART ASSETS for implementing the approved app screenshot, NOT a UI screenshot. Strictly match the delicate handpainted watercolor brush strokes, soft dissolving edges, muted natural green, pale gold and subtle paper texture of the reference. A transparent sprite sheet 1536 x 1024 landscape, exactly 3 equal columns by 2 equal rows, each cell512x512. Six isolated vignettes fully centered in their cell with generous clear transparent gutters, nothing crosses cells, no frames/gridlines, NO TEXT OR NUMBERS. Top-left cell: header illustration from reference, fresh rice tillering leaves with an unbranded cream agricultural chemical jug with green cap and soft pale green watercolor wash behind; no mature golden rice. Top-middle cell: tiny freshly transplanted rice tuft, 3 slender leaves emerging from a tiny shallow blue-water patch and paper-like watercolor feathered base. Top-right cell: small developing green rice tuft with about 7 leaves, same blue-water tiny patch. Bottom-left cell: fuller vivid-green tillering rice tuft before heading, no panicles, same watercolor blue-water patch, no flowering. Bottom-middle cell: open cream field notebook with a green pencil, gentle yellow watercolor shadow. Bottom-right cell: small landscape of green rice paddies with low soft hills, delicate wash faded into transparent edges. Each individual painted vignette should occupy about70% of its cell width and60% height, no hard bounding boxes. Keep art recognizably like the reference screenshot, handbrushed watercolor not glossy vector, not photographic. Preserve truly transparent background and soft watercolor alpha edges. These are product assets, no decorative sparkles or rainbows.

## 役割

- Darwin: `assets/js/screens/herbicide.js` の表示マークアップ。
- Chandrasekhar: 読取専用のデータ保護・UI・導線監査。
- main: CSS・画像・下段編集入口の統合・テスト・実画面確認。

## 確認結果

- `verify_*.js` 103本成功。
- `check_herbicide_recipe.cjs`: 360/390/412/1280pxで成功。処理展開、上下編集、割当取消、未保存戻る拒否と入力保持、任意区分、未割当、同年度2圃場・再割当込み5履歴、前年と変更前の観察、文字のエスケープ、保存JSON不変、画像の有効画素・透明度を確認。
- 412pxはPixel 7設定でタップを実行。他幅はデスクトップChromeのviewport変更。Android Chrome実機・iPhone Safari実機・PWA実機ではない。
- 既存 `check_herbicide_watercolor.cjs` も4幅で成功。
- `check_release_offline.cjs`: 画像事前キャッシュ、実Service Worker導入、オフライン再読込・6タブ・記録保持を確認。
- `check_back_contract_audit.cjs`: 同4幅で6タブの起点、14入力先からの復帰、入力破棄確認、保存JSON不変に成功。
- 独立監査: 最新390px画像5枚と差分を再確認。下段編集入口、未知区分・全文表示、未割当、5割当・前年観察を確認し、新規不具合の指摘なし。独立側のcore検証も成功。4幅の実操作と103本・オフラインはmainが実施した結果として区別する。

## 実画面

追加指示により「処理の組み立て」直下の横並び生育画像のみ削除。各処理・見出しの画像は維持。専用CSSを削除し、4幅の操作試験と独立差分確認を再実施して成功。

![生育画像だけ削除後](herbicide-recipe-20261205/detail-no-growth-390.png)

名称・数量・年度は隔離した確認用データ。

![体系詳細](herbicide-recipe-20261205/detail-390.png)
![処理の展開](herbicide-recipe-20261205/step-open-390.png)
![編集](herbicide-recipe-20261205/editor-390.png)
![割当](herbicide-recipe-20261205/assignment-390.png)
![履歴](herbicide-recipe-20261205/history-390.png)
