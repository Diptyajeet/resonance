/** At 44.1 kHz in mono, five minutes is 26 MB, well under the limit for one file. */
export const MOST_RECORD_SECONDS = 300;

/**
 * Turns a browser's recording into a WAV file. Recordings carry no length and often cannot be
 * moved through, which a sculpture needs.
 */
export async function toWav(recording: Blob): Promise<File> {
  const context = new OfflineAudioContext(1, 1, 44_100);
  const sound = await context.decodeAudioData(await recording.arrayBuffer());
  const channels = Array.from({ length: sound.numberOfChannels }, (_, i) =>
    sound.getChannelData(i),
  );
  const samples = Math.min(sound.length, MOST_RECORD_SECONDS * sound.sampleRate);
  const view = new DataView(new ArrayBuffer(44 + samples * 2));
  const word = (at: number, text: string) =>
    [...text].forEach((letter, i) => view.setUint8(at + i, letter.charCodeAt(0)));
  word(0, 'RIFF');
  view.setUint32(4, 36 + samples * 2, true);
  word(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sound.sampleRate, true);
  view.setUint32(28, sound.sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  word(36, 'data');
  view.setUint32(40, samples * 2, true);
  for (let i = 0; i < samples; i++) {
    let sum = 0;
    for (const channel of channels) sum += channel[i]!;
    const level = Math.max(-1, Math.min(1, sum / channels.length));
    view.setInt16(44 + i * 2, level * 32767, true);
  }
  return new File([view.buffer], 'Recording.wav', { type: 'audio/wav' });
}
