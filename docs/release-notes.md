# リリースノート3版（ストア提出用・コピペ元）

毎リリース、ここに **CWS / AMO / App Store の3版**を追記する（恒久ルール）。
- AMOとApp Storeは日英両方必須
- App Storeは安全な記号のみ（`・` `-`。— • 〜 → は文字エラーになる）
- CWSにはバージョン別ノート欄が無いため、ストア掲載の「説明文」更新案を書く

---

## v0.4.0（2026-12）

### AMO（Version Notes・日英）

日本語:

```
・対応サイトを追加: Suno、Bandcamp、SoundCloud、Spotify、Apple Music、Amazon Music
・サイトごとに安全な変換方式（テンポ維持/再生速度）を自動判定するようになりました
・DRM保護されたメディアで音が消えないよう、接続前に方式を実測判定します
```

English:

```
- Added support for Suno, Bandcamp, SoundCloud, Spotify, Apple Music, and Amazon Music
- Automatically selects the safest conversion method for each site (tempo-preserving pitch shift or playback-rate)
- Probes each media source before connecting, so DRM/CORS-protected audio never goes silent
```

### App Store（このバージョンの新機能・日英）

日本語（Japanese）:

```
・対応サイトを追加（Suno、Bandcamp、SoundCloud、Spotify、Apple Music、Amazon Music）
・サイトごとに安全な変換方式を自動判定するようになりました
・不具合修正と安定性の改善
```

English (U.S.):

```
- Added support for Suno, Bandcamp, SoundCloud, Spotify, Apple Music, and Amazon Music
- Automatically selects the safest conversion method for each site
- Bug fixes and stability improvements
```

### CWS（説明文の更新案・ノート欄は無い）

デベロッパーダッシュボードのストア掲載情報 → 説明の冒頭を以下に差し替え:

```
YouTube・YouTube Music・Suno・Bandcamp・SoundCloud・Spotify・Apple Music・Amazon Musicの音声を、その場でリアルタイムに432Hz等へ変換して聴くための拡張機能です。保存・ダウンロード・データ収集は一切しません。

サイトごとに安全な変換方式を自動判定します。テンポを保ったままピッチだけ変換できるサイトではテンポ維持方式、DRM保護されたサイトでは再生速度方式（432Hzで約1.8%ゆっくり）に自動で切り替え、どちらの方式かをパネルに表示します。
```

---

## 過去バージョン

v0.2.6以前のノートは各ストアの提出履歴を参照（本ファイルはv0.4.0から運用開始）。
