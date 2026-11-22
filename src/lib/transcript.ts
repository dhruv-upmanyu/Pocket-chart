export type Speaker = 'Doctor' | 'Patient';

/** Adds one speaker's line to a conversation transcript. */
export function appendLine(transcript: string, speaker: Speaker, text: string) {
  // Collapsing line breaks stops spoken or received text from posing as another speaker
  const line = text.replace(/\s+/g, ' ').trim();
  if (!line) return transcript;
  const punctuated = /[.!?।]$/.test(line) ? line : `${line}.`;
  return `${transcript}${transcript && !transcript.endsWith('\n') ? '\n' : ''}${speaker}: ${punctuated}\n`;
}
