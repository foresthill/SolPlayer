# リリース手順ランブック（SolPlayer Tune 全ストア）

新バージョンを3ストアに展開する際の手順。上から順にやれば抜けがない。

## 0. リポジトリ側（共通の土台）

1. `apps/extension/src/content.ts` を変更
2. **バージョンを両方上げる**: `apps/extension/package.json` と `public/manifest.json`
3. E2E 3スイートを全PASSさせる（デスクトップ / 状態同期 / iOSレートモード。
   ScriptProcessorタップ＋ゼロクロス実測）
4. PR → マージ → Actionsの `extension-release` ワークフローを version入力で実行
   （GitHub Releasesに配布zipができる。`pnpm package` でローカル生成も可）

## 1. Chrome Web Store（自動・1分 / 手動でも5分）

**自動**: Actionsタブ → **cws-publish** → Run workflow。ビルド→アップロード→
審査提出まで行う（要・下記セットアップ1回）。

**手動**: https://chrome.google.com/webstore/devconsole → SolPlayer Tune →
パッケージ → 「新しいパッケージをアップロード」→ chrome用zip → 審査に送信

- リリースノート欄は無い。審査は通常1〜3日、公開後は自動更新で配布される
- ⚠ 説明文やプライバシー欄（ホスト権限の理由）の変更はAPI不可。
  対応サイトを増やしたリリースでは**ダッシュボードで手動更新**
  （文面は docs/release-notes.md の該当バージョン節にコピペ用あり）
- ⚠ matchesを増やすと既存ユーザーの拡張は新権限承認まで無効化される（Chromeの仕様）

### CWS自動提出のセットアップ（1回だけ）

1. `npx chrome-webstore-upload-keys` を実行すると、Google Cloudプロジェクト作成・
   Chrome Web Store APIの有効化・OAuthクライアント作成・リフレッシュトークン取得まで
   対話形式で案内してくれる（client ID / client secret / refresh token の3つが手に入る）
2. パブリッシャーIDは CWSデベロッパーダッシュボードのアカウント設定
   （またはダッシュボードURLのpublisherIdパラメータ）で確認
3. リポジトリの Settings → Secrets and variables → Actions に登録:
   `CWS_CLIENT_ID` / `CWS_CLIENT_SECRET` / `CWS_REFRESH_TOKEN` / `CWS_PUBLISHER_ID`
4. 初回実行はログを確認する（2026-10にAPIがV2へ移行した直後のため、
   失敗したらエラーレスポンスを添えて相談）

## 2. AMO / Firefox（自動・1分）

GitHubのActionsタブ → **amo-publish** → Run workflow（branch: main）。
リリースノート日英を入力して実行するだけ（省略すると定型文が入る）。
ビルド → 署名提出（公開チャンネル） → ソースzip添付 → 審査員向け
ビルド手順の記入 まで全部ワークフローがやる。

- 事前準備（1回だけ）: https://addons.mozilla.org/developers/addon/api/key/ で
  APIキーを発行し、リポジトリの Settings → Secrets and variables → Actions に
  `AMO_JWT_ISSUER`（JWT issuer）と `AMO_JWT_SECRET`（JWT secret）を登録
- 同じバージョン番号は再提出できない。失敗してやり直すときは
  manifest.jsonのversionを上げてから
- 手動でやる場合の手順は従来どおり **docs/mobile-firefox.md の
  「AMO提出チートシート」**に残してある（Firefox+Android両チェック /
  ソース提出は常にYes＋main.zip＋定型ビルド手順 / Version Notes日英）

## 3. App Store / iOS（30分＋審査1〜2日）

### Mac側

```bash
cd /Users/foresthill/Development/AI-Driven/SolPlayer
git pull
bash apps/extension/scripts/sync-ios.sh
```

sync-ios.sh が「ビルド→Resourcesへコピー→バージョン一致の検証」まで行う。
**最後に `OK: Resourcesはv<新バージョン>` と出たことを確認してからArchiveする**
（2026-11: コピー漏れで古い中身のまま審査を通してしまいiOS 1.2で出し直した事故の再発防止。
手動でやる場合も Archive前に Resources/manifest.json のversionを必ず確認する）

1. Xcodeで `apps/extension-ios/SolPlayer Tune/SolPlayer Tune.xcodeproj` を開く
2. **両ターゲット**（本体＋Extension）の General → Version を新しい番号に
   （Buildも両者で揃える。片方だけだとアップロードで弾かれる）
3. 実行先を「Any iOS Device (arm64)」に → Product → **Archive**
4. Organizer → **Distribute App → App Store Connect → Upload**（署名は自動のまま）

### distにファイルが増えたときのXcode対応（2026-12・v0.6.0の_locales追加で確立）

Xcodeプロジェクトは `Resources/` ではなく **`apps/extension/dist/` を直接参照**している
（content.js / manifest.json / icons / worklet.js）。distに新しいファイルや
フォルダが増えたリリースでは、Extensionターゲットへの追加作業が必要になる。

- **単一ファイル**（worklet.js等）: Resourcesグループ右クリック → Add Files… →
  Action: **Reference files in place** / Targets: **ExtensionのみON** で追加
  （appex直下への平坦コピーで正しい）
- **フォルダ（_locales等）はAdd Filesで追加してはいけない**。
  新Xcode（16/26系）の「Create folders」は synchronized folder という新方式で、
  旧「Create folder references」と見た目は同じ（青フォルダ）なのに
  **リソースの階層を保たず平坦化**する。_localesだと en/ja 両方の
  messages.json がappex直下で衝突し「Multiple commands produce」で
  ビルドが落ちる
- フォルダは**Run Scriptフェーズ**でコピーする（現役の確立手順）:
  Extensionターゲット → Build Phases → ＋ → New Run Script Phase →
  ```
  cp -R "${SRCROOT}/../../extension/dist/_locales" "${TARGET_BUILD_DIR}/${UNLOCALIZED_RESOURCES_FOLDER_PATH}/"
  ```
  将来ロケール（de/fr等）を増やしてもXcode側の作業は不要になる
- Run Scriptを使う場合、**Build Options → User Script Sandboxing を No に**
  しないと cp が「Operation not permitted」で落ちる（Xcode 15+はデフォルトYes）
- **Uploadエラー90858**（missing messages.json for the en locale）が出たら、
  manifestが default_locale を宣言しているのに _locales がappexに入っていない
  サイン。上記のRun Script構成を確認する

### App Store Connect側

1. https://appstoreconnect.apple.com/apps/6800237084 → iOS Appの「＋」→ 新バージョン作成
2. 「このバージョンの新機能」を日英両ロケールに入力
3. ビルドの処理完了（10〜30分、メール通知）後、ビルド欄で選択
   - 暗号化の質問 → 「None of the algorithms mentioned above」
4. 年齢制限の追加質問が出たら回答（Location Sharing / Dating → No）
5. Save → **Add for Review → Submit to App Review**
6. リリース方法は「自動」設定なので、承認後そのまま公開される

### 毎回出る定番エラー2つ（Add for Reviewが押せないとき）

1. **「This build is missing export compliance information」**
   → ビルド行の「Missing Compliance」をクリック →
   「**None of the algorithms mentioned above**」を選択 → Save。
   【恒久対策】Xcodeで**両ターゲット**のInfoタブに
   `App Uses Non-Exempt Encryption`（キー名 `ITSAppUsesNonExemptEncryption`）
   を **NO** で追加しておくと、以後この質問自体が出なくなる
2. **「What's New in This Version - This field is required」（日英両方）**
   → バージョンページ右上の言語切替で **Japanese と English (U.S.) の両方**に
   「このバージョンの新機能」を入力する（片方だけだとエラーが残る）。
   テンプレ:
   - 日: `・（変更内容を箇条書き）`
   - 英: `- (change summary in bullet points)`
   ※記号は `・` `-` が安全（— • 〜 → は文字エラーになる）

## ハマったときは

- **提出ボタンがグレー** → メタデータより先に契約（developer.apple.comの
  License Agreement / ASCのBusiness → Agreements）を確認（CLAUDE.md教訓）
- 掲載テキストの保存エラー → 記号が原因（— • 〜 → ♪ はASCII相当に置換）
- **リポジトリの修正はストア反映まで完了ではない**（CLAUDE.md教訓）

## 自動化ロードマップ（やりたくなったら）

- フェーズ0（済）: sync-ios.sh でビルド〜コピー〜検証を1コマンド化
- フェーズ1a（済）: GitHub ActionsでAMOへの提出を自動化（amo-publish.yml。
  web-ext signがビルド・署名提出・ソースzip・審査メモまで実施）
- フェーズ1b（済・要セットアップ）: cws-publish.yml でCWS提出を自動化
  （Chrome Web Store API V2。上記セットアップでSecrets登録後に使用可）
- フェーズ1c（済）: extension-release.yml が提出キット
  （3つのzip＋SUBMISSION-v*.md）をGitHub Releaseに自動添付
- フェーズ2: Xcode Cloud（無料枠25h/月）でiOSを「push→TestFlight」に
- 前提: `apps/extension-ios`（Xcodeプロジェクト）をgit管理に入れること。
  現状はMac上にのみ存在し、バックアップもCI連携もできない

## 期限付きの予告（Appleからの警告）

- **2027年4月以降のアップロードには iOS 27 SDK（Xcode 27）が必須**
  （2026-11時点のビルドはiOS 26.5 SDK。警告のみで当面は影響なし）。
  その時期に更新する際は、先にXcodeを27へアップデートしてからArchiveする。
  Xcodeの大型更新はディスクを10〜20GB消費するため、DerivedData削除・
  ゴミ箱空け・古いシミュレータランタイム削除（`xcrun simctl runtime delete`）
  を先に行うこと
- 年齢制限の追加質問（Location Sharing / Dating）は2027年1月15日までに回答
  （次のバージョン提出時に出てきたら両方No）
