# 素材の出典とライセンス

| 素材 | 出典 | ライセンス | 加工 |
|---|---|---|---|
| 人体メッシュ、体型・顔の変形データ、骨格 | MakeHuman(PyPI `anny` 同梱の mpfb2 データ) | CC0 1.0 | 独自の体格・顔 14 人分を生成。ユニフォーム、ソックス、手袋の形状を追加し軽量化 |
| 肌・髪・眉・靴 | MakeHuman core assets(npm `makehuman-data`) | CC0 1.0 | 色調整、縮小、WebP 化。ライセンスが確認できないコミュニティ素材は不使用 |
| 走る・歩く・蹴る動作 | CMU Graphics Lab Motion Capture Database(mocap.cs.cmu.edu)BVH 版 | 自由に利用・商用製品への組み込み可。**データ自体の再販は不可** | 骨格を変換し、必要な区間だけを抽出 |
| 書体 Barlow Condensed | `@fontsource/barlow-condensed` | SIL OFL 1.1 | なし |
| three.js / Rapier | npm | MIT / Apache-2.0 | なし |

CMU 指定の表記(ゲーム内「設定 → クレジット」にも掲載):
> The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.

スタジアム、芝、ネット、ボール、ユニフォーム、観客、広告、国の色章、アイコン、効果音、歓声、BGM はすべてこのプロジェクトのコードで生成したオリジナルです。選手名・企業名・大会名は架空で、実在の人物、クラブ、代表、大会とは関係ありません。

## 再生成
`tools/assets/build_all.sh <mpfb2 data> <makehuman-data> <cmu-mocap data>` → `public/assets/`。観客画像は `tools/bake.sh`。

## 質感用テクスチャ（自作・生成）
- `folds.webp`（服のしわ）: `tools/assets/build_folds.py` で生成。
- `skin_*_d.webp`（毛穴・肌の細部）: MakeHuman の CC0 肌画像から `tools/assets/build_characters.py` で生成。
- 横断幕・広告は架空の文言をコード内で描画。
