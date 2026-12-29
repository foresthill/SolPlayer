"use strict";
(() => {
  // ../../node_modules/.pnpm/soundtouchjs@0.3.0/node_modules/soundtouchjs/dist/soundtouch.js
  var FifoSampleBuffer = class {
    constructor() {
      this._vector = new Float32Array();
      this._position = 0;
      this._frameCount = 0;
    }
    get vector() {
      return this._vector;
    }
    get position() {
      return this._position;
    }
    get startIndex() {
      return this._position * 2;
    }
    get frameCount() {
      return this._frameCount;
    }
    get endIndex() {
      return (this._position + this._frameCount) * 2;
    }
    clear() {
      this._vector.fill(0);
      this._position = 0;
      this._frameCount = 0;
    }
    put(numFrames) {
      this._frameCount += numFrames;
    }
    putSamples(samples, position, numFrames = 0) {
      position = position || 0;
      const sourceOffset = position * 2;
      if (!(numFrames >= 0)) {
        numFrames = (samples.length - sourceOffset) / 2;
      }
      const numSamples = numFrames * 2;
      this.ensureCapacity(numFrames + this._frameCount);
      const destOffset = this.endIndex;
      this.vector.set(samples.subarray(sourceOffset, sourceOffset + numSamples), destOffset);
      this._frameCount += numFrames;
    }
    putBuffer(buffer, position, numFrames = 0) {
      position = position || 0;
      if (!(numFrames >= 0)) {
        numFrames = buffer.frameCount - position;
      }
      this.putSamples(buffer.vector, buffer.position + position, numFrames);
    }
    receive(numFrames) {
      if (!(numFrames >= 0) || numFrames > this._frameCount) {
        numFrames = this.frameCount;
      }
      this._frameCount -= numFrames;
      this._position += numFrames;
    }
    receiveSamples(output, numFrames = 0) {
      const numSamples = numFrames * 2;
      const sourceOffset = this.startIndex;
      output.set(this._vector.subarray(sourceOffset, sourceOffset + numSamples));
      this.receive(numFrames);
    }
    extract(output, position = 0, numFrames = 0) {
      const sourceOffset = this.startIndex + position * 2;
      const numSamples = numFrames * 2;
      output.set(this._vector.subarray(sourceOffset, sourceOffset + numSamples));
    }
    ensureCapacity(numFrames = 0) {
      const minLength = parseInt(numFrames * 2);
      if (this._vector.length < minLength) {
        const newVector = new Float32Array(minLength);
        newVector.set(this._vector.subarray(this.startIndex, this.endIndex));
        this._vector = newVector;
        this._position = 0;
      } else {
        this.rewind();
      }
    }
    ensureAdditionalCapacity(numFrames = 0) {
      this.ensureCapacity(this._frameCount + numFrames);
    }
    rewind() {
      if (this._position > 0) {
        this._vector.set(this._vector.subarray(this.startIndex, this.endIndex));
        this._position = 0;
      }
    }
  };
  var AbstractFifoSamplePipe = class {
    constructor(createBuffers) {
      if (createBuffers) {
        this._inputBuffer = new FifoSampleBuffer();
        this._outputBuffer = new FifoSampleBuffer();
      } else {
        this._inputBuffer = this._outputBuffer = null;
      }
    }
    get inputBuffer() {
      return this._inputBuffer;
    }
    set inputBuffer(inputBuffer) {
      this._inputBuffer = inputBuffer;
    }
    get outputBuffer() {
      return this._outputBuffer;
    }
    set outputBuffer(outputBuffer) {
      this._outputBuffer = outputBuffer;
    }
    clear() {
      this._inputBuffer.clear();
      this._outputBuffer.clear();
    }
  };
  var RateTransposer = class _RateTransposer extends AbstractFifoSamplePipe {
    constructor(createBuffers) {
      super(createBuffers);
      this.reset();
      this._rate = 1;
    }
    set rate(rate) {
      this._rate = rate;
    }
    reset() {
      this.slopeCount = 0;
      this.prevSampleL = 0;
      this.prevSampleR = 0;
    }
    clear() {
      super.clear();
      this.reset();
    }
    clone() {
      const result = new _RateTransposer();
      result.rate = this._rate;
      return result;
    }
    process() {
      const numFrames = this._inputBuffer.frameCount;
      this._outputBuffer.ensureAdditionalCapacity(numFrames / this._rate + 1);
      const numFramesOutput = this.transpose(numFrames);
      this._inputBuffer.receive();
      this._outputBuffer.put(numFramesOutput);
    }
    transpose(numFrames = 0) {
      if (numFrames === 0) {
        return 0;
      }
      const src = this._inputBuffer.vector;
      const srcOffset = this._inputBuffer.startIndex;
      const dest = this._outputBuffer.vector;
      const destOffset = this._outputBuffer.endIndex;
      let used = 0;
      let i = 0;
      while (this.slopeCount < 1) {
        dest[destOffset + 2 * i] = (1 - this.slopeCount) * this.prevSampleL + this.slopeCount * src[srcOffset];
        dest[destOffset + 2 * i + 1] = (1 - this.slopeCount) * this.prevSampleR + this.slopeCount * src[srcOffset + 1];
        i = i + 1;
        this.slopeCount += this._rate;
      }
      this.slopeCount -= 1;
      if (numFrames !== 1) {
        out: while (true) {
          while (this.slopeCount > 1) {
            this.slopeCount -= 1;
            used = used + 1;
            if (used >= numFrames - 1) {
              break out;
            }
          }
          const srcIndex = srcOffset + 2 * used;
          dest[destOffset + 2 * i] = (1 - this.slopeCount) * src[srcIndex] + this.slopeCount * src[srcIndex + 2];
          dest[destOffset + 2 * i + 1] = (1 - this.slopeCount) * src[srcIndex + 1] + this.slopeCount * src[srcIndex + 3];
          i = i + 1;
          this.slopeCount += this._rate;
        }
      }
      this.prevSampleL = src[srcOffset + 2 * numFrames - 2];
      this.prevSampleR = src[srcOffset + 2 * numFrames - 1];
      return i;
    }
  };
  var FilterSupport = class {
    constructor(pipe) {
      this._pipe = pipe;
    }
    get pipe() {
      return this._pipe;
    }
    get inputBuffer() {
      return this._pipe.inputBuffer;
    }
    get outputBuffer() {
      return this._pipe.outputBuffer;
    }
    fillInputBuffer() {
      throw new Error("fillInputBuffer() not overridden");
    }
    fillOutputBuffer(numFrames = 0) {
      while (this.outputBuffer.frameCount < numFrames) {
        const numInputFrames = 8192 * 2 - this.inputBuffer.frameCount;
        this.fillInputBuffer(numInputFrames);
        if (this.inputBuffer.frameCount < 8192 * 2) {
          break;
        }
        this._pipe.process();
      }
    }
    clear() {
      this._pipe.clear();
    }
  };
  var noop = function() {
    return;
  };
  var SimpleFilter = class extends FilterSupport {
    constructor(sourceSound, pipe, callback = noop) {
      super(pipe);
      this.callback = callback;
      this.sourceSound = sourceSound;
      this.historyBufferSize = 22050;
      this._sourcePosition = 0;
      this.outputBufferPosition = 0;
      this._position = 0;
    }
    get position() {
      return this._position;
    }
    set position(position) {
      if (position > this._position) {
        throw new RangeError("New position may not be greater than current position");
      }
      const newOutputBufferPosition = this.outputBufferPosition - (this._position - position);
      if (newOutputBufferPosition < 0) {
        throw new RangeError("New position falls outside of history buffer");
      }
      this.outputBufferPosition = newOutputBufferPosition;
      this._position = position;
    }
    get sourcePosition() {
      return this._sourcePosition;
    }
    set sourcePosition(sourcePosition) {
      this.clear();
      this._sourcePosition = sourcePosition;
    }
    onEnd() {
      this.callback();
    }
    fillInputBuffer(numFrames = 0) {
      const samples = new Float32Array(numFrames * 2);
      const numFramesExtracted = this.sourceSound.extract(samples, numFrames, this._sourcePosition);
      this._sourcePosition += numFramesExtracted;
      this.inputBuffer.putSamples(samples, 0, numFramesExtracted);
    }
    extract(target, numFrames = 0) {
      this.fillOutputBuffer(this.outputBufferPosition + numFrames);
      const numFramesExtracted = Math.min(numFrames, this.outputBuffer.frameCount - this.outputBufferPosition);
      this.outputBuffer.extract(target, this.outputBufferPosition, numFramesExtracted);
      const currentFrames = this.outputBufferPosition + numFramesExtracted;
      this.outputBufferPosition = Math.min(this.historyBufferSize, currentFrames);
      this.outputBuffer.receive(Math.max(currentFrames - this.historyBufferSize, 0));
      this._position += numFramesExtracted;
      return numFramesExtracted;
    }
    handleSampleData(event) {
      this.extract(event.data, 4096);
    }
    clear() {
      super.clear();
      this.outputBufferPosition = 0;
    }
  };
  var USE_AUTO_SEQUENCE_LEN = 0;
  var DEFAULT_SEQUENCE_MS = USE_AUTO_SEQUENCE_LEN;
  var USE_AUTO_SEEKWINDOW_LEN = 0;
  var DEFAULT_SEEKWINDOW_MS = USE_AUTO_SEEKWINDOW_LEN;
  var DEFAULT_OVERLAP_MS = 8;
  var _SCAN_OFFSETS = [[124, 186, 248, 310, 372, 434, 496, 558, 620, 682, 744, 806, 868, 930, 992, 1054, 1116, 1178, 1240, 1302, 1364, 1426, 1488, 0], [-100, -75, -50, -25, 25, 50, 75, 100, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], [-20, -15, -10, -5, 5, 10, 15, 20, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], [-4, -3, -2, -1, 1, 2, 3, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]];
  var AUTOSEQ_TEMPO_LOW = 0.25;
  var AUTOSEQ_TEMPO_TOP = 4;
  var AUTOSEQ_AT_MIN = 125;
  var AUTOSEQ_AT_MAX = 50;
  var AUTOSEQ_K = (AUTOSEQ_AT_MAX - AUTOSEQ_AT_MIN) / (AUTOSEQ_TEMPO_TOP - AUTOSEQ_TEMPO_LOW);
  var AUTOSEQ_C = AUTOSEQ_AT_MIN - AUTOSEQ_K * AUTOSEQ_TEMPO_LOW;
  var AUTOSEEK_AT_MIN = 25;
  var AUTOSEEK_AT_MAX = 15;
  var AUTOSEEK_K = (AUTOSEEK_AT_MAX - AUTOSEEK_AT_MIN) / (AUTOSEQ_TEMPO_TOP - AUTOSEQ_TEMPO_LOW);
  var AUTOSEEK_C = AUTOSEEK_AT_MIN - AUTOSEEK_K * AUTOSEQ_TEMPO_LOW;
  var Stretch = class _Stretch extends AbstractFifoSamplePipe {
    constructor(createBuffers) {
      super(createBuffers);
      this._quickSeek = true;
      this.midBufferDirty = false;
      this.midBuffer = null;
      this.overlapLength = 0;
      this.autoSeqSetting = true;
      this.autoSeekSetting = true;
      this._tempo = 1;
      this.setParameters(44100, DEFAULT_SEQUENCE_MS, DEFAULT_SEEKWINDOW_MS, DEFAULT_OVERLAP_MS);
    }
    clear() {
      super.clear();
      this.clearMidBuffer();
    }
    clearMidBuffer() {
      this.midBufferDirty = false;
      this.midBuffer = null;
      if (this.refMidBuffer) {
        this.refMidBuffer.fill(0);
      }
      this.skipFract = 0;
    }
    setParameters(sampleRate, sequenceMs, seekWindowMs, overlapMs) {
      if (sampleRate > 0) {
        this.sampleRate = sampleRate;
      }
      if (overlapMs > 0) {
        this.overlapMs = overlapMs;
      }
      if (sequenceMs > 0) {
        this.sequenceMs = sequenceMs;
        this.autoSeqSetting = false;
      } else {
        this.autoSeqSetting = true;
      }
      if (seekWindowMs > 0) {
        this.seekWindowMs = seekWindowMs;
        this.autoSeekSetting = false;
      } else {
        this.autoSeekSetting = true;
      }
      this.calculateSequenceParameters();
      this.calculateOverlapLength(this.overlapMs);
      this.tempo = this._tempo;
    }
    set tempo(newTempo) {
      let intskip;
      this._tempo = newTempo;
      this.calculateSequenceParameters();
      this.nominalSkip = this._tempo * (this.seekWindowLength - this.overlapLength);
      this.skipFract = 0;
      intskip = Math.floor(this.nominalSkip + 0.5);
      this.sampleReq = Math.max(intskip + this.overlapLength, this.seekWindowLength) + this.seekLength;
    }
    get tempo() {
      return this._tempo;
    }
    get inputChunkSize() {
      return this.sampleReq;
    }
    get outputChunkSize() {
      return this.overlapLength + Math.max(0, this.seekWindowLength - 2 * this.overlapLength);
    }
    calculateOverlapLength(overlapInMsec = 0) {
      let newOvl;
      newOvl = this.sampleRate * overlapInMsec / 1e3;
      newOvl = newOvl < 16 ? 16 : newOvl;
      newOvl -= newOvl % 8;
      this.overlapLength = newOvl;
      this.refMidBuffer = new Float32Array(this.overlapLength * 2);
      this.midBuffer = new Float32Array(this.overlapLength * 2);
    }
    checkLimits(x, mi, ma) {
      return x < mi ? mi : x > ma ? ma : x;
    }
    calculateSequenceParameters() {
      let seq;
      let seek;
      if (this.autoSeqSetting) {
        seq = AUTOSEQ_C + AUTOSEQ_K * this._tempo;
        seq = this.checkLimits(seq, AUTOSEQ_AT_MAX, AUTOSEQ_AT_MIN);
        this.sequenceMs = Math.floor(seq + 0.5);
      }
      if (this.autoSeekSetting) {
        seek = AUTOSEEK_C + AUTOSEEK_K * this._tempo;
        seek = this.checkLimits(seek, AUTOSEEK_AT_MAX, AUTOSEEK_AT_MIN);
        this.seekWindowMs = Math.floor(seek + 0.5);
      }
      this.seekWindowLength = Math.floor(this.sampleRate * this.sequenceMs / 1e3);
      this.seekLength = Math.floor(this.sampleRate * this.seekWindowMs / 1e3);
    }
    set quickSeek(enable) {
      this._quickSeek = enable;
    }
    clone() {
      const result = new _Stretch();
      result.tempo = this._tempo;
      result.setParameters(this.sampleRate, this.sequenceMs, this.seekWindowMs, this.overlapMs);
      return result;
    }
    seekBestOverlapPosition() {
      return this._quickSeek ? this.seekBestOverlapPositionStereoQuick() : this.seekBestOverlapPositionStereo();
    }
    seekBestOverlapPositionStereo() {
      let bestOffset;
      let bestCorrelation;
      let correlation;
      let i = 0;
      this.preCalculateCorrelationReferenceStereo();
      bestOffset = 0;
      bestCorrelation = Number.MIN_VALUE;
      for (; i < this.seekLength; i = i + 1) {
        correlation = this.calculateCrossCorrelationStereo(2 * i, this.refMidBuffer);
        if (correlation > bestCorrelation) {
          bestCorrelation = correlation;
          bestOffset = i;
        }
      }
      return bestOffset;
    }
    seekBestOverlapPositionStereoQuick() {
      let bestOffset;
      let bestCorrelation;
      let correlation;
      let scanCount = 0;
      let correlationOffset;
      let tempOffset;
      this.preCalculateCorrelationReferenceStereo();
      bestCorrelation = Number.MIN_VALUE;
      bestOffset = 0;
      correlationOffset = 0;
      tempOffset = 0;
      for (; scanCount < 4; scanCount = scanCount + 1) {
        let j = 0;
        while (_SCAN_OFFSETS[scanCount][j]) {
          tempOffset = correlationOffset + _SCAN_OFFSETS[scanCount][j];
          if (tempOffset >= this.seekLength) {
            break;
          }
          correlation = this.calculateCrossCorrelationStereo(2 * tempOffset, this.refMidBuffer);
          if (correlation > bestCorrelation) {
            bestCorrelation = correlation;
            bestOffset = tempOffset;
          }
          j = j + 1;
        }
        correlationOffset = bestOffset;
      }
      return bestOffset;
    }
    preCalculateCorrelationReferenceStereo() {
      let i = 0;
      let context;
      let temp;
      for (; i < this.overlapLength; i = i + 1) {
        temp = i * (this.overlapLength - i);
        context = i * 2;
        this.refMidBuffer[context] = this.midBuffer[context] * temp;
        this.refMidBuffer[context + 1] = this.midBuffer[context + 1] * temp;
      }
    }
    calculateCrossCorrelationStereo(mixingPosition, compare) {
      const mixing = this._inputBuffer.vector;
      mixingPosition += this._inputBuffer.startIndex;
      let correlation = 0;
      let i = 2;
      const calcLength = 2 * this.overlapLength;
      let mixingOffset;
      for (; i < calcLength; i = i + 2) {
        mixingOffset = i + mixingPosition;
        correlation += mixing[mixingOffset] * compare[i] + mixing[mixingOffset + 1] * compare[i + 1];
      }
      return correlation;
    }
    overlap(overlapPosition) {
      this.overlapStereo(2 * overlapPosition);
    }
    overlapStereo(inputPosition) {
      const input = this._inputBuffer.vector;
      inputPosition += this._inputBuffer.startIndex;
      const output = this._outputBuffer.vector;
      const outputPosition = this._outputBuffer.endIndex;
      let i = 0;
      let context;
      let tempFrame;
      const frameScale = 1 / this.overlapLength;
      let fi;
      let inputOffset;
      let outputOffset;
      for (; i < this.overlapLength; i = i + 1) {
        tempFrame = (this.overlapLength - i) * frameScale;
        fi = i * frameScale;
        context = 2 * i;
        inputOffset = context + inputPosition;
        outputOffset = context + outputPosition;
        output[outputOffset + 0] = input[inputOffset + 0] * fi + this.midBuffer[context + 0] * tempFrame;
        output[outputOffset + 1] = input[inputOffset + 1] * fi + this.midBuffer[context + 1] * tempFrame;
      }
    }
    process() {
      let offset;
      let temp;
      let overlapSkip;
      if (this.midBuffer === null) {
        if (this._inputBuffer.frameCount < this.overlapLength) {
          return;
        }
        this.midBuffer = new Float32Array(this.overlapLength * 2);
        this._inputBuffer.receiveSamples(this.midBuffer, this.overlapLength);
      }
      while (this._inputBuffer.frameCount >= this.sampleReq) {
        offset = this.seekBestOverlapPosition();
        this._outputBuffer.ensureAdditionalCapacity(this.overlapLength);
        this.overlap(Math.floor(offset));
        this._outputBuffer.put(this.overlapLength);
        temp = this.seekWindowLength - 2 * this.overlapLength;
        if (temp > 0) {
          this._outputBuffer.putBuffer(this._inputBuffer, offset + this.overlapLength, temp);
        }
        const start = this._inputBuffer.startIndex + 2 * (offset + this.seekWindowLength - this.overlapLength);
        this.midBuffer.set(this._inputBuffer.vector.subarray(start, start + 2 * this.overlapLength));
        this.skipFract += this.nominalSkip;
        overlapSkip = Math.floor(this.skipFract);
        this.skipFract -= overlapSkip;
        this._inputBuffer.receive(overlapSkip);
      }
    }
  };
  var testFloatEqual = function(a, b) {
    return (a > b ? a - b : b - a) > 1e-10;
  };
  var SoundTouch = class _SoundTouch {
    constructor() {
      this.transposer = new RateTransposer(false);
      this.stretch = new Stretch(false);
      this._inputBuffer = new FifoSampleBuffer();
      this._intermediateBuffer = new FifoSampleBuffer();
      this._outputBuffer = new FifoSampleBuffer();
      this._rate = 0;
      this._tempo = 0;
      this.virtualPitch = 1;
      this.virtualRate = 1;
      this.virtualTempo = 1;
      this.calculateEffectiveRateAndTempo();
    }
    clear() {
      this.transposer.clear();
      this.stretch.clear();
    }
    clone() {
      const result = new _SoundTouch();
      result.rate = this.rate;
      result.tempo = this.tempo;
      return result;
    }
    get rate() {
      return this._rate;
    }
    set rate(rate) {
      this.virtualRate = rate;
      this.calculateEffectiveRateAndTempo();
    }
    set rateChange(rateChange) {
      this._rate = 1 + 0.01 * rateChange;
    }
    get tempo() {
      return this._tempo;
    }
    set tempo(tempo) {
      this.virtualTempo = tempo;
      this.calculateEffectiveRateAndTempo();
    }
    set tempoChange(tempoChange) {
      this.tempo = 1 + 0.01 * tempoChange;
    }
    set pitch(pitch) {
      this.virtualPitch = pitch;
      this.calculateEffectiveRateAndTempo();
    }
    set pitchOctaves(pitchOctaves) {
      this.pitch = Math.exp(0.69314718056 * pitchOctaves);
      this.calculateEffectiveRateAndTempo();
    }
    set pitchSemitones(pitchSemitones) {
      this.pitchOctaves = pitchSemitones / 12;
    }
    get inputBuffer() {
      return this._inputBuffer;
    }
    get outputBuffer() {
      return this._outputBuffer;
    }
    calculateEffectiveRateAndTempo() {
      const previousTempo = this._tempo;
      const previousRate = this._rate;
      this._tempo = this.virtualTempo / this.virtualPitch;
      this._rate = this.virtualRate * this.virtualPitch;
      if (testFloatEqual(this._tempo, previousTempo)) {
        this.stretch.tempo = this._tempo;
      }
      if (testFloatEqual(this._rate, previousRate)) {
        this.transposer.rate = this._rate;
      }
      if (this._rate > 1) {
        if (this._outputBuffer != this.transposer.outputBuffer) {
          this.stretch.inputBuffer = this._inputBuffer;
          this.stretch.outputBuffer = this._intermediateBuffer;
          this.transposer.inputBuffer = this._intermediateBuffer;
          this.transposer.outputBuffer = this._outputBuffer;
        }
      } else {
        if (this._outputBuffer != this.stretch.outputBuffer) {
          this.transposer.inputBuffer = this._inputBuffer;
          this.transposer.outputBuffer = this._intermediateBuffer;
          this.stretch.inputBuffer = this._intermediateBuffer;
          this.stretch.outputBuffer = this._outputBuffer;
        }
      }
    }
    process() {
      if (this._rate > 1) {
        this.stretch.process();
        this.transposer.process();
      } else {
        this.transposer.process();
        this.stretch.process();
      }
    }
  };
  var getWebAudioNode = function(context, filter, sourcePositionCallback = noop, bufferSize = 4096) {
    const node = context.createScriptProcessor(bufferSize, 2, 2);
    const samples = new Float32Array(bufferSize * 2);
    node.onaudioprocess = (event) => {
      let left = event.outputBuffer.getChannelData(0);
      let right = event.outputBuffer.getChannelData(1);
      let framesExtracted = filter.extract(samples, bufferSize);
      sourcePositionCallback(filter.sourcePosition);
      if (framesExtracted === 0) {
        filter.onEnd();
      }
      let i = 0;
      for (; i < framesExtracted; i++) {
        left[i] = samples[i * 2];
        right[i] = samples[i * 2 + 1];
      }
    };
    return node;
  };

  // src/content.ts
  var LANG = /^ja(-|$)/i.test(navigator.language) ? "ja" : "en";
  var MSG = {
    standard440: { ja: "440Hz \u6A19\u6E96", en: "440Hz Standard" },
    close: { ja: "\u9589\u3058\u308B", en: "Close" },
    closeAria: { ja: "\u30C1\u30E5\u30FC\u30CB\u30F3\u30B0\u30D1\u30CD\u30EB\u3092\u9589\u3058\u308B", en: "Close the tuning panel" },
    myPresets: { ja: "\u30DE\u30A4\u30D7\u30EA\u30BB\u30C3\u30C8", en: "My presets" },
    customTitle: {
      ja: "\u8A73\u7D30\u30AB\u30B9\u30BF\u30E0\uFF08\u5C0F\u6570\u7B2C10\u4F4D\u307E\u3067\uFF09",
      en: "Custom frequency (up to 10 decimals)"
    },
    placeholder: { ja: "\u4F8B: 432.0981", en: "e.g. 432.0981" },
    inputAria: { ja: "\u30AB\u30B9\u30BF\u30E0\u5468\u6CE2\u6570(Hz)", en: "Custom frequency (Hz)" },
    apply: { ja: "\u9069\u7528", en: "Apply" },
    save: { ja: "\u4FDD\u5B58", en: "Save" },
    deleteTitle: { ja: "\u3053\u306E\u30D7\u30EA\u30BB\u30C3\u30C8\u3092\u524A\u9664", en: "Delete this preset" },
    noMedia: { ja: "\u518D\u751F\u4E2D\u306E\u30E1\u30C7\u30A3\u30A2\u304C\u3042\u308A\u307E\u305B\u3093", en: "No media is playing" },
    titleOff: {
      ja: "\u30AF\u30EA\u30C3\u30AF\u3067\u30C1\u30E5\u30FC\u30CB\u30F3\u30B0\u8A2D\u5B9A\uFF08SolPlayer Tune\uFF09",
      en: "Click to open tuning settings (SolPlayer Tune)"
    },
    noteIos: {
      ja: "440Hz\u3067\u7121\u5909\u63DB\u306B\u623B\u308A\u307E\u3059\u3002\u97F3\u58F0\u306E\u4FDD\u5B58\u306F\u3057\u307E\u305B\u3093\u3002iOS\u3067\u306F\u518D\u751F\u901F\u5EA6\u65B9\u5F0F\u3067\u5909\u63DB\u3059\u308B\u305F\u3081\u3001\u518D\u751F\u304C\u308F\u305A\u304B\u306B\u5909\u308F\u308A\u307E\u3059\uFF08432Hz\u3067\u7D041.8%\u3086\u3063\u304F\u308A\u3002\u6620\u50CF\u3082\u540C\u671F\u3059\u308B\u306E\u3067\u30BA\u30EC\u306F\u751F\u3058\u307E\u305B\u3093\uFF09\u3002",
      en: "Set 440Hz to fully restore the original audio. Nothing is saved. On iOS, conversion uses the playback-rate method, so playback changes slightly (about 1.8% slower at 432Hz; the video stays in sync, so there is no lip-sync drift)."
    },
    noteRate: {
      ja: "440Hz\u3067\u7121\u5909\u63DB\u306B\u623B\u308A\u307E\u3059\u3002\u97F3\u58F0\u306E\u4FDD\u5B58\u306F\u3057\u307E\u305B\u3093\u3002\u3053\u306E\u30B5\u30A4\u30C8\u3067\u306F\u518D\u751F\u901F\u5EA6\u65B9\u5F0F\u3067\u5909\u63DB\u3057\u307E\u3059\uFF08432Hz\u3067\u7D041.8%\u3086\u3063\u304F\u308A\u3002DRM\u4FDD\u8B77\u30FBCORS\u5236\u9650\u306E\u3042\u308B\u30E1\u30C7\u30A3\u30A2\u3067\u97F3\u304C\u6D88\u3048\u308B\u306E\u3092\u9632\u3050\u305F\u3081\u306E\u65B9\u5F0F\u3067\u3059\uFF09\u3002",
      en: "Set 440Hz to fully restore the original audio. Nothing is saved. On this site, conversion uses the playback-rate method (about 1.8% slower at 432Hz) to keep DRM/CORS-restricted media from going silent."
    },
    noteSp: {
      ja: "440Hz\u3067\u7121\u5909\u63DB\u306B\u623B\u308A\u307E\u3059\u3002\u97F3\u58F0\u306E\u4FDD\u5B58\u306F\u3057\u307E\u305B\u3093\u3002\u5909\u63DB\u4E2D\u306F\u51E6\u7406\u306E\u90FD\u5408\u4E0A\u3001\u6620\u50CF\u3088\u308A\u97F3\u304C\u7D040.2\u301C0.3\u79D2\u9045\u308C\u307E\u3059\uFF08\u97F3\u697D\u7528\u9014\u3067\u306F\u5B9F\u7528\u4E0A\u554F\u984C\u3042\u308A\u307E\u305B\u3093\uFF09\u3002",
      en: "Set 440Hz to fully restore the original audio. Nothing is saved. While converting, the audio lags the video by about 0.2-0.3s due to real-time processing (not a problem for music listening)."
    },
    noteWorklet: {
      ja: "440Hz\u3067\u7121\u5909\u63DB\u306B\u623B\u308A\u307E\u3059\u3002\u97F3\u58F0\u306E\u4FDD\u5B58\u306F\u3057\u307E\u305B\u3093\u3002\u5909\u63DB\u4E2D\u306F\u51E6\u7406\u306E\u90FD\u5408\u4E0A\u3001\u6620\u50CF\u3088\u308A\u97F3\u304C\u308F\u305A\u304B\uFF08\u7D040.15\u79D2\uFF09\u306B\u9045\u308C\u307E\u3059\uFF08\u97F3\u697D\u7528\u9014\u3067\u306F\u5B9F\u7528\u4E0A\u554F\u984C\u3042\u308A\u307E\u305B\u3093\uFF09\u3002",
      en: "Set 440Hz to fully restore the original audio. Nothing is saved. While converting, the audio lags the video slightly (about 0.15s) due to real-time processing (not a problem for music listening)."
    }
  };
  function t(key) {
    return MSG[key][LANG];
  }
  var OFFICIAL_PRESETS = [
    { hz: 440, label: "" },
    // 440はビルド時にt('standard440')を使う
    { hz: 432, label: "432Hz" },
    { hz: 437, label: "437Hz" },
    { hz: 444, label: "444Hz" }
  ];
  var BASE_HZ = 440;
  var MIN_HZ = 200;
  var MAX_HZ = 999;
  var MAX_MY_PRESETS = 12;
  var STORAGE_KEY = "solplayer-tune-hz";
  var PRESETS_KEY = "solplayer-tune-presets";
  var CAPTURE_BUFFER = 4096;
  var OUTPUT_BUFFER = 4096;
  var PRIME_FRAMES = 8192;
  function toSemitones(baseHz, targetHz) {
    return 12 * Math.log2(targetHz / baseHz);
  }
  var VERSION = (() => {
    try {
      const api = globalThis;
      return (api.browser ?? api.chrome)?.runtime?.getManifest?.()?.version ?? "";
    } catch {
      return "";
    }
  })();
  var IS_IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  var StreamQueue = class {
    queue = [];
    readFrames = 0;
    available = 0;
    primed = false;
    push(interleaved) {
      this.queue.push(interleaved);
      this.available += interleaved.length / 2;
      while (this.available > 96e3 && this.queue.length > 1) {
        const dropped = this.queue.shift();
        this.available -= dropped.length / 2 - this.readFrames;
        this.readFrames = 0;
      }
    }
    extract(target, numFrames) {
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
  };
  function workletModuleUrl() {
    try {
      const api = globalThis;
      const url = (api.browser ?? api.chrome)?.runtime?.getURL?.("worklet.js");
      if (url) return url;
    } catch {
    }
    const injected = window.__solplayerWorkletUrl;
    return injected ?? null;
  }
  var TuneEngine = class {
    ctx = null;
    source = null;
    captureNode = null;
    outputNode = null;
    muteGain = null;
    soundtouch = null;
    workletNode = null;
    workletReady = null;
    workletReadyCtx = null;
    backend = null;
    /** setFrequency呼び出しの世代。engage中のawait後に状態が変わって
     * いないかの確認に使う（古い適用が新しい適用を上書きしない） */
    opSeq = 0;
    video = null;
    converting = false;
    /* ---- 再生速度方式（iOSフォールバック） ---- */
    rateMode = IS_IOS;
    /** サイト/ユーザーが選んだ素の再生速度（この上に変換倍率を掛ける） */
    baseRate = 1;
    rateRatio = 1;
    /** 自分で設定した速度（ratechangeイベントの自他判定に使う） */
    expectedRate = null;
    onRateChange = () => {
      const video = this.video;
      if (!video) return;
      if (this.expectedRate !== null && Math.abs(video.playbackRate - this.expectedRate) < 1e-6) {
        return;
      }
      this.baseRate = video.playbackRate;
      if (this.rateRatio !== 1) this.applyRate(video);
    };
    applyRate(video) {
      const v = video;
      v.preservesPitch = this.rateRatio === 1;
      v.webkitPreservesPitch = this.rateRatio === 1;
      this.expectedRate = this.baseRate * this.rateRatio;
      video.playbackRate = this.expectedRate;
    }
    detachRateVideo() {
      const video = this.video;
      if (!video) return;
      video.removeEventListener("ratechange", this.onRateChange);
      const v = video;
      v.preservesPitch = true;
      v.webkitPreservesPitch = true;
      this.expectedRate = this.baseRate;
      video.playbackRate = this.baseRate;
    }
    setFrequencyByRate(video, hz) {
      if (this.video !== video) {
        this.detachRateVideo();
        this.video = video;
        this.baseRate = video.playbackRate > 0 ? video.playbackRate : 1;
        video.addEventListener("ratechange", this.onRateChange);
      }
      this.rateRatio = hz / BASE_HZ;
      this.converting = hz !== BASE_HZ;
      this.applyRate(video);
      return true;
    }
    /** ユーザー操作（ジェスチャ）前でも安全に適用できるモードか */
    isRateMode() {
      return this.rateMode;
    }
    /** いま実際に変換が効いているか（UI表示を実態に同期させるために使う） */
    isConverting() {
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
    reassertRate() {
      if (!this.rateMode || !this.converting || !this.video) return;
      this.applyRate(this.video);
    }
    /** テスト用: 変換方式を強制切替（切替前に現在の変換は解除する） */
    setRateMode(on) {
      if (this.rateMode === on) return;
      if (this.video) void this.setFrequency(this.video, BASE_HZ);
      this.rateMode = on;
    }
    /** 現在の対象videoに接続（初回のみcreateMediaElementSource） */
    ensureGraph(video) {
      if (this.source && this.video === video) return true;
      if (this.source && this.video !== video) {
        this.teardownProcessing();
        this.source.disconnect();
        this.source = null;
        this.converting = false;
      }
      try {
        if (!this.ctx) {
          this.ctx = new AudioContext();
        }
        void this.ctx.resume();
        this.source = this.ctx.createMediaElementSource(video);
        this.video = video;
        this.source.connect(this.ctx.destination);
        return true;
      } catch {
        return false;
      }
    }
    teardownProcessing() {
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
    ensureWorkletModule(ctx) {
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
    async engage(targetHz) {
      if (!this.ctx || !this.source) return;
      if (this.converting) {
        if (this.workletNode) {
          this.workletNode.port.postMessage({
            type: "pitch",
            semitones: toSemitones(BASE_HZ, targetHz)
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
        if (seq !== this.opSeq || this.ctx !== ctx || this.source !== source || this.converting) {
          return;
        }
        try {
          const node = new AudioWorkletNode(ctx, "solplayer-tune", {
            numberOfInputs: 1,
            numberOfOutputs: 1,
            outputChannelCount: [2],
            channelCount: 2,
            channelCountMode: "explicit"
          });
          node.port.postMessage({
            type: "pitch",
            semitones: toSemitones(BASE_HZ, targetHz)
          });
          source.disconnect();
          source.connect(node);
          node.connect(ctx.destination);
          this.workletNode = node;
          this.backend = "worklet";
          this.converting = true;
          return;
        } catch {
        }
      }
      if (seq !== this.opSeq || this.ctx !== ctx || this.source !== source || this.converting) {
        return;
      }
      this.engageScriptProcessor(targetHz);
    }
    /** 変換ON（従来方式）: source → capture → SoundTouch → destination */
    engageScriptProcessor(targetHz) {
      if (!this.ctx || !this.source) return;
      if (!this.converting) {
        this.source.disconnect();
        const queue = new StreamQueue();
        const soundtouch = new SoundTouch();
        soundtouch.tempo = 1;
        soundtouch.pitchSemitones = toSemitones(BASE_HZ, targetHz);
        const filter = new SimpleFilter(
          { extract: (t2, n) => queue.extract(t2, n) },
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
        const muteGain = this.ctx.createGain();
        muteGain.gain.value = 0;
        this.source.connect(captureNode);
        captureNode.connect(muteGain);
        muteGain.connect(this.ctx.destination);
        const outputNode = getWebAudioNode(this.ctx, filter, void 0, OUTPUT_BUFFER);
        outputNode.connect(this.ctx.destination);
        this.captureNode = captureNode;
        this.outputNode = outputNode;
        this.muteGain = muteGain;
        this.soundtouch = soundtouch;
        this.backend = "scriptprocessor";
        this.converting = true;
      } else if (this.soundtouch) {
        this.soundtouch.pitchSemitones = toSemitones(BASE_HZ, targetHz);
      }
    }
    /** 変換OFF: source → destination 直結（無変換・低遅延） */
    bypass() {
      if (!this.ctx || !this.source) return;
      if (!this.converting) return;
      this.source.disconnect();
      this.teardownProcessing();
      this.source.connect(this.ctx.destination);
      this.converting = false;
    }
    /** 変換中だが対象videoが差し替わった（SPA遷移等）ときtrue */
    needsReattach(video) {
      return this.converting && this.video !== null && this.video !== video;
    }
    /** 現在使用中の変換バックエンド（UI表示・テスト用） */
    getBackend() {
      if (!this.converting) return "";
      if (this.rateMode) return "rate";
      return this.backend ?? "";
    }
    async setFrequency(video, hz) {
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
  };
  var engine = new TuneEngine();
  var decidedKey = "";
  var deciding = null;
  var modeOverride = false;
  function mediaSrcKey(media) {
    const src = media.currentSrc || media.src;
    if (!src) return "";
    try {
      const u = new URL(src, location.href);
      return u.protocol === "blob:" || u.protocol === "data:" ? u.protocol : u.origin;
    } catch {
      return "invalid";
    }
  }
  async function reloadWith(media, cross) {
    const t2 = media.currentTime;
    const wasPlaying = !media.paused && !media.ended;
    media.crossOrigin = cross;
    media.load();
    const ok = await new Promise((resolve) => {
      const timer = setTimeout(() => done(false), 4e3);
      const done = (v) => {
        clearTimeout(timer);
        media.removeEventListener("loadedmetadata", onOk);
        media.removeEventListener("error", onNg);
        resolve(v);
      };
      const onOk = () => done(true);
      const onNg = () => done(false);
      media.addEventListener("loadedmetadata", onOk);
      media.addEventListener("error", onNg);
    });
    if (ok) {
      try {
        if (Number.isFinite(t2) && t2 > 0) media.currentTime = t2;
        if (wasPlaying) await media.play();
      } catch {
      }
    }
    return ok;
  }
  async function probeMode(media) {
    if (media.mediaKeys) {
      return "rate";
    }
    const src = media.currentSrc || media.src;
    if (!src) return "webaudio";
    let u;
    try {
      u = new URL(src, location.href);
    } catch {
      return "rate";
    }
    if (u.protocol === "blob:" || u.protocol === "data:") return "webaudio";
    if (u.origin === location.origin) return "webaudio";
    try {
      const res = await fetch(src, {
        method: "GET",
        headers: { Range: "bytes=0-1" },
        mode: "cors",
        credentials: "omit"
      });
      if (!res.ok && res.status !== 206) return "rate";
    } catch {
      return "rate";
    }
    if (media.crossOrigin !== "anonymous") {
      const upgraded = await reloadWith(media, "anonymous");
      if (!upgraded) {
        await reloadWith(media, null);
        return "rate";
      }
    }
    return "webaudio";
  }
  async function ensureModeFor(media) {
    if (IS_IOS || modeOverride) return;
    if (!engine.isRateMode() && media.mediaKeys) {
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
      engine.setRateMode(mode === "rate");
      decidedKey = key;
    })();
    try {
      await deciding;
    } finally {
      deciding = null;
    }
  }
  function formatHz(hz) {
    return String(Number(hz.toFixed(10)));
  }
  function isValidHz(hz) {
    return Number.isFinite(hz) && hz >= MIN_HZ && hz <= MAX_HZ;
  }
  function loadHz() {
    try {
      const raw = Number.parseFloat(localStorage.getItem(STORAGE_KEY) ?? "");
      if (isValidHz(raw)) return raw;
    } catch {
    }
    return BASE_HZ;
  }
  function saveHz(hz) {
    try {
      localStorage.setItem(STORAGE_KEY, formatHz(hz));
    } catch {
    }
  }
  function loadMyPresets() {
    try {
      const parsed = JSON.parse(localStorage.getItem(PRESETS_KEY) ?? "[]");
      if (Array.isArray(parsed)) {
        return parsed.map(Number).filter(isValidHz).slice(0, MAX_MY_PRESETS);
      }
    } catch {
    }
    return [];
  }
  function saveMyPresets(presets) {
    try {
      localStorage.setItem(
        PRESETS_KEY,
        JSON.stringify(presets.slice(0, MAX_MY_PRESETS).map(formatHz))
      );
    } catch {
    }
  }
  function findMedia() {
    const all = Array.from(
      document.querySelectorAll("video, audio")
    );
    const isYt = (m) => m.classList.contains("html5-main-video");
    const playing = all.filter((m) => !m.paused && !m.ended);
    return playing.find(isYt) ?? playing[0] ?? all.find(isYt) ?? all.find((m) => (m.currentSrc || m.src) !== "") ?? all[0] ?? null;
  }
  var AURORA_BG = "radial-gradient(120% 90% at 15% 10%, rgba(255,182,222,0.55), transparent 60%),radial-gradient(120% 100% at 85% 15%, rgba(168,196,255,0.5), transparent 60%),radial-gradient(130% 110% at 50% 100%, rgba(178,242,213,0.45), transparent 65%),rgba(255,255,255,0.86)";
  var ACTIVE_GRADIENT = "linear-gradient(135deg, #a78bfa 0%, #f472b6 100%)";
  var INK = "#1f2430";
  function styleChip(el, active) {
    Object.assign(el.style, {
      padding: "7px 12px",
      borderRadius: "9999px",
      border: active ? "1px solid transparent" : "1px solid rgba(31,36,48,0.14)",
      background: active ? ACTIVE_GRADIENT : "rgba(255,255,255,0.75)",
      color: active ? "#fff" : INK,
      font: "600 12px/1 system-ui, sans-serif",
      cursor: "pointer",
      boxShadow: active ? "0 4px 14px rgba(167,139,250,0.45)" : "0 1px 4px rgba(31,36,48,0.08)"
    });
  }
  var ui = null;
  var currentHz = loadHz();
  async function applyHz(hz) {
    const media = findMedia();
    if (!media) return false;
    await ensureModeFor(media);
    const ok = await engine.setFrequency(media, hz);
    if (ok) {
      currentHz = hz;
      saveHz(hz);
    }
    return ok;
  }
  function buildUi() {
    const wrap = document.createElement("div");
    wrap.id = "solplayer-tune-wrap";
    Object.assign(wrap.style, {
      position: "relative",
      zIndex: "2147483647",
      display: "inline-block",
      font: "13px system-ui, sans-serif"
    });
    const btn = document.createElement("button");
    btn.id = "solplayer-tune-btn";
    btn.type = "button";
    Object.assign(btn.style, {
      padding: "10px 16px",
      borderRadius: "9999px",
      border: "1px solid rgba(255,255,255,0.7)",
      color: INK,
      font: "600 13px/1 system-ui, sans-serif",
      letterSpacing: "0.03em",
      cursor: "pointer",
      backdropFilter: "blur(14px)",
      boxShadow: "0 8px 24px rgba(31,36,48,0.25)"
    });
    const panel = document.createElement("div");
    panel.id = "solplayer-tune-panel";
    Object.assign(panel.style, {
      position: "absolute",
      right: "0",
      width: "272px",
      padding: "14px",
      borderRadius: "20px",
      border: "1px solid rgba(255,255,255,0.65)",
      background: AURORA_BG,
      backdropFilter: "blur(18px)",
      boxShadow: "0 16px 48px rgba(31,38,60,0.3)",
      color: INK,
      display: "none",
      textAlign: "left"
    });
    const header = document.createElement("div");
    Object.assign(header.style, {
      display: "flex",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: "10px"
    });
    const title = document.createElement("div");
    title.textContent = VERSION ? `SolPlayer Tune v${VERSION}` : "SolPlayer Tune";
    Object.assign(title.style, {
      font: "700 12px/1 system-ui, sans-serif",
      letterSpacing: "0.08em",
      opacity: "0.75"
    });
    const closeBtn = document.createElement("button");
    closeBtn.id = "solplayer-tune-close";
    closeBtn.type = "button";
    closeBtn.textContent = "\xD7";
    closeBtn.title = t("close");
    closeBtn.setAttribute("aria-label", t("closeAria"));
    Object.assign(closeBtn.style, {
      width: "28px",
      height: "28px",
      borderRadius: "9999px",
      border: "1px solid rgba(31,36,48,0.14)",
      background: "rgba(255,255,255,0.75)",
      color: INK,
      font: "600 15px/1 system-ui, sans-serif",
      cursor: "pointer",
      flex: "none"
    });
    const officialRow = document.createElement("div");
    Object.assign(officialRow.style, {
      display: "flex",
      flexWrap: "wrap",
      gap: "6px"
    });
    const myTitle = document.createElement("div");
    myTitle.textContent = t("myPresets");
    Object.assign(myTitle.style, {
      font: "600 11px/1 system-ui, sans-serif",
      opacity: "0.65",
      margin: "12px 0 6px"
    });
    const myRow = document.createElement("div");
    myRow.id = "solplayer-tune-my-presets";
    Object.assign(myRow.style, {
      display: "flex",
      flexWrap: "wrap",
      gap: "6px"
    });
    const customTitle = document.createElement("div");
    customTitle.textContent = t("customTitle");
    Object.assign(customTitle.style, {
      font: "600 11px/1 system-ui, sans-serif",
      opacity: "0.65",
      margin: "12px 0 6px"
    });
    const customRow = document.createElement("div");
    Object.assign(customRow.style, {
      display: "flex",
      gap: "6px"
    });
    const input = document.createElement("input");
    input.id = "solplayer-tune-custom";
    input.type = "text";
    input.inputMode = "decimal";
    input.placeholder = t("placeholder");
    input.setAttribute("aria-label", t("inputAria"));
    Object.assign(input.style, {
      flex: "1",
      minWidth: "0",
      padding: "8px 10px",
      borderRadius: "12px",
      border: "1px solid rgba(31,36,48,0.16)",
      background: "rgba(255,255,255,0.8)",
      color: INK,
      font: "600 12px/1 system-ui, sans-serif"
    });
    const applyBtn = document.createElement("button");
    applyBtn.id = "solplayer-tune-apply";
    applyBtn.type = "button";
    applyBtn.textContent = t("apply");
    styleChip(applyBtn, true);
    const saveBtn = document.createElement("button");
    saveBtn.id = "solplayer-tune-save";
    saveBtn.type = "button";
    saveBtn.textContent = t("save");
    styleChip(saveBtn, false);
    const note = document.createElement("div");
    Object.assign(note.style, {
      font: "500 10px/1.5 system-ui, sans-serif",
      opacity: "0.55",
      marginTop: "10px"
    });
    customRow.append(input, applyBtn, saveBtn);
    header.append(title, closeBtn);
    panel.append(header, officialRow, myTitle, myRow, customTitle, customRow, note);
    wrap.append(btn, panel);
    closeBtn.addEventListener("click", () => {
      panel.style.display = "none";
    });
    const showError = (message) => {
      input.value = "";
      input.placeholder = message;
    };
    const render = () => {
      note.textContent = engine.isRateMode() ? IS_IOS ? t("noteIos") : t("noteRate") : engine.getBackend() === "scriptprocessor" ? t("noteSp") : t("noteWorklet");
      btn.textContent = `\u266A ${formatHz(currentHz)}Hz`;
      const active = currentHz !== BASE_HZ;
      const engaged = engine.isConverting();
      btn.dataset.state = active ? engaged ? "on" : "pending" : "off";
      btn.style.background = active && engaged ? ACTIVE_GRADIENT : "rgba(255,255,255,0.82)";
      btn.style.color = active && engaged ? "#fff" : INK;
      btn.style.border = active && !engaged ? "2px dashed #a78bfa" : "1px solid rgba(255,255,255,0.7)";
      btn.style.boxShadow = active && engaged ? "0 8px 24px rgba(167,139,250,0.5)" : "0 8px 24px rgba(31,36,48,0.25)";
      btn.title = active && engaged ? LANG === "ja" ? `${formatHz(currentHz)}Hz\u3067\u5909\u63DB\u4E2D\u3002\u30AF\u30EA\u30C3\u30AF\u3067\u8A2D\u5B9A` : `Converting at ${formatHz(currentHz)}Hz. Click for settings` : active ? LANG === "ja" ? `${formatHz(currentHz)}Hz\u3092\u9078\u629E\u4E2D\uFF08\u30DA\u30FC\u30B8\u3092\u4E00\u5EA6\u30AF\u30EA\u30C3\u30AF/\u518D\u751F\u958B\u59CB\u3059\u308B\u3068\u5909\u63DB\u304C\u59CB\u307E\u308A\u307E\u3059\uFF09` : `${formatHz(currentHz)}Hz selected (conversion starts after you click the page or playback begins)` : t("titleOff");
      officialRow.replaceChildren(
        ...OFFICIAL_PRESETS.map(({ hz, label }) => {
          const chip = document.createElement("button");
          chip.type = "button";
          chip.textContent = hz === BASE_HZ ? t("standard440") : label;
          chip.dataset.hz = formatHz(hz);
          styleChip(chip, hz === currentHz);
          chip.addEventListener("click", () => {
            void applyHz(hz).then((ok) => {
              if (!ok) showError(t("noMedia"));
              render();
            });
          });
          return chip;
        })
      );
      const myPresets = loadMyPresets();
      myTitle.style.display = myPresets.length > 0 ? "" : "none";
      myRow.style.display = myPresets.length > 0 ? "flex" : "none";
      myRow.replaceChildren(
        ...myPresets.map((hz) => {
          const chip = document.createElement("div");
          chip.dataset.hz = formatHz(hz);
          Object.assign(chip.style, {
            display: "inline-flex",
            alignItems: "center",
            gap: "2px"
          });
          const apply = document.createElement("button");
          apply.type = "button";
          apply.textContent = `${formatHz(hz)}Hz`;
          styleChip(apply, hz === currentHz);
          apply.style.borderRadius = "9999px 0 0 9999px";
          apply.addEventListener("click", () => {
            void applyHz(hz).then((ok) => {
              if (!ok) showError(t("noMedia"));
              render();
            });
          });
          const del = document.createElement("button");
          del.type = "button";
          del.textContent = "\xD7";
          del.title = t("deleteTitle");
          del.setAttribute(
            "aria-label",
            LANG === "ja" ? `${formatHz(hz)}Hz\u306E\u30D7\u30EA\u30BB\u30C3\u30C8\u3092\u524A\u9664` : `Delete the ${formatHz(hz)}Hz preset`
          );
          styleChip(del, false);
          del.style.borderRadius = "0 9999px 9999px 0";
          del.style.padding = "7px 9px";
          del.addEventListener("click", () => {
            saveMyPresets(loadMyPresets().filter((p) => p !== hz));
            render();
          });
          chip.append(apply, del);
          return chip;
        })
      );
    };
    const parseInput = () => {
      const hz = Number.parseFloat(input.value.trim());
      if (!isValidHz(hz)) {
        showError(
          LANG === "ja" ? `${MIN_HZ}\u301C${MAX_HZ}\u306E\u6570\u5024\u3092\u5165\u529B` : `Enter a number ${MIN_HZ}-${MAX_HZ}`
        );
        return null;
      }
      return Number(hz.toFixed(10));
    };
    applyBtn.addEventListener("click", () => {
      const hz = parseInput();
      if (hz === null) return;
      void applyHz(hz).then((ok) => {
        if (!ok) showError(t("noMedia"));
        render();
      });
    });
    saveBtn.addEventListener("click", () => {
      const hz = parseInput();
      if (hz === null) return;
      const officials = OFFICIAL_PRESETS.map((p) => p.hz);
      const presets = loadMyPresets().filter((p) => p !== hz);
      if (!officials.includes(hz)) {
        presets.unshift(hz);
        saveMyPresets(presets);
      }
      void applyHz(hz).then((ok) => {
        if (!ok) showError(t("noMedia"));
        render();
      });
    });
    btn.addEventListener("click", () => {
      const open = panel.style.display === "none";
      if (open) {
        panel.style.top = wrap.style.position === "fixed" ? "" : "calc(100% + 8px)";
        panel.style.bottom = wrap.style.position === "fixed" ? "calc(100% + 8px)" : "";
      }
      panel.style.display = open ? "block" : "none";
    });
    document.addEventListener("click", (e) => {
      const target = e.target;
      if (panel.style.display !== "none" && target.isConnected && !wrap.contains(target)) {
        panel.style.display = "none";
      }
    });
    render();
    return { wrap, render };
  }
  function placeUi(wrap) {
    const below = document.querySelector("#below");
    if (below) {
      let host = document.getElementById("solplayer-tune-host");
      if (!host) {
        host = document.createElement("div");
        host.id = "solplayer-tune-host";
        Object.assign(host.style, {
          display: "flex",
          justifyContent: "flex-end",
          margin: "8px 0 4px"
        });
      }
      if (host.parentElement !== below) {
        below.prepend(host);
      }
      if (wrap.parentElement !== host) {
        host.appendChild(wrap);
      }
      wrap.style.position = "relative";
      wrap.style.right = "";
      wrap.style.bottom = "";
      return;
    }
    if (!wrap.isConnected) {
      document.documentElement.appendChild(wrap);
    }
    wrap.style.position = "fixed";
    wrap.style.right = "16px";
    wrap.style.bottom = "16px";
  }
  function injectUi() {
    if (!ui) {
      ui = buildUi();
    }
    placeUi(ui.wrap);
  }
  var ENGAGE_RETRY_MS = 500;
  var ENGAGE_MAX_RETRIES = 30;
  var engageTimer = null;
  function hasUserActivation() {
    const activation = navigator.userActivation;
    return activation?.hasBeenActive === true;
  }
  async function tryEngageSaved() {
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
  var engageBusy = false;
  function engageWithRetry() {
    if (engageTimer !== null) return;
    let tries = 0;
    const attempt = () => {
      if (engageBusy) return;
      engageBusy = true;
      void tryEngageSaved().then((ok) => {
        if (ok || ++tries >= ENGAGE_MAX_RETRIES) {
          if (engageTimer !== null) window.clearInterval(engageTimer);
          engageTimer = null;
        }
      }).finally(() => {
        engageBusy = false;
      });
    };
    engageTimer = window.setInterval(attempt, ENGAGE_RETRY_MS);
    attempt();
  }
  function autoEngageSavedFrequency() {
    if (currentHz === BASE_HZ) return;
    if (engine.isRateMode() || hasUserActivation()) {
      engageWithRetry();
      return;
    }
    const onGesture = () => {
      document.removeEventListener("pointerdown", onGesture, true);
      document.removeEventListener("keydown", onGesture, true);
      engageWithRetry();
    };
    document.addEventListener("pointerdown", onGesture, true);
    document.addEventListener("keydown", onGesture, true);
  }
  injectUi();
  autoEngageSavedFrequency();
  document.addEventListener(
    "play",
    (e) => {
      if (!(e.target instanceof HTMLMediaElement)) return;
      if (currentHz === BASE_HZ) return;
      const media = e.target;
      if (engine.isConverting()) {
        if (engine.needsReattach(media)) {
          void ensureModeFor(media).then(() => engine.setFrequency(media, currentHz)).then((ok) => {
            if (ok) ui?.render();
          });
          return;
        }
        engine.reassertRate();
        return;
      }
      if (engine.isRateMode() || hasUserActivation()) {
        engageWithRetry();
      }
    },
    true
  );
  document.addEventListener(
    "loadedmetadata",
    (e) => {
      if (e.target instanceof HTMLMediaElement) {
        engine.reassertRate();
      }
    },
    true
  );
  var injectQueued = false;
  new MutationObserver(() => {
    if (injectQueued) return;
    injectQueued = true;
    setTimeout(() => {
      injectQueued = false;
      injectUi();
      const video = findMedia();
      if (!video || currentHz === BASE_HZ) return;
      if (engine.needsReattach(video)) {
        void ensureModeFor(video).then(() => engine.setFrequency(video, currentHz)).then((ok) => {
          if (ok) ui?.render();
        });
        return;
      }
      if (!engine.isConverting() && (engine.isRateMode() || hasUserActivation())) {
        void tryEngageSaved();
        return;
      }
      engine.reassertRate();
    }, 500);
  }).observe(document.documentElement, { childList: true, subtree: true });
  window.__solplayerTune = {
    setFrequency: async (hz) => {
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
    setRateMode: (on) => {
      modeOverride = true;
      engine.setRateMode(on);
    },
    getBackend: () => engine.getBackend(),
    isRateMode: () => engine.isRateMode(),
    isConverting: () => engine.isConverting()
  };
})();
