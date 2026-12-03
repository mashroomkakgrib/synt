const syntVoices = [
  {
    key: 'rhythmGuitar', button: 'arrow-button2', name: 'Rhythm Guitar',
    oscillator: { type: 'square' }, envelope: { attack: 0.003, decay: 0.08, sustain: 0.36, release: 0.045 },
    filter: 2600, drive: 0.22, level: -20, pan: -0.5,
  },
  {
    key: 'bassGuitar', button: 'arrow-button3', name: 'Bass Guitar',
    oscillator: { type: 'triangle' }, envelope: { attack: 0.006, decay: 0.12, sustain: 0.67, release: 0.06 },
    filter: 1180, drive: 0.12, level: -12, pan: 0,
  },
  {
    key: 'leadGuitar', button: 'arrow-button4', name: 'Lead Guitar',
    oscillator: { type: 'pulse', width: -0.26 }, envelope: { attack: 0.004, decay: 0.12, sustain: 0.54, release: 0.07 },
    filter: 3400, drive: 0.27, level: -16.5, pan: 0.5,
  },
  {
    key: 'lead1', button: 'round-button1', name: 'Lead 1',
    oscillator: { type: 'pulse', width: -0.5 }, envelope: { attack: 0.003, decay: 0.1, sustain: 0.52, release: 0.06 },
    filter: 4200, level: -21, pan: -0.24,
  },
  {
    key: 'lead2', button: 'round-button2', name: 'Lead 2',
    oscillator: { type: 'pulse', width: -0.75 }, envelope: { attack: 0.008, decay: 0.16, sustain: 0.42, release: 0.09 },
    filter: 3600, level: -21, pan: 0.28,
  },
];

const syntDrums = { key: 'drums', button: 'arrow-button1', name: 'Drums' };

function createSyntDrums(Tone, { events, intro }, master, loopTicks) {
  const gate = new Tone.Gain(0).connect(master);
  const channel = new Tone.Channel({ volume: -3 }).connect(gate);
  const bus = new Tone.Filter(40, 'highpass').connect(channel);

  const kickFilter = new Tone.Filter(2200, 'lowpass').connect(bus);
  const kick = new Tone.MembraneSynth({
    pitchDecay: 0.012,
    octaves: 3.8,
    oscillator: { type: 'triangle' },
    envelope: { attack: 0.001, decay: 0.061, sustain: 0, release: 0.016 },
    volume: -2,
  }).connect(kickFilter);

  const makeNoise = ({ clock, tap, duration, decay, frequency, filterType, volume, pan }) => {
    const panner = new Tone.Panner(pan).connect(bus);
    const filter = new Tone.Filter(frequency, filterType).connect(panner);
    const sampleRate = Tone.getContext().sampleRate;
    const samples = new Float32Array(Math.ceil(sampleRate * duration));
    let register = 1;
    let lastStep = -1;

    // Console-style one-bit noise. The register advances at the instrument clock,
    // so its two output levels are held between clock pulses.
    for (let index = 0; index < samples.length; index++) {
      const time = index / sampleRate;
      const step = Math.floor(time * clock);
      if (step !== lastStep) {
        const feedback = (register ^ (register >> tap)) & 1;
        register = (register >> 1) | (feedback << 14);
        lastStep = step;
      }

      const attack = Math.min(time / 0.0007, 1);
      const tail = Math.min((duration - time) / 0.004, 1);
      samples[index] = (register & 1 ? -1 : 1) * attack * Math.exp(-time / decay) * tail;
    }

    const buffer = Tone.ToneAudioBuffer.fromArray(samples);
    const gain = Tone.dbToGain(volume);
    return (time, velocity) => {
      const burst = new Tone.ToneBufferSource({
        url: buffer,
        onended: source => source.dispose(),
      }).connect(filter);
      burst.start(time, 0, duration, gain * velocity);
    };
  };

  const hit = new Map([
    ['kick', (time, velocity) => kick.triggerAttackRelease('C1', 0.069, time, velocity)],
    ['snare', makeNoise({
      clock: 11500, tap: 1, duration: 0.061, decay: 0.019,
      frequency: 1850, filterType: 'bandpass', volume: -8, pan: -0.07,
    })],
    ['hat', makeNoise({
      clock: 18600, tap: 6, duration: 0.026, decay: 0.007,
      frequency: 5200, filterType: 'highpass', volume: -16, pan: 0.22,
    })],
    ['crash', makeNoise({
      clock: 15000, tap: 1, duration: 0.235, decay: 0.061,
      frequency: 3100, filterType: 'highpass', volume: -13, pan: -0.25,
    })],
  ]);
  const steps = new Map();
  const stepAt = tick => {
    if (!steps.has(tick)) steps.set(tick, { boundary: false, introHits: [], mainHits: [] });
    return steps.get(tick);
  };

  const addHits = (rows, length, offset, destination) => {
    for (const [tick, instrument, velocity] of rows) {
      if (!Number.isInteger(tick) || tick < 0 || tick >= length ||
          !hit.has(instrument) || !Number.isFinite(velocity) || velocity < 0 || velocity > 1) {
        throw new Error(`Invalid drum event at tick ${tick}`);
      }
      stepAt(offset + tick)[destination].push({ instrument, velocity });
    }
  };

  addHits(events, loopTicks, 0, 'mainHits');
  if (intro) {
    if (!Number.isInteger(intro.duration) || intro.duration <= 0 || loopTicks % intro.duration !== 0) {
      throw new Error('Drum intro must divide the shared loop into equal sections');
    }
    for (let tick = 0; tick < loopTicks; tick += intro.duration) {
      stepAt(tick).boundary = true;
      addHits(intro.events, intro.duration, tick, 'introHits');
    }
  }

  let phase = 'off';
  const part = new Tone.Part((time, step) => {
    if (step.boundary && phase === 'queued') {
      phase = 'intro';
      gate.gain.setValueAtTime(1, time);
    } else if (step.boundary && phase === 'intro') {
      phase = 'main';
    }

    // One callback per tick chooses between intro and main hits, including
    // the boundary at which the two patterns exchange control.
    const hits = phase === 'intro' ? step.introHits : phase === 'main' ? step.mainHits : [];
    for (const { instrument, velocity } of hits) hit.get(instrument)(time, velocity);
  });

  for (const [tick, step] of steps) part.add(`${tick}i`, step);
  part.start(0);

  return {
    enabled: false,
    setEnabled(enabled) {
      const now = Tone.immediate();
      gate.gain.cancelAndHoldAtTime(now);
      phase = enabled ? (intro ? 'queued' : 'main') : 'off';
      gate.gain.linearRampToValueAtTime(Number(phase === 'main'), now + 0.018);
    },
  };
}

function createSyntAudio(Tone, score) {
  const { bpm, beatsPerBar, ticksPerQuarter, bars, tracks } = score;
  if (![bpm, beatsPerBar, ticksPerQuarter, bars].every(value => Number.isInteger(value) && value > 0)) {
    throw new Error('Invalid SYNT score timeline');
  }

  const loopTicks = bars * beatsPerBar * ticksPerQuarter;
  const secondsPerTick = 60 / bpm / ticksPerQuarter;
  const eventsByVoice = new Map();
  for (const { key } of syntVoices) {
    const track = tracks[key];
    if (!track?.complete || !track.events.length) continue;
    const events = track.events.map(([start, duration, pitches]) => {
      if (!Number.isInteger(start) || !Number.isInteger(duration) || start < 0 ||
          duration <= 0 || start + duration > loopTicks || !pitches.length ||
          pitches.some(pitch => !Number.isInteger(pitch) || pitch < 0 || pitch > 127)) {
        throw new Error(`Invalid note in ${key} at tick ${start}`);
      }

      return {
        time: `${start}i`,
        notes: pitches.map(pitch => 440 * 2 ** ((pitch - 69) / 12)),
        duration: duration * secondsPerTick,
      };
    });
    eventsByVoice.set(key, events);
  }

  const transport = Tone.Transport;
  transport.PPQ = ticksPerQuarter;
  transport.bpm.value = bpm;
  transport.timeSignature = beatsPerBar;
  transport.setLoopPoints(0, `${loopTicks}i`);
  transport.loop = true;

  const limiter = new Tone.Limiter(-1).toDestination();
  const master = new Tone.Gain(0.7).connect(limiter);
  const voices = new Map();
  let started = false;

  for (const config of syntVoices) {
    const events = eventsByVoice.get(config.key);
    if (!events) continue;

    const gate = new Tone.Gain(0).connect(master);
    const channel = new Tone.Channel({ volume: config.level, pan: config.pan }).connect(gate);
    const filter = new Tone.Filter(config.filter, 'lowpass').connect(channel);
    const synth = new Tone.PolySynth(Tone.Synth, {
      oscillator: config.oscillator,
      envelope: config.envelope,
    });

    if (config.drive) {
      const drive = new Tone.Distortion({ distortion: config.drive, wet: 0.32 });
      synth.chain(drive, filter);
    } else {
      synth.connect(filter);
    }

    new Tone.Part((time, event) => {
      synth.triggerAttackRelease(event.notes, event.duration, time);
    }, events).start(0);

    voices.set(config.key, { gate, enabled: false });
  }

  const drumTrack = tracks[syntDrums.key];
  if (drumTrack?.complete && drumTrack.events.length) {
    voices.set(syntDrums.key, createSyntDrums(Tone, drumTrack, master, loopTicks));
  }

  return {
    toggle(key) {
      const voice = voices.get(key);
      if (!voice) return false;

      voice.enabled = !voice.enabled;
      if (voice.setEnabled) voice.setEnabled(voice.enabled);
      else voice.gate.gain.rampTo(Number(voice.enabled), 0.018);
      if (!started) {
        transport.start('+0.04');
        started = true;
      }
      return voice.enabled;
    },
  };
}
