/**
 * SolPlayer Tune - コンテンツスクリプト
 *
 * 対応サイト（YouTube / YouTube Music / Suno / Bandcamp）の<video>/<audio>
 * 要素の音声を createMediaElementSource でWeb Audioへ引き込み、
 * SoundTouchでリアルタイムにピッチのみ変換する。
 *
 * v0.3.0: サイトごとに使える方式を自動判定する。
 * - DRM(EME)あり → 再生速度方式（Web Audioでは誰にも処理できないため）
 * - blob:/同一オリジン → ピッチのみ方式（テンポ維持）
 * - クロスオリジン → CORSを実測プローブし、可能ならcrossorigin属性を
 *   付けて読み直してピッチのみ方式へ昇格。不可なら再生速度方式
 *   （CORS不可の音源にcreateMediaElementSourceを使うと音が永久に
 *    無音化するため、昇格の成否を確かめてからでないと接続しない）
 *
 * この方式のポイント:
 * - createMediaElementSourceは要素の音声出力を「完全に」Web Audioへ
 *   付け替えるため、元音との二重再生が構造的に起きない
 * - タブキャプチャ・共有ダイアログ・消音フラグが一切不要
 * - 音声データは保存しない（リアルタイム処理のみ）
 * - DRM(EME)保護コンテンツ（購入映画等）はブラウザ仕様により無音になる
 *   → その場合は自動でバイパス（440Hz）に戻す
 *
 * iOS(iPadOS含む)のWebKitでは、MSE/HLSで再生される<video>に対して
 * createMediaElementSourceの音声付け替えが効かず、元音が素通しのまま
 * 変換されない。そのためiOSでは「再生速度方式」（レコードの回転数を
 * 変えるのと同じ原理: playbackRate = 目標Hz/440, preservesPitch = false）
 * で変換する。再生が hz/440 倍（432Hzで約1.8%遅く）になるが、映像も
 * 同じだけ遅くなるためリップシンクのズレは起きない。
 */

import { SoundTouch, SimpleFilter, getWebAudioNode } from 'soundtouchjs';

/* ---------- UI文言のi18n（ブラウザ言語がja系なら日本語、それ以外は英語） ----------
 * manifestのname/descriptionは_locales（chrome.i18n標準機構）で、
 * パネルUIはこの内蔵テーブルで切り替える（テストハーネスでも決定的に動く） */
type Lang = 'ja' | 'en';
const LANG: Lang = /^ja(-|$)/i.test(navigator.language) ? 'ja' : 'en';
const MSG = {
  standard440: { ja: '440Hz 標準', en: '440Hz Standard' },
  close: { ja: '閉じる', en: 'Close' },
  closeAria: { ja: 'チューニングパネルを閉じる', en: 'Close the tuning panel' },
  myPresets: { ja: 'マイプリセット', en: 'My presets' },
  customTitle: {
    ja: '詳細カスタム（小数第10位まで）',
    en: 'Custom frequency (up to 10 decimals)',
  },
  placeholder: { ja: '例: 432.0981', en: 'e.g. 432.0981' },
  inputAria: { ja: 'カスタム周波数(Hz)', en: 'Custom frequency (Hz)' },
  apply: { ja: '適用', en: 'Apply' },
  save: { ja: '保存', en: 'Save' },
  deleteTitle: { ja: 'このプリセットを削除', en: 'Delete this preset' },
  noMedia: { ja: '再生中のメディアがありません', en: 'No media is playing' },
  titleOff: {
    ja: 'クリックでチューニング設定（SolPlayer Tune）',
    en: 'Click to open tuning settings (SolPlayer Tune)',
  },
  noteIos: {
    ja: '440Hzで無変換に戻ります。音声の保存はしません。iOSでは再生速度方式で変換するため、再生がわずかに変わります（432Hzで約1.8%ゆっくり。映像も同期するのでズレは生じません）。',
    en: 'Set 440Hz to fully restore the original audio. Nothing is saved. On iOS, conversion uses the playback-rate method, so playback changes slightly (about 1.8% slower at 432Hz; the video stays in sync, so there is no lip-sync drift).',
  },
  noteRate: {
    ja: '440Hzで無変換に戻ります。音声の保存はしません。このサイトでは再生速度方式で変換します（432Hzで約1.8%ゆっくり。DRM保護・CORS制限のあるメディアで音が消えるのを防ぐための方式です）。',
    en: 'Set 440Hz to fully restore the original audio. Nothing is saved. On this site, conversion uses the playback-rate method (about 1.8% slower at 432Hz) to keep DRM/CORS-restricted media from going silent.',
  },
  noteSp: {
    ja: '440Hzで無変換に戻ります。音声の保存はしません。変換中は処理の都合上、映像より音が約0.2〜0.3秒遅れます（音楽用途では実用上問題ありません）。',
    en: 'Set 440Hz to fully restore the original audio. Nothing is saved. While converting, the audio lags the video by about 0.2-0.3s due to real-time processing (not a problem for music listening).',
  },
  noteWorklet: {
    ja: '440Hzで無変換に戻ります。音声の保存はしません。変換中は処理の都合上、映像より音がわずか（約0.15秒）に遅れます（音楽用途では実用上問題ありません）。',
    en: 'Set 440Hz to fully restore the original audio. Nothing is saved. While converting, the audio lags the video slightly (about 0.15s) due to real-time processing (not a problem for music listening).',
  },
} as const;
function t(key: keyof typeof MSG): string {
  return MSG[key][LANG];
}

/** 公式プリセット。候補を増やすときはここに1行足すだけでUIに反映される */
const OFFICIAL_PRESETS: ReadonlyArray<{ hz: number; label: string }> = [
  { hz: 440, label: '' }, // 440はビルド時にt('standard440')を使う
  { hz: 432, label: '432Hz' },
  { hz: 437, label: '437Hz' },
  { hz: 444, label: '444Hz' },
];
const BASE_HZ = 440;
const MIN_HZ = 200;
const MAX_HZ = 999;
const MAX_MY_PRESETS = 12;
const STORAGE_KEY = 'solplayer-tune-hz';
const PRESETS_KEY = 'solplayer-tune-presets';
const CAPTURE_BUFFER = 4096;
const OUTPUT_BUFFER = 4096;
/** ジッタ吸収のプリバッファ（低遅延優先で本体アプリより小さめ ≒0.17s@48kHz） */
const PRIME_FRAMES = 8192;

function toSemitones(baseHz: number, targetHz: number): number {
  return 12 * Math.log2(targetHz / baseHz);
}

/**
 * 拡張のバージョン（manifestから実行時に取得）。
 * パネルに表示することで、実機でどのバージョンが動いているかを
 * 確認できるようにする（E2E・サポート・ストア審査版の検証用）。
 */
const VERSION: string = (() => {
  try {
    const api = (
      globalThis as unknown as {
        browser?: { runtime?: { getManifest?: () => { version?: string } } };
        chrome?: { runtime?: { getManifest?: () => { version?: string } } };
      }
    );
    return (
      (api.browser ?? api.chrome)?.runtime?.getManifest?.()?.version ?? ''
    );
  } catch {
    return '';
  }
})();

/** iOS/iPadOS判定（iPadのデスクトップ表示はMac+タッチ有りとして名乗る） */
const IS_IOS =
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/** preservesPitchのベンダー差異吸収用 */
type PitchControlledMedia = HTMLMediaElement & {
  preservesPitch?: boolean;
  webkitPreservesPitch?: boolean;
};

/** ライブ入力のリングキュー（本体アプリのLiveStreamSourceと同方式） */
class StreamQueue {
  private queue: Float32Array[] = [];
  private readFrames = 0;
  private available = 0;
  private primed = false;

  push(interleaved: Float32Array): void {
    this.queue.push(interleaved);
    this.available += interleaved.length / 2;
    // 2秒を超えたら古い方を捨てて遅延の蓄積を防ぐ
    while (this.available > 96000 && this.queue.length > 1) {
      const dropped = this.queue.shift()!;
      this.available -= dropped.length / 2 - this.readFrames;
      this.readFrames = 0;
    }
  }

  extract(target: Float32Array, numFrames: number): number {
    if (!this.primed) {
      if (this.available < PRIME_FRAMES) return 0;
      this.primed = true;
    }
    let written = 0;
    while (written < numFrames && this.queue.length > 0) {
      const head = this.queue[0];
      const headFrames = head.length / 2 - this.readFrames;
      const take = Math.min(headFrames, numFrames - written);
      target.set(
        head.subarray(this.readFrames * 2, (this.readFrames + take) * 2),
        written * 2
      );
      written += take;
      this.readFrames += take;
      if (this.readFrames * 2 >= head.length) {
        this.queue.shift();
        this.readFrames = 0;
      }
    }
    this.available -= written;
    if (this.available === 0) this.primed = false;
    return written;
  }
}

/** AudioWorkletモジュールのURL。拡張として動いていれば runtime.getURL、
 * テストハーネスでは window.__solplayerWorkletUrl で注入できる。
 * どちらも無ければ null（= ScriptProcessor方式へフォールバック） */
function workletModuleUrl(): string | null {
  try {
    const api = globalThis as unknown as {
      browser?: { runtime?: { getURL?: (p: string) => string } };
      chrome?: { runtime?: { getURL?: (p: string) => string } };
    };
    const url = (api.browser ?? api.chrome)?.runtime?.getURL?.('worklet.js');
    if (url) return url;
  } catch {
    // 拡張コンテキスト外
  }
  const injected = (window as unknown as { __solplayerWorkletUrl?: string })
    .__solplayerWorkletUrl;
  return injected ?? null;
}

class TuneEngine {
  private ctx: AudioContext | null = null;
  private source: MediaElementAudioSourceNode | null = null;
  private captureNode: ScriptProcessorNode | null = null;
  private outputNode: ScriptProcessorNode | null = null;
  private muteGain: GainNode | null = null;
  private soundtouch: InstanceType<typeof SoundTouch> | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private workletReady: Promise<boolean> | null = null;
  private workletReadyCtx: AudioContext | null = null;
  private backend: 'worklet' | 'scriptprocessor' | null = null;
  /** setFrequency呼び出しの世代。engage中のawait後に状態が変わって
   * いないかの確認に使う（古い適用が新しい適用を上書きしない） */
  private opSeq = 0;
  private video: HTMLMediaElement | null = null;
  private converting = false;

  /* ---- 再生速度方式（iOSフォールバック） ---- */
  private rateMode = IS_IOS;
  /** サイト/ユーザーが選んだ素の再生速度（この上に変換倍率を掛ける） */
  private baseRate = 1;
  private rateRatio = 1;
  /** 自分で設定した速度（ratechangeイベントの自他判定に使う） */
  private expectedRate: number | null = null;

  private onRateChange = (): void => {
    const video = this.video;
    if (!video) return;
    if (
      this.expectedRate !== null &&
      Math.abs(video.playbackRate - this.expectedRate) < 1e-6
    ) {
      return; // 自分の変更
    }
    // サイト/ユーザーによる速度変更 → 基準速度を取り込み、倍率を掛け直す
    this.baseRate = video.playbackRate;
    if (this.rateRatio !== 1) this.applyRate(video);
  };

  private applyRate(video: HTMLMediaElement): void {
    const v = video as PitchControlledMedia;
    // 倍率1(=440Hz)なら素の状態へ戻す
    v.preservesPitch = this.rateRatio === 1;
    v.webkitPreservesPitch = this.rateRatio === 1;
    this.expectedRate = this.baseRate * this.rateRatio;
    video.playbackRate = this.expectedRate;
  }

  private detachRateVideo(): void {
    const video = this.video;
    if (!video) return;
    video.removeEventListener('ratechange', this.onRateChange);
    const v = video as PitchControlledMedia;
    v.preservesPitch = true;
    v.webkitPreservesPitch = true;
    this.expectedRate = this.baseRate;
    video.playbackRate = this.baseRate;
  }

  private setFrequencyByRate(video: HTMLMediaElement, hz: number): boolean {
    if (this.video !== video) {
      this.detachRateVideo();
      this.video = video;
      this.baseRate = video.playbackRate > 0 ? video.playbackRate : 1;
      video.addEventListener('ratechange', this.onRateChange);
    }
    this.rateRatio = hz / BASE_HZ;
    this.converting = hz !== BASE_HZ;
    this.applyRate(video);
    return true;
  }

  /** ユーザー操作（ジェスチャ）前でも安全に適用できるモードか */
  isRateMode(): boolean {
    return this.rateMode;
  }

  /** いま実際に変換が効いているか（UI表示を実態に同期させるために使う） */
  isConverting(): boolean {
    return this.converting;
  }

  /**
   * レートモードの自己修復。サイト側が動画ソースの読み込み直し等で
   * preservesPitch を初期値(true)に戻すと、速度だけ変わってピッチが
   * 変わらない「表示は432Hz・音は440Hz」状態になる（preservesPitchの
   * リセットはイベントが発生しないため ratechange では検知できない）。
   * 冪等な貼り直しなので、再生開始・メタデータ読込・DOM監視から
   * 何度呼んでも副作用はない。
   */
  reassertRate(): void {
    if (!this.rateMode || !this.converting || !this.video) return;
    this.applyRate(this.video);
  }

  /** テスト用: 変換方式を強制切替（切替前に現在の変換は解除する） */
  setRateMode(on: boolean): void {
    if (this.rateMode === on) return;
    // BASE_HZへの復帰はawaitを通らない（bypassは同期）ため即時に完了する
    if (this.video) void this.setFrequency(this.video, BASE_HZ);
    this.rateMode = on;
  }

  /** 現在の対象videoに接続（初回のみcreateMediaElementSource） */
  private ensureGraph(video: HTMLMediaElement): boolean {
    if (this.source && this.video === video) return true;
    // createMediaElementSourceは要素につき1回しか呼べないため、
    // 別のvideoに切り替わった場合のみ作り直す（YouTubeは基本同一要素）
    if (this.source && this.video !== video) {
      this.teardownProcessing();
      this.source.disconnect();
      this.source = null;
      // 新しい要素はバイパス状態から組み直す。これを怠るとconverting=true
      // のままengageが「ピッチ更新のみ」の分岐に入り、新要素に変換が
      // 当たらない（旧要素の計測残骸で偽PASSしていた実バグ）
      this.converting = false;
    }
    try {
      if (!this.ctx) {
        this.ctx = new AudioContext();
      }
      void this.ctx.resume();
      this.source = this.ctx.createMediaElementSource(video);
      this.video = video;
      // 初期状態はバイパス（無変換で素通し）
      this.source.connect(this.ctx.destination);
      return true;
    } catch {
      return false;
    }
  }

  private teardownProcessing(): void {
    if (this.workletNode) {
      this.workletNode.port.onmessage = null;
      this.workletNode.disconnect();
      this.workletNode = null;
    }
    this.backend = null;
    if (this.captureNode) {
      this.captureNode.onaudioprocess = null;
      this.captureNode.disconnect();
      this.captureNode = null;
    }
    this.outputNode?.disconnect();
    this.outputNode = null;
    this.muteGain?.disconnect();
    this.muteGain = null;
    this.soundtouch = null;
  }

  /** このコンテキストでWorkletモジュールを一度だけロードする */
  private ensureWorkletModule(ctx: AudioContext): Promise<boolean> {
    if (this.workletReadyCtx === ctx && this.workletReady) {
      return this.workletReady;
    }
    const url = workletModuleUrl();
    if (!url) return Promise.resolve(false);
    this.workletReadyCtx = ctx;
    this.workletReady = ctx.audioWorklet.addModule(url).then(
      () => true,
      () => false
    );
    return this.workletReady;
  }

  /** 変換ON。まずAudioWorklet（低遅延）を試し、使えない環境では
   * 従来のScriptProcessor方式へフォールバックする */
  private async engage(targetHz: number): Promise<void> {
    if (!this.ctx || !this.source) return;
    if (this.converting) {
      // 変換中のピッチ変更のみ
      if (this.workletNode) {
        this.workletNode.port.postMessage({
          type: 'pitch',
          semitones: toSemitones(BASE_HZ, targetHz),
        });
      } else if (this.soundtouch) {
        this.soundtouch.pitchSemitones = toSemitones(BASE_HZ, targetHz);
      }
      return;
    }
    const ctx = this.ctx;
    const source = this.source;
    const seq = this.opSeq;
    if (await this.ensureWorkletModule(ctx)) {
      // await中にバイパス・対象切替・再適用が起きていたら何もしない
      if (
        seq !== this.opSeq ||
        this.ctx !== ctx ||
        this.source !== source ||
        this.converting
      ) {
        return;
      }
      try {
        const node = new AudioWorkletNode(ctx, 'solplayer-tune', {
          numberOfInputs: 1,
          numberOfOutputs: 1,
          outputChannelCount: [2],
          channelCount: 2,
          channelCountMode: 'explicit',
        });
        node.port.postMessage({
          type: 'pitch',
          semitones: toSemitones(BASE_HZ, targetHz),
        });
        source.disconnect();
        source.connect(node);
        node.connect(ctx.destination);
        this.workletNode = node;
        this.backend = 'worklet';
        this.converting = true;
        return;
      } catch {
        // AudioWorkletNodeが作れない環境 → ScriptProcessorへ
      }
    }
    if (
      seq !== this.opSeq ||
      this.ctx !== ctx ||
      this.source !== source ||
      this.converting
    ) {
      return;
    }
    this.engageScriptProcessor(targetHz);
  }

  /** 変換ON（従来方式）: source → capture → SoundTouch → destination */
  private engageScriptProcessor(targetHz: number): void {
    if (!this.ctx || !this.source) return;
    if (!this.converting) {
      this.source.disconnect();

      const queue = new StreamQueue();
      const soundtouch = new SoundTouch();
      soundtouch.tempo = 1.0;
      soundtouch.pitchSemitones = toSemitones(BASE_HZ, targetHz);
      const filter = new SimpleFilter(
        { extract: (t: Float32Array, n: number) => queue.extract(t, n) },
        soundtouch
      );

      const captureNode = this.ctx.createScriptProcessor(CAPTURE_BUFFER, 2, 1);
      captureNode.onaudioprocess = (e) => {
        const input = e.inputBuffer;
        const left = input.getChannelData(0);
        const right = input.numberOfChannels > 1 ? input.getChannelData(1) : left;
        const interleaved = new Float32Array(left.length * 2);
        for (let i = 0; i < left.length; i++) {
          interleaved[i * 2] = left[i];
          interleaved[i * 2 + 1] = right[i];
        }
        queue.push(interleaved);
      };
      // ScriptProcessorは出力先に繋がないと駆動しない
      const muteGain = this.ctx.createGain();
      muteGain.gain.value = 0;
      this.source.connect(captureNode);
      captureNode.connect(muteGain);
      muteGain.connect(this.ctx.destination);

      const outputNode = getWebAudioNode(this.ctx, filter, undefined, OUTPUT_BUFFER);
      outputNode.connect(this.ctx.destination);

      this.captureNode = captureNode;
      this.outputNode = outputNode;
      this.muteGain = muteGain;
      this.soundtouch = soundtouch;
      this.backend = 'scriptprocessor';
      this.converting = true;
    } else if (this.soundtouch) {
      this.soundtouch.pitchSemitones = toSemitones(BASE_HZ, targetHz);
    }
  }

  /** 変換OFF: source → destination 直結（無変換・低遅延） */
  private bypass(): void {
    if (!this.ctx || !this.source) return;
    if (!this.converting) return;
    this.source.disconnect();
    this.teardownProcessing();
    this.source.connect(this.ctx.destination);
    this.converting = false;
  }

  /** 変換中だが対象videoが差し替わった（SPA遷移等）ときtrue */
  needsReattach(video: HTMLMediaElement): boolean {
    return this.converting && this.video !== null && this.video !== video;
  }

  /** 現在使用中の変換バックエンド（UI表示・テスト用） */
  getBackend(): '' | 'rate' | 'worklet' | 'scriptprocessor' {
    if (!this.converting) return '';
    if (this.rateMode) return 'rate';
    return this.backend ?? '';
  }

  async setFrequency(video: HTMLMediaElement, hz: number): Promise<boolean> {
    this.opSeq++;
    if (this.rateMode) {
      return this.setFrequencyByRate(video, hz);
    }
    if (!this.ensureGraph(video)) return false;
    if (hz === BASE_HZ) {
      this.bypass();
    } else {
      await this.engage(hz);
    }
    return true;
  }
}

const engine = new TuneEngine();

/* ---------- 変換方式の自動判定（v0.3.0） ---------- */

/**
 * このメディアで安全にピッチのみ方式（Web Audio）が使えるかを判定する。
 * CORS不可の音源にcreateMediaElementSourceを使うと要素が永久に無音化する
 * ため、接続前にここで判定する。クロスオリジンでもCORSが通るなら
 * crossorigin属性を付けて読み直し、ピッチのみ方式へ昇格する。
 */
let decidedKey = '';
let deciding: Promise<void> | null = null;
let modeOverride = false; // テスト・デバッグで方式を手動指定したら自動判定を止める

function mediaSrcKey(media: HTMLMediaElement): string {
  const src = media.currentSrc || media.src;
  if (!src) return '';
  try {
    const u = new URL(src, location.href);
    return u.protocol === 'blob:' || u.protocol === 'data:'
      ? u.protocol
      : u.origin;
  } catch {
    return 'invalid';
  }
}

async function reloadWith(
  media: HTMLMediaElement,
  cross: string | null
): Promise<boolean> {
  const t = media.currentTime;
  const wasPlaying = !media.paused && !media.ended;
  media.crossOrigin = cross;
  media.load();
  const ok = await new Promise<boolean>((resolve) => {
    const timer = setTimeout(() => done(false), 4000);
    const done = (v: boolean) => {
      clearTimeout(timer);
      media.removeEventListener('loadedmetadata', onOk);
      media.removeEventListener('error', onNg);
      resolve(v);
    };
    const onOk = () => done(true);
    const onNg = () => done(false);
    media.addEventListener('loadedmetadata', onOk);
    media.addEventListener('error', onNg);
  });
  if (ok) {
    try {
      if (Number.isFinite(t) && t > 0) media.currentTime = t;
      if (wasPlaying) await media.play();
    } catch {
      // 再開に失敗しても読み込み自体は成功として扱う
    }
  }
  return ok;
}

async function probeMode(media: HTMLMediaElement): Promise<'webaudio' | 'rate'> {
  if ((media as HTMLMediaElement & { mediaKeys?: unknown }).mediaKeys) {
    return 'rate'; // DRM(EME)はWeb Audioに音声が流れない
  }
  const src = media.currentSrc || media.src;
  if (!src) return 'webaudio';
  let u: URL;
  try {
    u = new URL(src, location.href);
  } catch {
    return 'rate';
  }
  if (u.protocol === 'blob:' || u.protocol === 'data:') return 'webaudio';
  if (u.origin === location.origin) return 'webaudio';
  // クロスオリジン: CORSで読めるか実測（読めないのに接続すると永久無音化）
  try {
    const res = await fetch(src, {
      method: 'GET',
      headers: { Range: 'bytes=0-1' },
      mode: 'cors',
      credentials: 'omit',
    });
    if (!res.ok && res.status !== 206) return 'rate';
  } catch {
    return 'rate';
  }
  // CORSが通る → crossorigin付きで読み直してピッチのみ方式へ昇格
  if (media.crossOrigin !== 'anonymous') {
    const upgraded = await reloadWith(media, 'anonymous');
    if (!upgraded) {
      await reloadWith(media, null); // 元に戻す
      return 'rate';
    }
  }
  return 'webaudio';
}

/** 対象メディアに適した方式をエンジンへ反映する（結果はソース origin 単位で記憶） */
async function ensureModeFor(media: HTMLMediaElement): Promise<void> {
  if (IS_IOS || modeOverride) return; // iOSは常に再生速度方式
  // DRM(EME)はSPA内の曲切替などで後から有効化されることがあり、ソースの
  // origin（blob:等）が同じだと判定キャッシュを素通りしてしまう。一度でも
  // Web Audioに接続すると取り返しがつかないため、判定済みでも毎回確認する
  if (
    !engine.isRateMode() &&
    (media as HTMLMediaElement & { mediaKeys?: unknown }).mediaKeys
  ) {
    engine.setRateMode(true);
    decidedKey = mediaSrcKey(media);
    return;
  }
  const key = mediaSrcKey(media);
  if (!key || key === decidedKey) return;
  if (deciding) {
    await deciding;
    if (key === decidedKey) return;
  }
  deciding = (async () => {
    const mode = await probeMode(media);
    engine.setRateMode(mode === 'rate');
    decidedKey = key;
  })();
  try {
    await deciding;
  } finally {
    deciding = null;
  }
}

/** 小数第10位まで受け付け、末尾の0は省いて表示する */
function formatHz(hz: number): string {
  return String(Number(hz.toFixed(10)));
}

function isValidHz(hz: number): boolean {
  return Number.isFinite(hz) && hz >= MIN_HZ && hz <= MAX_HZ;
}

function loadHz(): number {
  try {
    const raw = Number.parseFloat(localStorage.getItem(STORAGE_KEY) ?? '');
    if (isValidHz(raw)) return raw;
  } catch {
    // 読めなければデフォルト
  }
  return BASE_HZ;
}

function saveHz(hz: number): void {
  try {
    localStorage.setItem(STORAGE_KEY, formatHz(hz));
  } catch {
    // 保存できなくても動作は継続
  }
}

/** マイプリセット（個人でチューニングした周波数の記録） */
function loadMyPresets(): number[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(PRESETS_KEY) ?? '[]');
    if (Array.isArray(parsed)) {
      return parsed.map(Number).filter(isValidHz).slice(0, MAX_MY_PRESETS);
    }
  } catch {
    // 壊れていれば空扱い
  }
  return [];
}

function saveMyPresets(presets: number[]): void {
  try {
    localStorage.setItem(
      PRESETS_KEY,
      JSON.stringify(presets.slice(0, MAX_MY_PRESETS).map(formatHz))
    );
  } catch {
    // 保存できなくても動作は継続
  }
}

function findMedia(): HTMLMediaElement | null {
  // 「実際に再生中の要素」を最優先で掴む。YouTubeはホバープレビューや
  // ミニプレイヤー等でvideo要素が複数並ぶことがあり、DOM順で最初の
  // html5-main-videoを掴むと「停止中の別要素に変換を当てたまま、
  // 鳴っている要素は素通し（表示は点灯なのに音は440Hz）」になる
  const all = Array.from(
    document.querySelectorAll<HTMLMediaElement>('video, audio')
  );
  const isYt = (m: HTMLMediaElement) => m.classList.contains('html5-main-video');
  const playing = all.filter((m) => !m.paused && !m.ended);
  return (
    playing.find(isYt) ??
    playing[0] ??
    all.find(isYt) ??
    all.find((m) => (m.currentSrc || m.src) !== '') ??
    all[0] ??
    null
  );
}

/* ---------- UI（SolPlayer本体と同じオーロラ×ガラスの意匠） ---------- */

const AURORA_BG =
  'radial-gradient(120% 90% at 15% 10%, rgba(255,182,222,0.55), transparent 60%),' +
  'radial-gradient(120% 100% at 85% 15%, rgba(168,196,255,0.5), transparent 60%),' +
  'radial-gradient(130% 110% at 50% 100%, rgba(178,242,213,0.45), transparent 65%),' +
  'rgba(255,255,255,0.86)';
const ACTIVE_GRADIENT = 'linear-gradient(135deg, #a78bfa 0%, #f472b6 100%)';
const INK = '#1f2430';

function styleChip(el: HTMLElement, active: boolean): void {
  Object.assign(el.style, {
    padding: '7px 12px',
    borderRadius: '9999px',
    border: active ? '1px solid transparent' : '1px solid rgba(31,36,48,0.14)',
    background: active ? ACTIVE_GRADIENT : 'rgba(255,255,255,0.75)',
    color: active ? '#fff' : INK,
    font: '600 12px/1 system-ui, sans-serif',
    cursor: 'pointer',
    boxShadow: active
      ? '0 4px 14px rgba(167,139,250,0.45)'
      : '0 1px 4px rgba(31,36,48,0.08)',
  } as Partial<CSSStyleDeclaration>);
}

interface TuneUi {
  wrap: HTMLDivElement;
  render: () => void;
}

let ui: TuneUi | null = null;
let currentHz = loadHz();

async function applyHz(hz: number): Promise<boolean> {
  const media = findMedia();
  if (!media) return false;
  // 適用前にこのメディアで安全な方式（ピッチのみ/速度）を判定する
  await ensureModeFor(media);
  const ok = await engine.setFrequency(media, hz);
  if (ok) {
    currentHz = hz;
    saveHz(hz);
  }
  return ok;
}

function buildUi(): TuneUi {
  const wrap = document.createElement('div');
  wrap.id = 'solplayer-tune-wrap';
  Object.assign(wrap.style, {
    position: 'relative',
    zIndex: '2147483647',
    display: 'inline-block',
    font: '13px system-ui, sans-serif',
  } as Partial<CSSStyleDeclaration>);

  // メインボタン（白ガラスのピル。変換中はオーロラグラデ）
  const btn = document.createElement('button');
  btn.id = 'solplayer-tune-btn';
  btn.type = 'button';
  Object.assign(btn.style, {
    padding: '10px 16px',
    borderRadius: '9999px',
    border: '1px solid rgba(255,255,255,0.7)',
    color: INK,
    font: '600 13px/1 system-ui, sans-serif',
    letterSpacing: '0.03em',
    cursor: 'pointer',
    backdropFilter: 'blur(14px)',
    boxShadow: '0 8px 24px rgba(31,36,48,0.25)',
  } as Partial<CSSStyleDeclaration>);

  // 設定パネル（オーロラ×ガラスのカード）
  const panel = document.createElement('div');
  panel.id = 'solplayer-tune-panel';
  Object.assign(panel.style, {
    position: 'absolute',
    right: '0',
    width: '272px',
    padding: '14px',
    borderRadius: '20px',
    border: '1px solid rgba(255,255,255,0.65)',
    background: AURORA_BG,
    backdropFilter: 'blur(18px)',
    boxShadow: '0 16px 48px rgba(31,38,60,0.3)',
    color: INK,
    display: 'none',
    textAlign: 'left',
  } as Partial<CSSStyleDeclaration>);

  // ヘッダー（タイトル＋閉じるボタン）。モバイルでは「外側タップで閉じる」が
  // 下のリンクを誤タップしやすいため、明示的な×ボタンを置く
  const header = document.createElement('div');
  Object.assign(header.style, {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: '10px',
  } as Partial<CSSStyleDeclaration>);

  const title = document.createElement('div');
  title.textContent = VERSION ? `SolPlayer Tune v${VERSION}` : 'SolPlayer Tune';
  Object.assign(title.style, {
    font: '700 12px/1 system-ui, sans-serif',
    letterSpacing: '0.08em',
    opacity: '0.75',
  } as Partial<CSSStyleDeclaration>);

  const closeBtn = document.createElement('button');
  closeBtn.id = 'solplayer-tune-close';
  closeBtn.type = 'button';
  closeBtn.textContent = '×';
  closeBtn.title = t('close');
  closeBtn.setAttribute('aria-label', t('closeAria'));
  Object.assign(closeBtn.style, {
    width: '28px',
    height: '28px',
    borderRadius: '9999px',
    border: '1px solid rgba(31,36,48,0.14)',
    background: 'rgba(255,255,255,0.75)',
    color: INK,
    font: '600 15px/1 system-ui, sans-serif',
    cursor: 'pointer',
    flex: 'none',
  } as Partial<CSSStyleDeclaration>);

  const officialRow = document.createElement('div');
  Object.assign(officialRow.style, {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '6px',
  } as Partial<CSSStyleDeclaration>);

  const myTitle = document.createElement('div');
  myTitle.textContent = t('myPresets');
  Object.assign(myTitle.style, {
    font: '600 11px/1 system-ui, sans-serif',
    opacity: '0.65',
    margin: '12px 0 6px',
  } as Partial<CSSStyleDeclaration>);

  const myRow = document.createElement('div');
  myRow.id = 'solplayer-tune-my-presets';
  Object.assign(myRow.style, {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '6px',
  } as Partial<CSSStyleDeclaration>);

  const customTitle = document.createElement('div');
  customTitle.textContent = t('customTitle');
  Object.assign(customTitle.style, {
    font: '600 11px/1 system-ui, sans-serif',
    opacity: '0.65',
    margin: '12px 0 6px',
  } as Partial<CSSStyleDeclaration>);

  const customRow = document.createElement('div');
  Object.assign(customRow.style, {
    display: 'flex',
    gap: '6px',
  } as Partial<CSSStyleDeclaration>);

  const input = document.createElement('input');
  input.id = 'solplayer-tune-custom';
  input.type = 'text';
  input.inputMode = 'decimal';
  input.placeholder = t('placeholder');
  input.setAttribute('aria-label', t('inputAria'));
  Object.assign(input.style, {
    flex: '1',
    minWidth: '0',
    padding: '8px 10px',
    borderRadius: '12px',
    border: '1px solid rgba(31,36,48,0.16)',
    background: 'rgba(255,255,255,0.8)',
    color: INK,
    font: '600 12px/1 system-ui, sans-serif',
  } as Partial<CSSStyleDeclaration>);

  const applyBtn = document.createElement('button');
  applyBtn.id = 'solplayer-tune-apply';
  applyBtn.type = 'button';
  applyBtn.textContent = t('apply');
  styleChip(applyBtn, true);

  const saveBtn = document.createElement('button');
  saveBtn.id = 'solplayer-tune-save';
  saveBtn.type = 'button';
  saveBtn.textContent = t('save');
  styleChip(saveBtn, false);

  const note = document.createElement('div');
  Object.assign(note.style, {
    font: '500 10px/1.5 system-ui, sans-serif',
    opacity: '0.55',
    marginTop: '10px',
  } as Partial<CSSStyleDeclaration>);

  customRow.append(input, applyBtn, saveBtn);
  header.append(title, closeBtn);
  panel.append(header, officialRow, myTitle, myRow, customTitle, customRow, note);
  wrap.append(btn, panel);

  closeBtn.addEventListener('click', () => {
    panel.style.display = 'none';
  });

  const showError = (message: string) => {
    input.value = '';
    input.placeholder = message;
  };

  const render = () => {
    // 変換方式はサイトごとに自動判定されるため、注意書きも実態に同期させる
    note.textContent = engine.isRateMode()
      ? IS_IOS
        ? t('noteIos')
        : t('noteRate')
      : engine.getBackend() === 'scriptprocessor'
        ? t('noteSp')
        : t('noteWorklet');
    btn.textContent = `♪ ${formatHz(currentHz)}Hz`;
    const active = currentHz !== BASE_HZ;
    // 「選択している」と「実際に変換が効いている」を区別して表示する。
    // 保存値の自動適用はユーザー操作後にしか始められないため、
    // それまでは待機中スタイルにして表示と実際の音のズレを無くす
    const engaged = engine.isConverting();
    btn.dataset.state = active ? (engaged ? 'on' : 'pending') : 'off';
    btn.style.background =
      active && engaged ? ACTIVE_GRADIENT : 'rgba(255,255,255,0.82)';
    btn.style.color = active && engaged ? '#fff' : INK;
    btn.style.border =
      active && !engaged
        ? '2px dashed #a78bfa'
        : '1px solid rgba(255,255,255,0.7)';
    btn.style.boxShadow =
      active && engaged
        ? '0 8px 24px rgba(167,139,250,0.5)'
        : '0 8px 24px rgba(31,36,48,0.25)';
    btn.title =
      active && engaged
        ? LANG === 'ja'
          ? `${formatHz(currentHz)}Hzで変換中。クリックで設定`
          : `Converting at ${formatHz(currentHz)}Hz. Click for settings`
        : active
          ? LANG === 'ja'
            ? `${formatHz(currentHz)}Hzを選択中（ページを一度クリック/再生開始すると変換が始まります）`
            : `${formatHz(currentHz)}Hz selected (conversion starts after you click the page or playback begins)`
          : t('titleOff');

    officialRow.replaceChildren(
      ...OFFICIAL_PRESETS.map(({ hz, label }) => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.textContent = hz === BASE_HZ ? t('standard440') : label;
        chip.dataset.hz = formatHz(hz);
        styleChip(chip, hz === currentHz);
        chip.addEventListener('click', () => {
          void applyHz(hz).then((ok) => {
            if (!ok) showError(t('noMedia'));
            render();
          });
        });
        return chip;
      })
    );

    const myPresets = loadMyPresets();
    myTitle.style.display = myPresets.length > 0 ? '' : 'none';
    myRow.style.display = myPresets.length > 0 ? 'flex' : 'none';
    myRow.replaceChildren(
      ...myPresets.map((hz) => {
        const chip = document.createElement('div');
        chip.dataset.hz = formatHz(hz);
        Object.assign(chip.style, {
          display: 'inline-flex',
          alignItems: 'center',
          gap: '2px',
        } as Partial<CSSStyleDeclaration>);
        const apply = document.createElement('button');
        apply.type = 'button';
        apply.textContent = `${formatHz(hz)}Hz`;
        styleChip(apply, hz === currentHz);
        apply.style.borderRadius = '9999px 0 0 9999px';
        apply.addEventListener('click', () => {
          void applyHz(hz).then((ok) => {
            if (!ok) showError(t('noMedia'));
            render();
          });
        });
        const del = document.createElement('button');
        del.type = 'button';
        del.textContent = '×';
        del.title = t('deleteTitle');
        del.setAttribute(
          'aria-label',
          LANG === 'ja'
            ? `${formatHz(hz)}Hzのプリセットを削除`
            : `Delete the ${formatHz(hz)}Hz preset`
        );
        styleChip(del, false);
        del.style.borderRadius = '0 9999px 9999px 0';
        del.style.padding = '7px 9px';
        del.addEventListener('click', () => {
          saveMyPresets(loadMyPresets().filter((p) => p !== hz));
          render();
        });
        chip.append(apply, del);
        return chip;
      })
    );
  };

  const parseInput = (): number | null => {
    const hz = Number.parseFloat(input.value.trim());
    if (!isValidHz(hz)) {
      showError(
        LANG === 'ja'
          ? `${MIN_HZ}〜${MAX_HZ}の数値を入力`
          : `Enter a number ${MIN_HZ}-${MAX_HZ}`
      );
      return null;
    }
    return Number(hz.toFixed(10));
  };

  applyBtn.addEventListener('click', () => {
    const hz = parseInput();
    if (hz === null) return;
    void applyHz(hz).then((ok) => {
      if (!ok) showError(t('noMedia'));
      render();
    });
  });

  saveBtn.addEventListener('click', () => {
    const hz = parseInput();
    if (hz === null) return;
    const officials = OFFICIAL_PRESETS.map((p) => p.hz);
    const presets = loadMyPresets().filter((p) => p !== hz);
    if (!officials.includes(hz)) {
      presets.unshift(hz);
      saveMyPresets(presets);
    }
    void applyHz(hz).then((ok) => {
      if (!ok) showError(t('noMedia'));
      render();
    });
  });

  btn.addEventListener('click', () => {
    const open = panel.style.display === 'none';
    if (open) {
      // アンカー配置なら下へ、右下固定なら上へ開く
      panel.style.top = wrap.style.position === 'fixed' ? '' : 'calc(100% + 8px)';
      panel.style.bottom = wrap.style.position === 'fixed' ? 'calc(100% + 8px)' : '';
    }
    panel.style.display = open ? 'block' : 'none';
  });

  document.addEventListener('click', (e) => {
    const target = e.target as Node;
    // チップ適用時の再描画で要素がDOMから外れると contains が false になるため、
    // 切り離された要素からのクリックは「外側」と誤判定しない
    if (
      panel.style.display !== 'none' &&
      target.isConnected &&
      !wrap.contains(target)
    ) {
      panel.style.display = 'none';
    }
  });

  render();
  return { wrap, render };
}

/**
 * UIの配置先を決める。
 * YouTube視聴ページでは動画直下（#below の先頭・右寄せ）に置き、
 * 見つからないページでは画面右下固定にフォールバックする。
 */
function placeUi(wrap: HTMLDivElement): void {
  const below = document.querySelector('#below');
  if (below) {
    let host = document.getElementById('solplayer-tune-host');
    if (!host) {
      host = document.createElement('div');
      host.id = 'solplayer-tune-host';
      Object.assign(host.style, {
        display: 'flex',
        justifyContent: 'flex-end',
        margin: '8px 0 4px',
      } as Partial<CSSStyleDeclaration>);
    }
    if (host.parentElement !== below) {
      below.prepend(host);
    }
    if (wrap.parentElement !== host) {
      host.appendChild(wrap);
    }
    wrap.style.position = 'relative';
    wrap.style.right = '';
    wrap.style.bottom = '';
    return;
  }
  // フォールバック: 画面右下固定
  if (!wrap.isConnected) {
    document.documentElement.appendChild(wrap);
  }
  wrap.style.position = 'fixed';
  wrap.style.right = '16px';
  wrap.style.bottom = '16px';
}

/** UIを注入する（SPA遷移で外れた場合は置き直す） */
function injectUi(): void {
  if (!ui) {
    ui = buildUi();
  }
  placeUi(ui.wrap);
}

/**
 * 保存されている周波数（440以外）をページ表示時に自動適用する。
 *
 * ブラウザはユーザー操作前のAudioContext起動を禁止しているため、
 * 操作前に音声経路へ触ると逆に無音になる。そこで:
 * - 再生速度方式（iOS）はAudioContext不要なので即適用
 * - 既にこのページで操作履歴があれば（SPA遷移後など）即適用
 * - 無ければ最初のクリック/キー操作、または（操作後の）再生開始で適用
 * - 適用時に動画がまだ無ければ、見つかるまでしばらくリトライする
 *   （v0.2.2までは最初の操作時に動画が無いと諦めてしまい、
 *    「表示は432Hzなのに音は440Hzのまま」というズレが起きていた）
 */
const ENGAGE_RETRY_MS = 500;
const ENGAGE_MAX_RETRIES = 30;
let engageTimer: number | null = null;

function hasUserActivation(): boolean {
  const activation = (
    navigator as unknown as { userActivation?: { hasBeenActive?: boolean } }
  ).userActivation;
  return activation?.hasBeenActive === true;
}

/** 保存周波数の適用を1回試みる（成功したらUIも実態に合わせて更新） */
async function tryEngageSaved(): Promise<boolean> {
  if (currentHz === BASE_HZ) return true;
  const media = findMedia();
  if (!media) return false;
  await ensureModeFor(media);
  if (await engine.setFrequency(media, currentHz)) {
    ui?.render();
    return true;
  }
  return false;
}

/** メディアがまだ無い場合に備えて、適用をリトライ付きで開始する */
let engageBusy = false;
function engageWithRetry(): void {
  if (engageTimer !== null) return; // リトライ中なら多重起動しない
  let tries = 0;
  const attempt = () => {
    if (engageBusy) return;
    engageBusy = true;
    void tryEngageSaved()
      .then((ok) => {
        if (ok || ++tries >= ENGAGE_MAX_RETRIES) {
          if (engageTimer !== null) window.clearInterval(engageTimer);
          engageTimer = null;
        }
      })
      .finally(() => {
        engageBusy = false;
      });
  };
  engageTimer = window.setInterval(attempt, ENGAGE_RETRY_MS);
  attempt();
}

function autoEngageSavedFrequency(): void {
  if (currentHz === BASE_HZ) return;
  if (engine.isRateMode() || hasUserActivation()) {
    engageWithRetry();
    return;
  }
  const onGesture = () => {
    document.removeEventListener('pointerdown', onGesture, true);
    document.removeEventListener('keydown', onGesture, true);
    engageWithRetry();
  };
  document.addEventListener('pointerdown', onGesture, true);
  document.addEventListener('keydown', onGesture, true);
}

injectUi();
autoEngageSavedFrequency();

// 再生開始も適用のトリガにする（常設の自己修復）。
// 「選択はあるのに変換が効いていない」状態で動画が再生され始めたら適用する。
// AudioContextはユーザー操作前に起動できないため、操作履歴がある場合のみ
// （iOSの再生速度方式は操作不要なので常に可）
document.addEventListener(
  'play',
  (e) => {
    if (!(e.target instanceof HTMLMediaElement)) return;
    if (currentHz === BASE_HZ) return;
    const media = e.target;
    if (engine.isConverting()) {
      // 変換を当てている要素とは別の要素が再生を始めたら、即つけ替える
      // （ホバープレビュー等で複数video要素があるページでの取り違え対策。
      //  監視の500msスロットルを待たずにこの場で直す）
      if (engine.needsReattach(media)) {
        void ensureModeFor(media)
          .then(() => engine.setFrequency(media, currentHz))
          .then((ok) => {
            if (ok) ui?.render();
          });
        return;
      }
      // 変換中でも、サイト側にpreservesPitch等を戻されている可能性が
      // あるため貼り直す（レートモードのみ・冪等）
      engine.reassertRate();
      return;
    }
    if (engine.isRateMode() || hasUserActivation()) {
      engageWithRetry();
    }
  },
  true
);

// 動画ソースの読み込み直しは playbackRate/preservesPitch を黙って初期化する
// ことがあるため、メタデータ読込のたびに貼り直す（レートモードのみ・冪等）
document.addEventListener(
  'loadedmetadata',
  (e) => {
    if (e.target instanceof HTMLMediaElement) {
      engine.reassertRate();
    }
  },
  true
);

// SPA遷移でUIが消えた/配置先が変わった場合に備えて監視（過剰動作を抑えるスロットル付き）
let injectQueued = false;
new MutationObserver(() => {
  if (injectQueued) return;
  injectQueued = true;
  setTimeout(() => {
    injectQueued = false;
    injectUi();
    const video = findMedia();
    if (!video || currentHz === BASE_HZ) return;
    // SPA遷移でvideo要素ごと差し替わった場合、変換を新しいvideoへ引き継ぐ
    if (engine.needsReattach(video)) {
      void ensureModeFor(video)
        .then(() => engine.setFrequency(video, currentHz))
        .then((ok) => {
          if (ok) ui?.render();
        });
      return;
    }
    // 「選択はあるのに未変換」が残っていたら安全に適用できる条件下で修復する
    if (
      !engine.isConverting() &&
      (engine.isRateMode() || hasUserActivation())
    ) {
      void tryEngageSaved();
      return;
    }
    // 変換中でもレートモードの設定が戻されていないか定期的に貼り直す
    engine.reassertRate();
  }, 500);
}).observe(document.documentElement, { childList: true, subtree: true });

// テスト用フック（E2E検証で使用）
(window as unknown as { __solplayerTune?: unknown }).__solplayerTune = {
  setFrequency: async (hz: number) => {
    const media = findMedia();
    if (!media) return false;
    await ensureModeFor(media);
    const ok = await engine.setFrequency(media, hz);
    if (ok) {
      currentHz = hz;
      saveHz(hz);
      ui?.render();
    }
    return ok;
  },
  setRateMode: (on: boolean) => {
    modeOverride = true;
    engine.setRateMode(on);
  },
  getBackend: () => engine.getBackend(),
  isRateMode: () => engine.isRateMode(),
  isConverting: () => engine.isConverting(),
};
