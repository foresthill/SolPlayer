# リリース手順ランブック（SolPlayer Tune 全ストア）

新バージョンを3ストアに展開する際の手順。上から順にやれば抜けがない。

## 0. リポジトリ側（共通の土台）

1. `apps/extension/src/content.ts` を変更
2. **バージョンを両方上げる**: `apps/extension/package.json` と `public/manifest.json`
3. E2E 3スイートを全PASSさせる（デスクトップ / 状態同期 / iOSレートモード。
   ScriptProcessorタップ＋ゼロクロス実測）
4. PR → マージ → Actionsの `extension-release` ワークフローを version入力で実行
   （GitHub Releasesに配布zipができる。`pnpm package` でローカル生成も可）

## 1. Chrome Web Store（5分）

- https://chrome.google.com/webstore/devconsole → SolPlayer Tune →
  パッケージ → 「新しいパッケージをアップロード」→ chrome用zip → 審査に送信
- リリースノート欄は無い。審査は通常1〜3日、公開後は自動更新で配布される

## 2. AMO / Firefox（10分）

- 手順詳細: **docs/mobile-firefox.md の「AMO提出チートシート」**を参照
- 要点: firefox用zip / Firefox+Android両チェック / Androidテスト済み=Yes /
  **ソース提出は常にYes**（GitHubのmain.zip＋定型ビルド手順）/ Version Notes日英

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
- フェーズ1: GitHub ActionsでCWS/AMOへの提出を自動化
  （Chrome Web Store API / AMO APIのキーをGitHub Secretsに登録して実装）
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
