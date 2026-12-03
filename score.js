// One shared timeline. Tick 0 is the start of bar 1.
// Each event is [startTick, durationTicks, soundingMidiPitches].
// For chords with different note lengths, use separate events at the same tick.
// Gaps between events are rests. Only mark a part complete after verifying all bars.
const syntScore = {
  bpm: 180,
  beatsPerBar: 4,
  ticksPerQuarter: 960,
  bars: 154,
  tracks: {
    rhythmGuitar: { complete: false, events: [] },
    leadGuitar: { complete: false, events: [] },
    bassGuitar: {
      complete: false,
      // Verified Songsterr excerpt, bars 9–13. Open low C is sounding MIDI 24.
      events: [
        [24, 24, 24, 24, 24, 24, 24, 24],
        [32, 32, 32, 32, 32, 32, 32, 32],
        [27, 27, 27, 27, 27, 27, 27, 27],
        [29, 29, 31, 31, 29, 29, 27, 27],
        [24, 24, 24, 24, 24, 24, 24, 24],
      ].flatMap((bar, index) =>
        bar.map((pitch, eighth) => [(8 + index) * 3840 + eighth * 480, 480, [pitch]])
      ),
    },
    lead1: { complete: false, events: [] },
    lead2: { complete: false, events: [] },
  },
};
