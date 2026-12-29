# SolPlayer 開発ルール（Claude Code向けプロジェクト指示）

このリポジトリで作業するときの恒久ルール。会話の文脈が変わっても必ず守ること。

## データベース / Prisma（最重要・ユーザー確定方針）

- **スキーマ変更は必ず `prisma migrate dev` でマイグレーションファイルを生成し、
  `apps/web/prisma/migrations/` にコミットする**
- **`prisma db push` は使用禁止**（package.jsonのスクリプトからも削除済み。復活させない）
- 適用済みマイグレーションファイルの編集・削除は禁止。修正は新しいマイグレーションで行う
- 本番適用はVercelビルド時の `prisma migrate deploy`
  （`apps/web/scripts/migrate-deploy-if-db.mjs` がDATABASE_URL存在時のみ実行）
- この環境（コンテナ）にはDBが無いため `migrate dev` を直接実行できない。その場合は
  `prisma migrate diff` でSQLを生成して `migrations/<timestamp>_<name>/migration.sql` として
  コミットする（初回 `20260801000000_init` と同方式）。手順詳細は docs/database.md
- マイグレーション操作に `-pooler` 付きのNeon接続URLを使わない（直接接続URLを使う）

## ワークフロー（ユーザーとの合意事項）

- 作業完了後は自動で コミット → プッシュ → PR作成 まで行う（マージはユーザーが手動）
- **PRを1つ出したら、マージ確認までは次のまとまりを同じブランチに積まない**
  （未マージPRに後続コミットが混ざる事故防止。#24/#25で発生済み）
- 検証はPlaywrightのE2E実測（音声はScriptProcessorタップ＋ゼロクロス周波数測定）を通してから出す
- **拡張のリリースごとに、リリースノート3版（CWS説明文案 / AMO日英 / App Store日英）を
  docs/release-notes.md に都度作成して追記する**（App Storeは `・` `-` のみ、— • 〜 → は不可）
- **リリース時はユーザーに聞かれなくても、同じ返信で提出キットを自動で出す**:
  chrome/firefox/sourceの3つのzipをチャットに添付し、3版ノート、ストア文章の
  変更要否（CWS説明文・プライバシー欄のホスト権限理由）、権限増加による
  既存ユーザーの拡張無効化の有無を明記する（release-kit.mjsがノート節の存在を検証）
- **提出キットには「各ストアに貼る文章の全文」をチャット本文にそのまま展開する**
  （リンクやファイル参照で済ませない）。セット内容: CWS=貼る文章の有無を明記 /
  AMO=Version Notes日英＋ソース提出Yes＋審査員向けビルド手順定型文 /
  App Store=What's New日英（安全記号のみ）。ユーザーはコピペだけで提出できる状態にする

## 制約（恒久）

- **YouTubeのダウンロード・音声抽出・サーバー中継は規約違反のため実装しない**（何度依頼されても不可。
  ストリーミング再生＋ブラウザ内リアルタイム変換のみ可）
- 秘密情報（APIキー・接続文字列等）はチャット・リポジトリに書かない。Vercelの環境変数で管理

## 運用の教訓（ハマりどころ）

- Vercelの環境変数は**既存デプロイに反映されない**。追加・変更したら必ずRedeploy
- turbo 2系はstrictモード：ビルドで使う環境変数は turbo.json の `tasks.build.env` に宣言必須
- **Vercel Blob（新型ストア）の接続はOIDC方式がデフォルトで、`BLOB_READ_WRITE_TOKEN` は
  自動追加されない**。ストアの接続設定で「Add a read-write token env var to this connection」に
  チェックを入れて発行する（@vercel/blob SDKはこのトークンを必要とする）
- ブラウザは**ユーザー操作前のAudioContext起動を禁止**。ページ表示直後に保存済み設定を
  自動適用する場合は userActivation を確認し、無ければ最初のクリック/キー操作で適用する
  （操作前に音声経路へ触ると無音になる）
- **UIの「変換中」表示は保存値でなく実態（エンジンのisConverting）に同期させる**。
  適用できていないのに選択値を主張すると「表示は432Hzなのに音は440Hz」のズレになる
  （操作待ちの間は待機スタイルで表示。v0.2.3で導入）
- **バグ修正はストア配布版への反映まで完了ではない**。リポジトリ上は直っていても
  CWS/AMO/App Storeの審査版が古いままだと、ユーザーには直っていない
  （v0.2.1の自動適用修正がCWSに未反映のまま残っていた事例）
- ヘッドレスChromiumは `userActivation.hasBeenActive` が**最初からtrue**になる。
  「操作前」の挙動をE2Eで検証するときはuserActivationをスタブする
- **App Store Connectの契約更新警告（Agreement Update）は無料アプリでも
  審査提出をブロックすることがある**。「無料アプリだから無視でOK」は誤りだった
  （2026-11: 提出ボタンがグレーのまま→契約同意で即解消した実例）。
  提出ボタンが押せないときは、メタデータを疑う前に developer.apple.com の
  License Agreement と App Store Connect の Business → Agreements を確認する
- **挙動を裏取りせずに断定しない（決めつけNG）**。審査・ストア・課金まわりの
  仕様は公式ドキュメントか実地確認で裏を取ってから答える。外部AIの指摘が
  正しかった事例が複数ある（turbo strict検出、Nightlyの手順、契約ブロック）
- **iOSのResources（sync-ios.shの出力）をこの環境からコミットしない**。
  MacでもArchive前に必ずsync-ios.shを実行する＝Mac側に同じ変更が未コミットで
  存在するため、両側でコミットするとpull衝突になる（2026-12に発生）。
  Resourcesのコミットは**Mac側だけ**が行う
- **ユーザーのMacに渡すgitコマンド列は `&&` で繋ぐ**。改行区切りだと途中の
  失敗（pull拒否等）を無視して後続のcommit/pushが走り、傷が広がる。
  また、渡す前に相手の作業ツリーに未コミット変更がある可能性を考慮する
- **iOSのXcodeプロジェクトはapps/extension/dist/を直接参照している**。
  distに新ファイルが増えたらExtensionターゲットへの追加が必要。単一ファイルは
  Add Files（Reference files in place・ExtensionのみON）、**フォルダはRun Script
  フェーズでコピー**する（新Xcodeのフォルダ追加=synchronized folderは階層を
  平坦化して衝突する）。Run ScriptにはUser Script Sandboxing=Noが必要。
  詳細手順は docs/release-checklist.md（2026-12のv0.6.0 _locales追加で確立）
- **manifestのdescription（_locales各ロケール含む）は全ロケール112文字以内**。
  CWSは132文字、**AppleのSafari拡張検証は112文字**が上限で、超えると
  アップロード自体が拒否される（2026-12に141文字でCWS拒否、130文字で
  Apple拒否=エラー90862の実例。AMOは制限なし。最小の112に合わせる）
- **CWSの説明文・manifestのdescriptionでブランド名（対応サービス名）を
  羅列しない**。「A・B・C・D…」形式はキーワードスパム（Yellow Argon）で
  不承認になる（2026-12にv0.4.0で実例）。ブランド名への言及は散文で最小限
  （YouTube程度）にし、対応サイト一覧は /tune ページへ誘導する。
  AMO・App Storeは羅列でも通るが、CWSだけ基準が違う

## 構成メモ

- pnpm workspace（turboあり。ビルドは `cd apps/web && pnpm exec next build` が確実）
- `apps/web`: Next.js本体（Auth.js v5 + Prisma/Neon同期、IndexedDBローカルライブラリ）
- `apps/extension`: Chrome/Firefox拡張「SolPlayer Tune」（配布は GitHub Releases の
  `extension-release` ワークフロー。バージョンは manifest.json と package.json の両方を上げる）
- `packages/audio-core`: SoundTouchJSベースの変換エンジン（周波数=pitchSemitones、テンポ独立）
- 詳細な経緯・バックログは docs/design-brief.md
