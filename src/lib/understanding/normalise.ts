import { DEVANAGARI } from './vocabulary.ts';

// ---------- Devanagari -> Roman ----------

// Nukta and chandrabindu are written inconsistently, so both are folded away
const foldHindi = (s: string) =>
  s.normalize('NFD').replace(/़/g, '').replace(/ँ/g, 'ं').normalize('NFC');

const HINDI = new Map(Object.entries(DEVANAGARI).map(([k, v]) => [foldHindi(k), v]));
const HINDI_WORDS = new RegExp(
  `(?<![\\u0900-\\u0963])(?:${[...HINDI.keys()].sort((a, b) => b.length - a.length).join('|')})(?![\\u0900-\\u0963])`,
  'g'
);

function romaniseHindi(text: string) {
  if (!/[ऀ-ॿ]/.test(text)) return text;
  return foldHindi(text)
    .replace(/[।॥]/g, '. ')
    .replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x0966))
    .replace(HINDI_WORDS, (w) => HINDI.get(w) ?? w);
}

// ---------- English number words ----------

const ONES: Record<string, number> = {
  zero: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8,
  nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15,
  sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19
};
const TENS: Record<string, number> = {
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90
};
const SCALE: Record<string, number> = { thousand: 1000, lakh: 100000, lac: 100000, lakhs: 100000 };

const START = [...Object.keys(ONES).filter((w) => w !== 'oh'), ...Object.keys(TENS), 'hundred'].join('|');
const NEXT = [...Object.keys(ONES), ...Object.keys(TENS), 'hundred', ...Object.keys(SCALE)].join('|');
const NUMBER_RUN = new RegExp(
  String.raw`\b(?:a\s+(?=hundred\b))?(?:${START})(?:(?<=hundred|thousand)\s+and(?=\s+(?:${START})\b)|\s+point(?=\s+(?:${NEXT})\b)|[\s-]+(?:${NEXT}))*\b`,
  'gi'
);

/**
 * Reads numbers the way people say them:
 *   "one hundred and forty" -> 140, "one forty" -> 140, "one oh five" -> 105,
 *   "one two zero" -> 120, "ninety eight point six" -> 98.6
 */
function readNumberWords(phrase: string) {
  const words = phrase.toLowerCase().split(/[\s-]+/).filter((w) => w !== 'and' && w !== 'a');
  const result: string[] = [];
  let i = 0;

  const belowHundred = (): number | null => {
    const w = words[i];
    if (w in TENS) {
      i++;
      const unit = ONES[words[i]];
      if (unit >= 1 && unit <= 9 && words[i] !== 'oh') {
        i++;
        return TENS[w] + unit;
      }
      return TENS[w];
    }
    if (w in ONES) {
      i++;
      return ONES[w];
    }
    return null;
  };
  const single = (at: number) => words[at] in ONES && ONES[words[at]] < 10;

  while (i < words.length) {
    const start = i;
    let value: number | null;

    const threeDigits =
      single(i) && single(i + 1) && single(i + 2) &&
      !(words[i + 3] in ONES) && words[i + 3] !== 'hundred';
    if (threeDigits) {
      value = Number(`${ONES[words[i]]}${ONES[words[i + 1]]}${ONES[words[i + 2]]}`);
      i += 3;
    } else {
      value = words[i] === 'hundred' ? 1 : belowHundred();
      if (value !== null && words[i] === 'hundred') {
        i++;
        value *= 100;
        if (i < words.length && (words[i] in ONES || words[i] in TENS)) value += belowHundred() ?? 0;
      } else if (value !== null && value >= 1 && value <= 9 && i < words.length) {
        // Colloquial hundreds: "one forty", "one ten", "one oh five"
        if ((words[i] === 'oh' || words[i] === 'zero') && single(i + 1)) {
          value = value * 100 + ONES[words[i + 1]];
          i += 2;
        } else if (words[i] in TENS || ONES[words[i]] >= 10) {
          value = value * 100 + (belowHundred() ?? 0);
        }
      }
      if (value !== null && words[i] in SCALE) {
        value *= SCALE[words[i]];
        i++;
        if (words[i] in ONES || words[i] in TENS) {
          let rest = belowHundred() ?? 0;
          if (words[i] === 'hundred') {
            i++;
            rest *= 100;
            if (words[i] in ONES || words[i] in TENS) rest += belowHundred() ?? 0;
          }
          value += rest;
        }
      }
    }

    if (value === null) {
      result.push(words[start]);
      i = start + 1;
      continue;
    }

    let decimals = '';
    if (words[i] === 'point') {
      i++;
      while (i < words.length && single(i)) decimals += ONES[words[i++]];
    }
    result.push(decimals ? `${value}.${decimals}` : String(value));
  }
  return result.join(' ');
}

// ---------- Hindi / Hinglish number words ----------

const HINDI_NUMBERS: Record<string, number> = {
  chaar: 4, paanch: 5, panch: 5, chhe: 6, chhah: 6, gyarah: 11, gyaarah: 11, barah: 12, baarah: 12,
  terah: 13, chaudah: 14, pandrah: 15, solah: 16, satrah: 17, atharah: 18, unnis: 19, bees: 20,
  ikkis: 21, bais: 22, baais: 22, chaubis: 24, pachees: 25, pachis: 25, tees: 30, paintis: 35,
  chalis: 40, chaalis: 40, chalees: 40, paintalis: 45, pachas: 50, pachaas: 50, pachpan: 55,
  sattar: 70, pachhattar: 75, pachattar: 75, assi: 80, pachasi: 85, nabbe: 90, nabbey: 90,
  pachanve: 95, chhiyanve: 96, sattanve: 97, atthanve: 98, ninyanve: 99
};
// These are also English or everyday words ("do", "teen", "saath"), so they only count before a unit
const AMBIGUOUS: Record<string, number> = {
  ek: 1, do: 2, teen: 3, tin: 3, char: 4, saat: 7, sat: 7, aath: 8, nau: 9, das: 10, saath: 60
};
const HINDI_WORD = new RegExp(String.raw`\b(?:${Object.keys(HINDI_NUMBERS).join('|')})\b`, 'gi');
const AMBIGUOUS_BEFORE_UNIT = new RegExp(
  String.raw`\b(${Object.keys(AMBIGUOUS).join('|')})\b(?=\s+(?:din|dino|hafte|hafta|haftey|mahine|mahina|saal|ghante|ghanta|baar|sau|days?|weeks?|months?|times|degrees?)\b)`,
  'gi'
);
const AMBIGUOUS_AFTER_HUNDRED = new RegExp(
  String.raw`(\bsau\s+(?:aur\s+)?)(${Object.keys(AMBIGUOUS).join('|')})\b(?!\s+(?:din|hafte|mahine|baar)\b)`,
  'gi'
);

function readHindiNumbers(text: string) {
  return text
    .replace(/\bdedh sau\b/gi, '150')
    .replace(/\b(?:dhai|dhaai) sau\b/gi, '250')
    .replace(HINDI_WORD, (w) => String(HINDI_NUMBERS[w.toLowerCase()]))
    .replace(AMBIGUOUS_BEFORE_UNIT, (w) => String(AMBIGUOUS[w.toLowerCase()]))
    .replace(AMBIGUOUS_AFTER_HUNDRED, (_, head: string, w: string) => head + AMBIGUOUS[w.toLowerCase()])
    .replace(/\b(\d)\s+sau(?:\s+(?:aur\s+)?(\d{1,2})\b)?/gi, (_, h: string, rest?: string) =>
      String(Number(h) * 100 + Number(rest ?? 0))
    );
}

// ---------- public ----------

const VITAL_WORD = String.raw`blood pressure|b\.?p|pulse(?: rate)?|heart rate|temperature|temp|saturation|spo2|respiratory rate|weight|height|(?:blood )?sugar|glucose|ha?emoglobin`;
const CORRECTION = String.raw`no,? sorry|sorry|correction|i mean|make that|nahi,? sorry|nahi nahi|maaf kijiye`;

/** Turns raw speech-to-text into text the extraction rules can read. */
export function normalise(raw: string): string {
  let t = romaniseHindi(raw)
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[^\S\n]+/g, ' ');

  t = t.replace(NUMBER_RUN, readNumberWords);
  t = readHindiNumbers(t);

  return t
    .replace(/(\d),(?=\d{3}\b|\d{2},\d{3}\b)/g, '$1') // 1,50,000
    .replace(/(\d) point (\d)/gi, '$1.$2')
    .replace(/(\d+(?:\.\d+)?) (?:lakhs?|lac)\b/gi, (_, d: string) => String(Math.round(Number(d) * 100000)))
    .replace(/\bper ?cent\b/gi, '%')
    .replace(/\bB\.P\.?(?=\s)/gi, 'BP')
    // A pause mid-phrase makes the recogniser add a full stop: "BP 140. over 90"
    .replace(/(\d)[ .,]*(?:\bover\b|\bby\b|\bupon\b|\bslash\b|\bbata\b|\/)[ .,]*(\d)/gi, '$1/$2')
    .replace(new RegExp(String.raw`\b((?:${VITAL_WORD})(?: (?:is|was|of|hai))?) ?[.,] ?(?=\d)`, 'gi'), '$1 ')
    // A pause straight after a lead-in: "complains of. fever", "denies. chest pain"
    .replace(/\b(complains? of|complaining of|presents with|allergic to|diagnosis is|prescribe|currently taking|denies|don't have|doesn't have|do not have|does not have) ?\. (?=\S)/gi, '$1 ')
    // "pulse 120, sorry, 102" keeps only the corrected value
    .replace(
      new RegExp(
        String.raw`\d+(?:[./]\d+)?(?: ?(?:bpm|%|kg|mmhg))?[ ,.]*(?:${CORRECTION})[ ,.]*(?:it's |it is )?(?=\d)`,
        'gi'
      ),
      ''
    )
    .replace(/[^\S\n]+/g, ' ')
    .trim();
}
