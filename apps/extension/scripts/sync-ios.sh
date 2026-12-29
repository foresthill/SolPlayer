#!/usr/bin/env bash
# iOS(Xcode)プロジェクトへ最新のdistを同期し、バージョンを検証する。
# 用途: Archiveの前に必ずこれを実行する（コピー漏れ事故の再発防止）。
# 実行: リポジトリのどこからでも bash apps/extension/scripts/sync-ios.sh
#
# gitの整合性もこのスクリプトが面倒を見る:
#   1) 実行前にorigin/mainとの差を検査（遅れていたら手順を出して停止）
#   2) 同期成功後、Resourcesの変更を自動でコミット＆プッシュ
#      （Resourcesのコミットは「sync-ios.shを実行した機械＝Mac」だけが行う運用。
#       クラウド環境で検証目的に実行する場合は SOLPLAYER_NO_COMMIT=1 を付ける）
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
EXT="${ROOT}/apps/extension"
RES="${ROOT}/apps/extension-ios/SolPlayer Tune/SolPlayer Tune Extension/Resources"

if [ ! -d "${RES}" ]; then
  echo "NG: Resourcesが見つかりません: ${RES}"
  echo "    （このスクリプトはXcodeプロジェクトのあるMacで実行してください）"
  exit 1
fi

echo "== git整合性チェック =="
if git -C "${ROOT}" fetch origin main 2>/dev/null; then
  BEHIND="$(git -C "${ROOT}" rev-list --count HEAD..origin/main)"
  if [ "${BEHIND}" != "0" ]; then
    echo "NG: ローカルがorigin/mainより${BEHIND}コミット遅れています。"
    echo "    次を実行してから、このスクリプトを再実行してください:"
    echo "    git pull --no-rebase --no-edit"
    exit 1
  fi
  echo "OK: origin/mainに追いついています"
else
  echo "注意: originにアクセスできません（オフライン？）。整合性チェックをスキップします"
fi

echo "== 依存関係の同期 =="
# git pull後はesbuild等のバイナリ構成が変わっていることがあるため毎回確認する
# （最新なら数秒で終わる。2026-12にMacで esbuild: No such file or directory が発生）
(cd "${ROOT}" && pnpm install --frozen-lockfile)

echo "== pnpm build =="
(cd "${EXT}" && pnpm build)

echo "== dist/ → Resources/ コピー =="
cp -R "${EXT}/dist/." "${RES}/"

SRC_VER=$(python3 -c "import json;print(json.load(open('${EXT}/public/manifest.json'))['version'])")
DST_VER=$(python3 -c "import json;print(json.load(open('${RES}/manifest.json'))['version'])")

echo "ソース側: ${SRC_VER} / Resources側: ${DST_VER}"
if [ "${SRC_VER}" != "${DST_VER}" ]; then
  echo "NG: バージョン不一致。コピーに失敗しています"
  exit 1
fi

if [ "${SOLPLAYER_NO_COMMIT:-0}" = "1" ]; then
  echo "SOLPLAYER_NO_COMMIT=1 のためコミットをスキップします"
elif git -C "${ROOT}" status --porcelain -- "${RES}" | grep -q .; then
  echo "== Resourcesの変更をコミット =="
  git -C "${ROOT}" add -- "${RES}"
  git -C "${ROOT}" commit -m "iOS Resourcesをv${SRC_VER}に同期"
  if git -C "${ROOT}" push origin HEAD 2>/dev/null; then
    echo "OK: コミットしてプッシュしました"
  else
    echo "注意: プッシュできませんでした（コミットは済んでいます）。あとで git push してください"
  fi
else
  echo "Resourcesに変更はありません（コミット不要）"
fi

# 変数の直後に日本語を続けるとmacOSのbash 3.2が変数名を誤解釈するため波括弧必須
echo "OK: Resourcesはv${DST_VER}です。Xcodeで両ターゲットのVersionを上げてArchiveしてください"
