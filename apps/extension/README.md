# SolPlayer Tune（Chrome拡張・プロトタイプ）

YouTube・Suno・Bandcampなどのページに「♪ 440Hz」トグルボタンを注入し、**その場で432Hz/444Hzに変換して聴ける**Chrome拡張。

## 対応サイト（v0.4.0）

| サイト | 対応ドメイン | 変換方式 |
| --- | --- | --- |
| YouTube | www.youtube.com / m.youtube.com | ピッチのみ（テンポ維持） |
| YouTube Music | music.youtube.com | ピッチのみ（テンポ維持） |
| Suno | suno.com / *.suno.com | 自動判定（下記） |
| Bandcamp | bandcamp.com / アーティスト名.bandcamp.com | 自動判定（下記） |
| SoundCloud | soundcloud.com / *.soundcloud.com | 自動判定（下記） |
| Spotify | open.spotify.com（Webプレイヤー） | 再生速度方式（DRMのため） |
| Apple Music | music.apple.com | 再生速度方式（DRMのため） |
| Amazon Music | music.amazon.co.jp / .com ほか主要リージョン | 再生速度方式（DRMのため） |

- iOS（Safari機能拡張）では全サイト再生速度方式（WebKitの制約。下記参照）
- Spotify等のDRM保護ストリームは、ブラウザの仕様上**どのツールでも**Web Audioに
  音声を取り出せない（テンポ維持変換は原理的に不可能）。`playbackRate`はDRMと
  無関係に効くため、速度方式で変換する
- 対象はブラウザのWebプレイヤーのみ（ネイティブアプリには拡張は届かない）

### 変換方式はメディアごとに自動判定する

CORS制限のある音源を`createMediaElementSource`に接続すると**音が永久に
消える**（タブを開き直すまで無音）ため、接続前に安全性を実測して方式を選ぶ:

1. **DRM（EME, `mediaKeys`）検出** → 再生速度方式（Web Audioに音声が流れないため）
2. **blob: / data: / 同一オリジン** → ピッチのみ方式（テンポ維持）
3. **クロスオリジン** → CORSで読めるかfetchで実測し、読めるなら
   `crossorigin="anonymous"`を付けて読み直して（再生位置・再生状態は引き継ぐ）
   ピッチのみ方式へ昇格。読めなければ再生速度方式
4. 判定結果はパネルの注意書きに正直に表示する（どちらの方式かが分かる）

再生速度方式は432Hzで約1.8%ゆっくりになるが、映像も同期するためリップシンクの
ズレはなく、DRMにも効く（有料競合の多サービス対応も実体はこの方式）。

## 仕組み（タブキャプチャ不要のブレイクスルー）

`createMediaElementSource(video)` でページ内の`<video>`要素の音声出力を
**丸ごとWeb Audioへ付け替え**、SoundTouchでピッチのみ変換して出力する。
v0.5.0からは変換を**AudioWorklet**（128フレーム処理）で行い、使えない
環境では従来のScriptProcessor方式へ自動フォールバックする。

- 元音との二重再生が**構造的に起きない**（要素の直接出力自体が無くなるため）
- タブキャプチャ・共有ダイアログ・消音フラグ・タブの行き来がすべて不要
- 映像はそのまま見える（**仕様: 音声の処理遅延ぶんリップシンクがずれる。AudioWorkletで約0.15秒、フォールバック時は約0.2〜0.3秒**。リアルタイムのピッチ変換に必要なバッファのためで、不具合ではない。パネル内にも明記）
- 音声データは保存しない（リアルタイム処理のみ。ダウンロード機能なし）
- 440Hz（変換オフ）時は素通しバイパス（遅延・負荷ゼロ）

### iOS（Safari機能拡張）だけは再生速度方式

iOSのWebKitはMSE/HLS再生の`<video>`に対して`createMediaElementSource`の
付け替えが効かない（元音が素通しのまま）ため、iOSでは自動的に
`playbackRate = 目標Hz/440` ＋ `preservesPitch = false` の**再生速度方式**へ
フォールバックする。432Hzで約1.8%ゆっくりになるが、映像も同期するので
リップシンクのズレはゼロ。ビルド・実機インストール手順は
[docs/mobile-safari.md](../../docs/mobile-safari.md) を参照。

## 検証済み（E2E実測）

- 440Hz正弦波の動画 → 変換ON → **出力432.00Hz / 444.01Hz を実測確認**
- バイパス復帰・変換再開・トグルUI注入も確認
- v0.3.0: 方式の自動判定をE2Eで実測確認（同一オリジン→ピッチのみ /
  CORS可クロスオリジン→昇格してピッチのみ / CORS不可→速度方式でWeb Audio
  非接続（無音化事故の構造的回避） / DRM検出→速度方式 / `<audio>`要素対応）
- v0.4.0: SPA曲切替で後からDRMが現れても判定キャッシュを素通りせず速度方式へ
  切り替えること、DRMサイトでのサイト側速度リセットの自己修復を実測確認

## 使い方（開発版の読み込み）

```bash
cd apps/extension
pnpm build        # dist/ が生成される
```

1. Chromeで `chrome://extensions` を開く
2. 右上「デベロッパーモード」をON
3. 「パッケージ化されていない拡張機能を読み込む」→ `apps/extension/dist` を選択
4. YouTubeの視聴ページを開くと動画の下に「♪ 440Hz」ボタンが出る（視聴ページ以外では右下固定）
5. 保存済みの周波数（440以外）はページを開くと自動適用される。ブラウザの制約で
   最初のクリック/キー操作（または操作後の再生開始）まで変換を開始できないため、
   それまでボタンは**破線枠の待機表示**になり、変換が実際に効くとグラデ表示に変わる
   （表示と実際の音がズレないよう、実態に同期させている）
6. クリックでチューニングパネルが開く:
   - 公式プリセット（440 標準 / 432 / 444）をワンタップで適用
   - 詳細カスタム: 小数第10位までの任意周波数を「適用」
   - 「保存」でマイプリセットに記録（×で削除、ブラウザに保存）

パネルはSolPlayer本体と同じオーロラ×ガラスの意匠。公式プリセットの候補は
`src/content.ts` の `OFFICIAL_PRESETS` に1行足すだけで追加できる。

## 今後の課題

- SolPlayer本体との連携（周波数設定・マイプリセットの共有）
- Chromeウェブストアでの配布パッケージ化

## ライセンスと帰属

- 本拡張はピッチ変換に [SoundTouchJS](https://github.com/cutterbl/SoundTouchJS)
  （LGPL-2.1）をバンドルしている。本リポジトリはソースを公開しており、
  上記READMEのビルド手順でライブラリを差し替えた再ビルドが可能
- `playbackRate` / `preservesPitch` / Web Audio はW3C標準APIを使用
