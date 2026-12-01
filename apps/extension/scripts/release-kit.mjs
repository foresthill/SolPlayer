// リリース提出キットを生成する:
//   artifacts/solplayer-source.zip   (AMOソース提出用・リポジトリ全体)
//   artifacts/SUBMISSION-v<ver>.md   (3ストア分の手順＋リリースノートまとめ)
// 事前に pack.mjs（pnpm run package）で artifacts/ とzipが生成されている前提。
// リリースノートは docs/release-notes.md の「## v<ver>」節から取り込む。
// 節が無い場合はエラーで止める（3版ノートの書き忘れ防止）。
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const ext = resolve(import.meta.dirname, '..');
const root = resolve(ext, '../..');
const artifacts = resolve(ext, 'artifacts');

const version = JSON.parse(
  readFileSync(resolve(ext, 'public/manifest.json'), 'utf8')
).version;

if (!existsSync(resolve(artifacts, 'solplayer-tune-chrome.zip'))) {
  console.error('NG: artifacts/にzipがありません。先に pnpm run package を実行してください');
  process.exit(1);
}

// リリースノート節の抽出
const notesPath = resolve(root, 'docs/release-notes.md');
const notes = readFileSync(notesPath, 'utf8');
const m = notes.match(
  new RegExp(`^## v${version.replaceAll('.', '\\.')}\\b[^\n]*\n([\\s\\S]*?)(?=^## )`, 'm')
);
if (!m) {
  console.error(
    `NG: docs/release-notes.md に「## v${version}」の節がありません。` +
      '3版（CWS/AMO/App Store）のノートを先に追記してください'
  );
  process.exit(1);
}
const section = m[0].trim();

// AMOソース提出用zip（提出バイナリと同一コミットから生成）
const sha = execSync('git rev-parse --short HEAD', { cwd: root }).toString().trim();
execSync(`git archive --format=zip -o "${resolve(artifacts, 'solplayer-source.zip')}" HEAD`, {
  cwd: root,
});

const kit = `# SolPlayer Tune v${version} 提出キット

生成コミット: ${sha} / 生成日: ${new Date().toISOString().slice(0, 10)}

## 同梱物（このリリースの成果物）

- \`solplayer-tune-chrome.zip\` … Chrome Web Store 提出用
- \`solplayer-tune-firefox.zip\` … AMO 提出用
- \`solplayer-source.zip\` … AMO のソースコード提出用（同一コミットから生成）

## 手順ダイジェスト

1. **CWS**: デベロッパーダッシュボード → パッケージ → 新しいパッケージをアップロード →
   審査に送信（リリースノート欄は無い）。cws-publishワークフローが設定済みなら
   Actionsからボタン1つ。
   ⚠ **matches（対応サイト）を増やしたリリースでは、既存ユーザーの拡張は
   新権限を承認するまで自動的に無効化される**（Chromeの仕様）
2. **AMO**: Actions → amo-publish を実行（ノート日英を入力）。手動の場合は
   firefox用zip＋solplayer-source.zip＋下記ビルド手順定型文
3. **iOS**: \`bash apps/extension/scripts/sync-ios.sh\` → Xcodeで両ターゲットの
   Versionを上げてArchive → ASCで下記What's Newを日英に入力

## リリースノート（docs/release-notes.md の該当節）

${section}

## AMO審査員向けビルド手順（定型・毎回同じ）

\`\`\`
Source: the extension lives in apps/extension within this monorepo.
Build requirements: Node.js 22, pnpm 9.
Steps:
  pnpm install
  pnpm --filter @solplayer/extension run build
  pnpm --filter @solplayer/extension run package
The only bundled third-party library is soundtouchjs (from npm).
No minification beyond esbuild's default bundling.
\`\`\`
`;

const out = resolve(artifacts, `SUBMISSION-v${version}.md`);
writeFileSync(out, kit);
console.log(`[release-kit] v${version} の提出キットを生成しました: ${out}`);
