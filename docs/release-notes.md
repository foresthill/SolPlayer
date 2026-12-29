# リリースノート3版（ストア提出用・コピペ元）

毎リリース、ここに **CWS / AMO / App Store の3版**を追記する（恒久ルール）。
- AMOとApp Storeは日英両方必須
- App Storeは安全な記号のみ（`・` `-`。— • 〜 → は文字エラーになる）
- CWSにはバージョン別ノート欄が無いため、ストア掲載の「説明文」更新案を書く

---

## v0.6.0（2026-12）

多言語化（en/ja）。UIとmanifestを英語対応し、default_locale=enで
英語圏の検索・ユーザーにリーチする。パネル文言はブラウザ言語で自動切替。

### AMO（Version Notes・日英）

日本語:

```
・パネルと説明文が英語に対応しました（ブラウザの言語設定に合わせて日本語/英語を自動切替）
```

English:

```
- The panel and descriptions are now available in English (automatically follows your browser language)
```

### App Store（このバージョンの新機能・日英）

日本語（Japanese）:

```
・パネル表示が英語に対応しました（端末の言語設定に応じて自動切替）
・安定性の改善
```

English (U.S.):

```
- The panel is now available in English (follows your device language)
- Stability improvements
```

### CWS / AMO 英語掲載文（ダッシュボードで英語ロケールを追加して貼る）

**概要（AMO Summary / 短文）:**

```
Convert audio on YouTube and other supported music sites to 432/444(C=528)/437 Hz and more in real time, entirely in your browser. No downloading, no recording, no data collection.
```

**説明文（CWS英語説明 / AMO英語Description・ブランド羅列なし）:**

```
Listen to the music you're already playing at 432 Hz, converted in real time, right in your browser. Free, no account, zero data collection, and nothing is ever saved or downloaded.

A "440Hz" button appears on the playback page. One tap switches the tuning: presets for 440 (standard) / 432 / 437 / 444 Hz. With 444 Hz tuning, the note C5 lands exactly on 528 Hz. You can also enter a custom frequency (200-999 Hz, up to 10 decimal places) and save your own presets.

It works on YouTube and other major music sites, and automatically picks the safest conversion method for each site: a tempo-preserving pitch shift where possible, or the playback-rate method (about 1.8% slower at 432 Hz) for DRM-protected media. The panel always tells you which method is active. Full list of supported sites:
https://sol-player-web.vercel.app/tune

- Set 440 Hz to fully bypass processing (original audio untouched)
- Free, no ads, open source: https://github.com/foresthill/SolPlayer
```

### CWS（日本語掲載の変更）

変更なし（英語ロケールの追加のみ）。

## v0.5.0（2026-12）

変換エンジンをAudioWorkletへ刷新（遅延を約半分に短縮）＋取り違え残存バグ修正。

- AudioWorklet（128フレーム処理）で変換し、SoundTouchJS内部の
  「入力16384フレーム待ち」も最小ブロックに差し替え。映像と音のズレが
  約0.2〜0.3秒 → **約0.15秒**に短縮（E2E実測: 切替伝播510ms→236ms）
- 使えない環境では従来のScriptProcessor方式へ自動フォールバック
- プレイヤー要素が差し替わった直後、convertingフラグが残って新要素に
  変換が当たらない実バグを修正（旧E2Eは計測残骸による偽PASSだった）
- iOSは従来どおり速度方式（Worklet無関係）だが、上記バグ修正は効く

### AMO（Version Notes・日英）

日本語:

```
・変換エンジンを刷新し、映像と音のズレ（処理遅延）を約半分に短縮しました（非対応環境では従来方式に自動切替）
・プレイヤーの切り替わり直後に変換が効かないことがある問題を修正しました
```

English:

```
- Rebuilt the conversion engine with AudioWorklet, roughly halving the audio processing delay (falls back to the previous method where unsupported)
- Fixed an issue where conversion could fail to apply right after the player element was replaced
```

### App Store（このバージョンの新機能・日英）

日本語（Japanese）:

```
・プレイヤーの切り替わり直後に変換が効かないことがある問題を修正しました
・安定性の改善
```

English (U.S.):

```
- Fixed an issue where conversion could fail to apply right after the player changed
- Stability improvements
```

### CWS

説明文・プライバシー欄の変更なし。権限の変更もなし（既存ユーザーの
無効化は発生しない）。

## v0.4.2（2026-12）

実機（デスクトップChrome×YouTube）で発見されたバグの修正。ページ内に複数の
video要素があるとき（ホバープレビュー・ミニプレイヤー等）、停止中の要素に
変換を当てたまま実際に鳴っている要素が素通しになり「表示は点灯なのに音は
440Hzのまま」になることがあった。対象選択を「実際に再生中の要素を最優先」に
変更し、変換中に別の要素が再生を始めた場合もplayイベントで即つけ替える。

### AMO（Version Notes・日英）

日本語:

```
・ページ内に複数の動画がある場合（プレビュー等）に、変換が再生中でない動画へ適用されてしまい、音が440Hzのままになることがある問題を修正しました
```

English:

```
- Fixed an issue where, on pages with multiple video elements (such as hover previews), the conversion could attach to a non-playing element, leaving the actual audio unconverted
```

### App Store（このバージョンの新機能・日英）

日本語（Japanese）:

```
・複数の動画があるページで変換が効かないことがある問題を修正しました
```

English (U.S.):

```
- Fixed an issue where conversion could fail to apply on pages with multiple videos
```

### CWS

説明文・プライバシー欄の変更なし（パッケージのアップロードと審査送信のみ）。
権限の変更もないため、既存ユーザーの拡張が無効化されることはない。

## v0.4.1（2026-12・CWS再提出のみ）

v0.4.0がCWSで「キーワードスパム（Yellow Argon）」により不承認となったための
メタデータ修正版。**コード変更なし**。AMO・App Storeはv0.4.0公開済みのため
提出不要（この版はCWSだけに出す）。

### 違反内容と対策（記録）

- 違反箇所: 説明文冒頭の「YouTube・YouTube Music・Suno・Bandcamp・SoundCloud・
  Spotify・Apple Music・Amazon Music」というブランド名の羅列
- 対策: 説明文からブランド名の羅列を排除（YouTubeに1回触れるのみ）。
  対応サイト一覧は /tune ページへ誘導。manifestのdescriptionも同様に修正

### CWS（ストア掲載の説明文・全文差し替え）

```
いま再生している音楽を、その場でリアルタイムに432Hzなどへ変換して聴くための拡張機能です。保存・ダウンロード・データ収集は一切しません。

動画や音楽の再生ページに「♪ 440Hz」ボタンが現れ、ワンタップで変換を切り替えられます。プリセットは440（標準）/ 432 / 437 / 444Hz。444Hz調律ではド（C5）がちょうど528Hzになります。小数第10位まで指定できるカスタム周波数と、マイプリセットの保存にも対応しています。

YouTubeをはじめとする主要な音楽・動画サイトに対応し、サイトごとに安全な変換方式を自動判定します。テンポを保ったままピッチだけを変換できるサイトではテンポ維持方式を、DRM保護されたサイトでは再生速度方式（432Hzで約1.8%ゆっくり）を使い、どちらの方式を使っているかをパネルに表示します。対応サイトの一覧は公式サイトをご覧ください:
https://sol-player-web.vercel.app/tune

・440Hzに戻せば完全に無変換（処理バイパス）
・アカウント不要・広告なし・無料
・ソースコード公開: https://github.com/foresthill/SolPlayer
```

### AMO / App Store

提出しない（v0.4.0のまま）。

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

### CWS（プライバシータブ: ホスト権限の理由・差し替え）

旧文は「YouTube以外のホストへのアクセスは要求しません」と明言しているため、
**追記ではなく全文差し替え**（manifestと矛盾すると審査で引っかかる）:

```
本拡張は対応する音楽・動画サイト（www.youtube.com / m.youtube.com / music.youtube.com / suno.com / bandcamp.com / soundcloud.com / open.spotify.com / music.apple.com / music.amazon.co.jp ほかAmazon Music各国ドメイン）のみにコンテンツスクリプトを挿入します。これが必要な理由は次の2点で、いずれも単一用途（再生中音声のリアルタイムピッチ変換）の実現に不可欠です。

1. 周波数切替ボタンを再生ページ上に表示するため
2. ページ内のvideo/audio要素の音声をブラウザ内でリアルタイムにピッチ変換するため（Web Audio APIでの接続。DRM保護メディアではplaybackRateとpreservesPitchの調整）。この処理は対象ページのDOM上でしか実行できません

ページの閲覧内容・履歴の読み取りや外部への送信は行いません。activeTab等では再生ページ表示時に常時ボタンを表示できないため、上記ホストへのマッチパターンを使用しています。対応サイト以外のホストへのアクセスは要求しません。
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
