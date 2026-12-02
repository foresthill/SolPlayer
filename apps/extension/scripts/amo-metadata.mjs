// AMO提出用メタデータJSONを生成する（.github/workflows/amo-publish.yml から使用）。
// 引数: 出力先パス。環境変数 NOTES_JA / NOTES_EN が空なら定型文を使う。
// approval_notes（審査員向けビルド手順）は毎回同じ定型文を自動添付する。
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const out = process.argv[2];
if (!out) {
  console.error('usage: node amo-metadata.mjs <output.json>');
  process.exit(1);
}

const manifest = JSON.parse(
  readFileSync(resolve(import.meta.dirname, '../public/manifest.json'), 'utf8')
);
const v = manifest.version;

const ja = process.env.NOTES_JA?.trim() || `・v${v}: 不具合修正と改善`;
const en = process.env.NOTES_EN?.trim() || `- v${v}: Bug fixes and improvements`;

const metadata = {
  version: {
    release_notes: { ja, 'en-US': en },
    approval_notes: [
      'Source: the extension lives in apps/extension within this monorepo.',
      'Build requirements: Node.js 22, pnpm 9.',
      'Steps:',
      '  pnpm install',
      '  pnpm --filter @solplayer/extension run build',
      '  pnpm --filter @solplayer/extension run package',
      'The signed package equals apps/extension/dist-firefox',
      '(same content as artifacts/solplayer-tune-firefox.zip).',
      'The only bundled third-party library is soundtouchjs (from npm).',
      "No minification beyond esbuild's default bundling.",
    ].join('\n'),
  },
};

writeFileSync(out, JSON.stringify(metadata, null, 2));
console.log(`[amo] v${v} のメタデータを書き出しました: ${out}`);
