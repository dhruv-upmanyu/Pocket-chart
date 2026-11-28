import { SYMPTOMS } from './vocabulary.ts';

/** One statement the engine can trust as an assertion (questions are resolved or dropped). */
export interface Statement {
  text: string; // normalised text
  speaker: Speaker;
  evidence: string; // what was actually said, shown to the doctor
}

type Speaker = 'doctor' | 'patient' | null;
interface Sentence {
  text: string;
  speaker: Speaker;
}

const SPEAKER = /^\s*(doctor|dr|patient|pt)\s*:\s*/i;

function sentencesOf(text: string): Sentence[] {
  return text.split('\n').flatMap((line) => {
    const m = line.match(SPEAKER);
    const speaker: Speaker = !m ? null : /^(?:doctor|dr)$/i.test(m[1]) ? 'doctor' : 'patient';
    return (m ? line.slice(m[0].length) : line)
      .split(/(?<=[.!?])(?!\d)(?<!\b(?:dr|mr|mrs|ms|tab)\.)/i)
      .map((s) => s.trim())
      .filter((s) => /[^\s.,!?]/.test(s))
      .map((s) => ({ text: s, speaker }));
  });
}

// ---------- questions and answers ----------

const DOCTOR_QUESTION =
  /^(?:(?:so|and|ok|okay|achha|accha|alright)[, ]+)*(?:(?:do|does|did|have|has|had|are|were|is|was|can|could) (?:you|he|she|they|there|the patient|it)\b|any\b|how (?:long|many|much|is|are|often|high)\b|what\b|since when\b|when did\b|kya\b|kab se\b|kitn[aei]\b|aap\w* (?:kya|kab|kitn\w)|koi\b(?!.*\bnahi\b))/i;
const OBVIOUS_QUESTION = /^(?:(?:do|did|are|have) you\b|kya aap)/i;
const YES = /^(?:yes|yeah|yep|yup|haan|han|ha|ji haan|haan ji|ji|right|correct)\b/i;
const NO = /^(?:no|nope|nah|nahi|nahin|ji nahi|nahi ji|not really|never|none|bilkul nahi)\b/i;
const POLITE = /^[\s,.!-]*(?:(?:ji|doctor|doc|sir|madam|ma'am|sahab|saab)\b[\s,.!-]*)*/i;
// After "No", a new thought ("No, but I have a cough", "No, I have a headache") stands on its own
const NEW_THOUGHT =
  /^(?:i|i'm|im|i've|ive|my|me|we|he|she|they|it|there|this|that|but|though|however|only|just|except|also|mujhe|mujhko|mera|meri|lekin|magar|par|bas|sirf)\b/i;

/** What follows "No": words that only repeat the topic ("No fever", "No chest pain") are still denied. */
const afterNo = (rest: string) => (!rest ? [] : NEW_THOUGHT.test(rest) ? [rest] : [`no ${rest}`]);

// Where a question starts after a comma: "I have a mild fever, so what can I do?"
const QUESTION_START =
  /^(?:(?:so|and|but|then|toh|to)\s+)?(?:what|how|why|when|where|which|who|can|could|should|shall|will|would|is|are|am|do|does|did|kya|kaise|kab|kyun|kitn\w*)\b/i;

/** The complaint a patient states before asking ("I have chest pain, is it serious?"), or ''. */
function complaintBeforeQuestion(text: string): string {
  const parts = text.split(/,\s*/);
  const start = parts.findIndex((part) => QUESTION_START.test(part));
  return start > 0 ? parts.slice(0, start).join(', ') : '';
}

const isQuestion = ({ text, speaker }: Sentence) =>
  /\?$/.test(text) ||
  (speaker === 'doctor' && DOCTOR_QUESTION.test(text)) ||
  (speaker === null && OBVIOUS_QUESTION.test(text));

function questionTopic(question: string) {
  return question
    .replace(/\?+$/, '')
    .replace(/^(?:(?:so|and|ok|okay|achha|accha|alright)[, ]+)+/i, '')
    .replace(/^(?:do|does|did|have|has|had|are|were|is|was|can|could) (?:you|he|she|they|there|the patient)\b/i, '')
    .replace(/\b(?:kya|aapko|aap|koi|any|also|been|got|getting|have|having|had|feel|feeling|suffering from|experiencing|experience|bhi|hai|hain|hua|hui|rahi|raha)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Rewrites a question and its answer as plain statements, or [] if it was not an answer. */
function resolveAnswer(question: string, answer: string): string[] {
  const yes = answer.match(YES);
  const no = yes ? null : answer.match(NO);
  const lead = (yes ?? no)?.[0] ?? '';
  const rest = answer.slice(lead.length).replace(POLITE, '').replace(/^[.,!\s]+|[.!\s]+$/g, '').trim();
  const short = rest.split(/\s+/).length <= 5;
  const extra = no ? afterNo(rest) : rest ? [rest] : [];

  if (/allerg/i.test(question)) {
    if (no) {
      const named = question.match(/allerg\w* (?:to|from) (?!any\b|anything\b|some)([\w -]+?)[?.]?$/i);
      return [named ? `no allergy to ${named[1]}` : 'no allergies', ...extra];
    }
    if (/allerg/i.test(rest)) return [rest];
    if (rest && short) return [`allergic to ${rest.replace(/\s+se$/i, '')}`];
    const named = question.match(/allerg\w* (?:to|from) (?!any\b|anything\b|some)([\w -]+?)[?.]?$/i);
    if (yes && named) return [`allergic to ${named[1]}`, ...extra];
    return extra;
  }
  if (/medicin|medication|tablet|dawai|taking any/i.test(question)) {
    if (no) return ['not taking any medications', ...extra];
    if (/\b(?:taking|le rah\w|leta|leti)\b/i.test(rest)) return [rest];
    if (rest && short) return [`currently taking ${rest}`];
    return extra;
  }
  if (/how long|since when|when did|kab se|kitne din/i.test(question)) {
    const span = answer.match(/(\d+|a|an) (?:hours?|days?|weeks?|months?|years?|din|hafte|mahine|saal|ghante)\b/i);
    return span ? [`symptoms for ${span[0]}. ${answer}`] : [answer];
  }
  if (/surger|operation/i.test(question)) {
    if (no) return ['no previous surgeries', ...extra];
    if (rest) return [`underwent ${rest}`];
  }
  if (/^\W*\d/.test(answer)) {
    const vital = question.match(
      /blood pressure|\bbp\b|pulse|heart rate|temperature|\btemp\b|sugar|glucose|weight|height|saturation|spo2/i
    );
    if (vital) return [`${vital[0]} ${answer}`];
  }
  if (yes || no) {
    const topic = questionTopic(question);
    if (!topic) return extra;
    return [`${yes ? 'has' : 'no'} ${topic}`, ...extra];
  }
  if (/what brings|what's the problem|what is the (?:problem|issue)|what happened|kya (?:takleef|problem|dikkat|hua)|kaise aaye/i.test(question)) {
    return [`complains of ${answer.replace(/^(?:i have|i've got|i am having|mujhe)\s+/i, '')}`];
  }
  return [answer];
}

export function toStatements(normalised: string): Statement[] {
  const out: Statement[] = [];
  let question: Sentence | null = null;
  for (const sentence of sentencesOf(normalised)) {
    if (isQuestion(sentence)) {
      if (sentence.speaker === 'patient') {
        const complaint = complaintBeforeQuestion(sentence.text);
        if (complaint) out.push({ text: complaint, evidence: sentence.text, speaker: sentence.speaker });
      }
      question = sentence;
      continue;
    }
    const answers =
      question &&
      (sentence.speaker === 'patient' ||
        (sentence.speaker === null && (YES.test(sentence.text) || NO.test(sentence.text))));
    if (answers && question) {
      const evidence = `${question.text} → ${sentence.text}`;
      resolveAnswer(question.text, sentence.text).forEach((text) => out.push({ text, evidence, speaker: sentence.speaker }));
    } else {
      out.push({ text: sentence.text, evidence: sentence.text, speaker: sentence.speaker });
    }
    question = null;
  }
  return out;
}

/** Splits where the meaning can flip: "no fever but has a cough". */
export function clausesOf(text: string): string[] {
  return text
    .split(
      /;|\b(?:but|however|although|whereas|except|lekin|magar|parantu)\b|,\s*(?=(?:has|have|he|she|patient|reports|complains)\b)|\band\s+(?=(?:is allergic|has|have|reports|complains|now|currently|is taking|takes|he|she|i am|i have)\b)/i
    )
    .map((c) => c.trim())
    .filter(Boolean);
}

// ---------- negation ----------

const NEGATOR =
  /\b(?:no longer (?:has|have|having)|(?:does not|doesn't|do not|don't|did not|didn't) (?:have|complain of|report)|not (?:associated with|complaining of|presenting with)|negative for|free of|absence of|no history of|no(?! doubt)|not(?! only)|denies|deny|denying|denied|without|never|neither|nor|hasn't|haven't|isn't|wasn't|won't|aren't|unlikely|rule out|ruled out|bina|na)\b/gi;
const POSITIVE_AGAIN =
  /\b(?:has|reports|complains|presents|with|developed|experiencing|only|just|hai|hain|hua|hui)\b/i;

const TERMS = SYMPTOMS.map(([, pattern]) => pattern).join('|');
const ONLY_A_LIST = new RegExp(
  String.raw`\b(?:${TERMS}|and|or|any|aur|ya|nor|also|of|the|a|history)\b|[\s,]`,
  'gi'
);
const NEGATED_AFTER = new RegExp(
  String.raw`^(?:[\s,]|(?:${TERMS}|and|or|aur|ya|ki|ka|ke|se|koi|bhi|problem|dikkat|takleef|wagera|is|are|was|has been|have been|now|ab|abhi)\b)*` +
    String.raw`(?:nahi(?!\s+(?:ja|ruk|theek|thik|kam|utar))|nahin|absent|ruled out|negative|resolved|denied|gone|none|nil|unlikely|not present|theek ho gay\w|thik ho gay\w|no(?=[.!]?$))\b`,
  'i'
);

/** Is the phrase at [index, index + length) inside `clause` being denied? */
export function isNegated(clause: string, index: number, length: number): boolean {
  const last = [...clause.slice(0, index).matchAll(NEGATOR)].pop();
  if (last) {
    const between = clause.slice((last.index ?? 0) + last[0].length, index);
    if (!POSITIVE_AGAIN.test(between)) {
      // A comma ends the denial unless it is a list: "denies fever, cough or chills"
      if (!between.includes(',') || !between.replace(ONLY_A_LIST, '')) return true;
    }
  }
  // Bounded, because captions come from the other side of the call
  return NEGATED_AFTER.test(clause.slice(index + length, index + length + 160));
}
