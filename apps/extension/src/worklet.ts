/**
 * SolPlayer Tune - AudioWorkletプロセッサ（v0.5.0）
 *
 * SoundTouchのピッチのみ変換を音声レンダリングスレッド内で行う。
 * ScriptProcessor方式（4096サンプル×キャプチャ/出力の2段＋大きな
 * プリバッファ）に対し、128フレームの処理量子で動くため、
 * パイプラインの遅延がSoundTouch内部処理ぶんだけに縮む。
 *
 * メッセージ: { type: 'pitch', semitones: number } でピッチを随時変更。
 * content.ts側がバイパス/接続の切替を担うため、このプロセッサは
 * 「入力を変換して出力する」ことだけに専念する。
 */

import { SoundTouch, SimpleFilter } from 'soundtouchjs';

/* AudioWorkletGlobalScopeのグローバル（lib.domには無いため自前宣言） */
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare function registerProcessor(
  name: string,
  processorCtor: new () => AudioWorkletProcessor & {
    process(
      inputs: Float32Array[][],
      outputs: Float32Array[][],
      parameters: Record<string, Float32Array>
    ): boolean;
  }
): void;

/** ジッタ吸収の最小プリバッファ（128フレーム量子×4 ≒ 11ms@48kHz） */
const PRIME_FRAMES = 512;
/** 入力の滞留上限（これを超えたら古い方を捨てて遅延の蓄積を防ぐ） */
const MAX_QUEUE_FRAMES = 24000;

class RingQueue {
  private queue: Float32Array[] = [];
  private readFrames = 0;
  private available = 0;
  private primed = false;

  push(interleaved: Float32Array): void {
    this.queue.push(interleaved);
    this.available += interleaved.length / 2;
    while (this.available > MAX_QUEUE_FRAMES && this.queue.length > 1) {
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

/**
 * SoundTouchJSのFilterSupport.fillOutputBufferは「入力が16384フレーム
 * （48kHzで約0.34秒）貯まるまで処理しない」ハードコードで、これが
 * パイプライン遅延の主因になっている。WSOLAが1回の処理に必要とする
 * 入力（sampleReq ≒ 0.13秒）ぎりぎりの小さなブロックで回すよう
 * 差し替え、遅延をアルゴリズムの下限近くまで縮める。
 * 極端なピッチ設定ではsampleReqが伸びるため、処理が前進しない場合は
 * ブロックを自動で倍増する（最終的に元実装と同じ16384まで）。
 */
function installLowLatencyFill(
  filter: InstanceType<typeof SimpleFilter>
): void {
  const f = filter as unknown as {
    inputBuffer: { frameCount: number };
    outputBuffer: { frameCount: number };
    _pipe: { process: () => void };
    fillInputBuffer: (numFrames: number) => void;
    fillOutputBuffer: (numFrames: number) => void;
  };
  let block = 8192;
  f.fillOutputBuffer = (numFrames: number) => {
    let guard = 0;
    while (f.outputBuffer.frameCount < numFrames && guard++ < 16) {
      const before = f.outputBuffer.frameCount;
      const need = block - f.inputBuffer.frameCount;
      if (need > 0) f.fillInputBuffer(need);
      if (f.inputBuffer.frameCount === 0) break;
      f._pipe.process();
      if (f.outputBuffer.frameCount === before) {
        if (f.inputBuffer.frameCount >= block && block < 16384) {
          block *= 2; // sampleReq不足 → ブロックを広げて再試行
        } else {
          break; // 入力待ち（ソース枯れ）
        }
      }
    }
  };
}

class TuneProcessor extends AudioWorkletProcessor {
  private queue = new RingQueue();
  private soundtouch = new SoundTouch();
  private filter: InstanceType<typeof SimpleFilter>;
  private out = new Float32Array(128 * 2);

  constructor() {
    super();
    this.soundtouch.tempo = 1.0;
    this.soundtouch.pitchSemitones = 0;
    this.filter = new SimpleFilter(
      {
        extract: (target: Float32Array, numFrames: number) =>
          this.queue.extract(target, numFrames),
      },
      this.soundtouch
    );
    installLowLatencyFill(this.filter);
    this.port.onmessage = (e: MessageEvent) => {
      const data = e.data as { type?: string; semitones?: number } | null;
      if (data?.type === 'pitch' && typeof data.semitones === 'number') {
        this.soundtouch.pitchSemitones = data.semitones;
      }
    };
  }

  process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    const input = inputs[0];
    const output = outputs[0];
    if (!output || !output[0]) return true;
    const frames = output[0].length;

    if (input && input[0]) {
      const left = input[0];
      const right = input[1] ?? left;
      const interleaved = new Float32Array(left.length * 2);
      for (let i = 0; i < left.length; i++) {
        interleaved[i * 2] = left[i];
        interleaved[i * 2 + 1] = right[i];
      }
      this.queue.push(interleaved);
    }

    if (this.out.length < frames * 2) this.out = new Float32Array(frames * 2);
    const got = this.filter.extract(this.out, frames);
    const l = output[0];
    const r = output[1] ?? output[0];
    for (let i = 0; i < got; i++) {
      l[i] = this.out[i * 2];
      r[i] = this.out[i * 2 + 1];
    }
    // 足りないぶんは無音のまま（起動直後のプライミング中のみ）
    return true;
  }
}

registerProcessor('solplayer-tune', TuneProcessor);
