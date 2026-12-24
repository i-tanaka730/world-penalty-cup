# WORLD PENALTY CUP

ブラウザで遊ぶ本格 3D PK ゲーム。サーバー不要・オフライン対応(PWA)・PC / スマートフォン両対応。

| モード | 内容 |
|---|---|
| PK戦 | 5 本ずつ交互。同点ならサドンデス |
| トーナメント | 16 か国・4 連勝で優勝。途中でやめても続きから |
| チャレンジ | 外すまで続く連続シュート |
| GKチャレンジ | 3 失点するまでセーブを続ける |

## 操作
- **キッカー** ゴールをタップして狙う → 球種を選ぶ → 「キック」を長押しし、ゲージの金色で離す。カーブは 2 度押しで曲がる向きが反転。
  キーボード: 矢印 = 狙い(Shift で微調整)、1〜5 = 球種、Space 長押し = キック、Esc = 一時停止
- **GK** 光る輪(ボールの来る場所)が出たらタップ。多少ずれても自動で補正される(難易度が高いほど弱い)。輪が出る前に動くと逆を突かれることがある。

## 開発
```bash
npm install
npm run dev        # http://localhost:5173 (dev.html はグラフィック確認用)
npm test           # ルール・セーブ・バランスのテスト
npm run build      # 型チェック + dist/ 生成
npm run preview
```
検証スクリプト(要 Playwright): `tools/play.mjs`(実操作で試合)、`tools/soak.mjs`(自動で連戦)、`tools/flow.mjs`(中断・再開・保存)、`tools/offline.mjs`、`tools/leak.mjs`、`tools/scenes.mjs`(場面撮影)。

## 構成
| 場所 | 役割 |
|---|---|
| `src/sim` | 描画に依存しないゲーム本体。弾道、Rapier による衝突、GK の動き、AI、PK ルール |
| `src/gfx` | Three.js 描画。選手、スタジアム、芝、エフェクト、画質の自動調整 |
| `src/game` | 1 本の PK の進行(`stage.ts`)と各モード(`modes.ts`) |
| `src/ui` `src/i18n` | 画面、HUD、文言。言語追加は `src/i18n/index.ts` に辞書を登録 |
| `src/core` | セーブ、実績、解放、トーナメント。保存先は `Backend` の差し替えで変更可能(オンライン化の入口) |
| `src/audio` | すべてその場で合成する効果音・歓声・BGM |
| `src/data` | 選手、代表、スタジアム、球種の定義 |

公開手順は [docs/DEPLOY.md](docs/DEPLOY.md)、素材の出典とライセンスは [docs/ASSETS.md](docs/ASSETS.md)。
