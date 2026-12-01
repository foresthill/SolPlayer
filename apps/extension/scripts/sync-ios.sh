#!/usr/bin/env bash
# iOS(Xcode)プロジェクトへ最新のdistを同期し、バージョンを検証する。
# 用途: Archiveの前に必ずこれを実行する（コピー漏れ事故の再発防止）。
# 実行: リポジトリのどこからでも bash apps/extension/scripts/sync-ios.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
EXT="$ROOT/apps/extension"
RES="$ROOT/apps/extension-ios/SolPlayer Tune/SolPlayer Tune Extension/Resources"

if [ ! -d "$RES" ]; then
  echo "NG: Resourcesが見つかりません: $RES"
  echo "    （このスクリプトはXcodeプロジェクトのあるMacで実行してください）"
  exit 1
fi

echo "== pnpm build =="
(cd "$EXT" && pnpm build)

echo "== dist/ → Resources/ コピー =="
cp -R "$EXT/dist/." "$RES/"

SRC_VER=$(python3 -c "import json;print(json.load(open('$EXT/public/manifest.json'))['version'])")
DST_VER=$(python3 -c "import json;print(json.load(open('$RES/manifest.json'))['version'])")

echo "ソース側: $SRC_VER / Resources側: $DST_VER"
if [ "$SRC_VER" != "$DST_VER" ]; then
  echo "NG: バージョン不一致。コピーに失敗しています"
  exit 1
fi

# 変数の直後に日本語を続けるとmacOSのbash 3.2が変数名を誤解釈するため波括弧必須
echo "OK: Resourcesはv${DST_VER}です。Xcodeで両ターゲットのVersionを上げてArchiveしてください"
