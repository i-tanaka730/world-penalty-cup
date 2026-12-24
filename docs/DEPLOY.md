# Cloudflare Pages への公開

バックエンドは不要です。静的ファイル(約 12 MB)だけで動きます。

## A. GitHub 連携(推奨)
1. Cloudflare ダッシュボード → Workers & Pages → Pages のプロジェクトを作成 → Git に接続し、このリポジトリを選ぶ
2. ビルドコマンド `npm run build`、出力ディレクトリ `dist`、環境変数 `NODE_VERSION` = `22`
3. 保存すると公開され、以後は push のたびに自動で更新される

## B. 手元から直接
```bash
npm ci && npm run build
npx wrangler pages deploy dist --project-name world-penalty-cup
```
初回は Cloudflare へのログインが必要です。

## 補足
- `public/_headers` がキャッシュを設定します。ハッシュ付きの JS / CSS / フォントは長期キャッシュ、`sw.js` は毎回確認。
- 更新を公開すると、遊んでいる人には「新しいバージョンがあります」と表示され、押すと切り替わります。
- セーブデータは端末のブラウザ内(LocalStorage)にあり、ドメインを変えると引き継がれません。
