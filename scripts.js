(() => {
  // Switch back to syntScore when the original score is ready.
  const activeScore = syntDemoScore;
  let audio;
  for (const voice of [...syntVoices, syntDrums]) {
    const button = document.getElementById(voice.button);
    if (!button) continue;
    const track = activeScore.tracks[voice.key];
    button.setAttribute('aria-label', voice.name);
    button.setAttribute('aria-pressed', 'false');

    if (!track?.complete || !track.events.length) {
      button.setAttribute('aria-disabled', 'true');
      continue;
    }

    button.addEventListener('click', async () => {
      try {
        await Tone.start();
        audio ??= createSyntAudio(Tone, activeScore);
        button.setAttribute('aria-pressed', String(audio.toggle(voice.key)));
      } catch (error) {
        console.error('SYNT audio could not start', error);
      }
    });
  }
})();
