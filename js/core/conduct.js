// How the candidate behaves on the call, judged live like a real panel would: nonsense or joke answers, refusing a
// standard part of the interview, rudeness and abuse. Abuse is caught here in code (English and Hinglish), so the
// interviewer reacts even when the AI would have let it pass; the AI judges the subtler cases (irrelevant, evasive,
// sarcastic) and reports them in its "conduct" field. Honest "I don't know" is never misconduct.

// severe: swearing and slurs aimed at anyone; a real interviewer ends the call quickly after these
const ABUSE = [
  /\bf+u+c+k+\w*/, /\bmotherf\w*/, /\bbitch\w*/, /\bbastard\w*/, /\basshole\w*/, /\bdickhead\w*/, /\bcunt\w*/,
  /\bscrew you\b/, /\bgo to hell\b/, /\bget lost\b/,
  /\b(bsdk|bkl|mkc)\b/, /\bchutiy\w*/, /\bchutia\w*/, /\bbh?enchod\w*/, /\bbehenchod\w*/, /\bmaa?darchod\w*/,
  /\bgaa?ndu\w*/, /\bgaa?nd\b/, /\bharami\w*/, /\bkutt(a|e|i)\b/, /\bkamine?\b/, /\brandi\w*/, /\bbhosdi\w*/, /\blund\b/, /\blavde\w*/, /\blaude\b/,
];
// rude: swearing that isn't aimed at a person, insults to the question or the interviewer, telling them to stop
const RUDE = [
  /\bbull\s*shit\w*/, /\bshit\w*/, /\bwtf\b/, /\bshut up\b/, /\bshut your\b/,
  /\b(stupid|dumb|idiotic|useless|rubbish|pathetic|nonsense|lame|boring|silly) (question|interview|interviewer|company)\b/,
  /\b(question|interview|this) is (so )?(stupid|dumb|idiotic|useless|rubbish|pathetic|nonsense|lame|boring|silly|waste)\b/,
  /\byou('re| are) (an? )?(idiot|stupid|dumb|useless|fool|moron|clown|joke)\b/, /\bidiot\b/, /\bmoron\b/,
  /\bbakwa+s\b/, /\bpagal\b/, /\bsaa?la\b/, /\bbewakoof\b/, /\bchup\b/, /\bfaltu\b/,
  /\bwho cares\b/, /\bwaste of (my )?time\b/, /\bnone of your business\b/,
];

/** Code-level check of one reply: "abusive", "rude" or null, with the words that triggered it. */
export function screen(text) {
  const t = ` ${String(text || "").toLowerCase().replace(/[^a-z0-9'\s]/g, " ").replace(/\s+/g, " ")} `;
  for (const re of ABUSE) { const m = t.match(re); if (m) return { level: "abusive", word: m[0].trim() }; }
  for (const re of RUDE) { const m = t.match(re); if (m) return { level: "rude", word: m[0].trim() }; }
  return null;
}

const RANK = { ok: 0, irrelevant: 1, evasive: 1, rude: 2, abusive: 3 };
export const CONDUCT_LEVELS = Object.keys(RANK);

export function worse(a, b) { return (RANK[b] || 0) > (RANK[a] || 0) ? b : a; }

/** Running record on the session. */
export function ledger(s) {
  return (s.conduct ||= { warnings: 0, offtrack: 0, incidents: [], terminated: null });
}

/** What the interviewer should know before replying to this turn. */
export function conductGuidance(s, flag) {
  const c = ledger(s);
  const g = [];
  if (flag?.level === "abusive")
    g.push(`CONDUCT ALERT: the candidate just used abusive language ("${flag.word}"). Warnings already given: ${c.warnings}. ` +
      (c.warnings >= 1 ? "That is enough: end the interview now, calmly and firmly (decision 'terminate')." : "Give ONE calm, firm warning in your own words (conduct 'abusive') and then continue with the current question; say that if it happens again you will have to end the interview."));
  else if (flag?.level === "rude")
    g.push(`CONDUCT ALERT: the reply contains rude or unprofessional language ("${flag.word}"). Warnings already given: ${c.warnings}. ` +
      (c.warnings >= 2 ? "You have already warned them twice: end the interview now (decision 'terminate')." : "Don't let it pass and don't change the question because they disliked it: react like a real senior person (calm, firm, a little cold) and set conduct 'rude'."));
  else if (c.warnings)
    g.push(`Earlier in this call you warned the candidate about their conduct ${c.warnings} time(s). If they behave unprofessionally again, ${c.warnings >= 2 ? "end the interview (decision 'terminate')" : "give a final warning"}.`);
  if (c.offtrack >= 2) g.push(`The candidate has given ${c.offtrack} irrelevant or evasive replies so far. If this one is another, say plainly that the interview isn't going anywhere like this and ask whether they want to continue; after one more, you may end it (decision 'terminate').`);
  return g;
}

export const CONDUCT_RULES = `

HOW YOU HANDLE REPLIES THAT AREN'T REAL ANSWERS (react as a person would, in the moment; never pretend a non-answer was an answer):
- Nonsense, a joke, random words, or something unrelated to what you asked: be puzzled, not polite-robotic. "Sorry? I didn't follow that." "What do you mean?" "That's not really what I asked." Then restate the question in simple words (decision "clarify"), score 0, conduct "irrelevant". If it keeps happening, ask directly: "Is everything okay? Are you serious about this interview?"
- Refusing or dodging a standard part of the process (the self-introduction, their projects, CTC, notice period): don't accept it and don't skip it. Say briefly that it is a standard part of every interview and ask once more, more simply ("Just thirty seconds, your background and one project."). If they refuse again, say "Okay, noted." in a cooler tone and move on; conduct "evasive". Never say "since you prefer to skip...".
- Rude, sarcastic or dismissive ("this question is stupid", "ask something better", swearing in general): stay calm and firm, a little cold. "Let's keep this professional, please." "This is a standard question, and I'd like an answer." Then carry on with the SAME question; do not reward rudeness by changing it. conduct "rude", mood "concerned".
- Abuse or insults aimed at you or anyone: a clear warning ("I'm going to stop you there. That kind of language isn't acceptable in an interview. If it happens again, I'll have to end this."), conduct "abusive". After a warning has already been given, end the interview politely and firmly: "I don't think we can continue this interview. We'll stop here. Thank you for your time." (decision "terminate").
- Personal or off-topic questions to you ("what's your salary?", "are you single?"), or chit-chat in the middle: a short, light deflection ("That's not something I'll get into, Ananya. Let's focus on you.") and back to the question; conduct "irrelevant".
- Honest "I don't know" or "I'm not sure" is NOT misconduct. Respect it ("No problem."), maybe try one simpler related question or move on; conduct "ok".
- Casual Hinglish, nervousness, a long pause, a wrong answer or a weak answer are normal and are NOT misconduct: conduct "ok".
- Your tone carries the live feedback, like a real panel: after a strong answer you warm up slightly; after a bluff or a vague answer you become sharper ("Are you sure?"); after rudeness you become formal and cold. Keep mood in line with it.`;

const PERSONAL = /\b(are|r) (you|u) (from|married|single|a (doctor|phd)|free|on (insta|instagram|linkedin))\b|\bwhere (are|r) (you|u) from\b|\bhow old are (you|u)\b|\byour (salary|age|native|hometown|number|husband|wife|boyfriend|girlfriend|package|ctc)\b|\bwhat do (you|u) earn\b|\bhow much do (you|u) (earn|make|get)\b/;

/** The candidate turned a question on the interviewer: personal ("are you from Bangalore?") or any other. */
export function askedInterviewer(text) {
  const t = String(text || "").toLowerCase();
  if (PERSONAL.test(t)) return "personal";
  if (/\?\s*$/.test(t.trim()) && /\b(you|your|u)\b/.test(t) && !/\b(repeat|again|mean|clarify|assume|should i|can i|could i|may i|is it|do you want|are you asking|input|constraint)\b/.test(t)) return "question";
  return null;
}

/** Record what happened on this turn; returns a note for the candidate's screen, or null. */
export function record(s, item, text, flag, aiLevel) {
  const c = ledger(s);
  const level = worse(flag?.level || "ok", CONDUCT_LEVELS.includes(aiLevel) ? aiLevel : "ok");
  if (level === "ok") { c.ai_flags = 0; return null; }
  // The AI sometimes calls a merely off-topic reply "rude". Words we can actually see always count; an AI-only
  // judgement costs nothing the first time (it may just be a bad answer) and counts from the second one on.
  const seen = flag?.level || "ok";
  const aiOnly = (level === "rude" || level === "abusive") && seen === "ok";
  c.ai_flags = aiOnly ? (c.ai_flags || 0) + 1 : 0; // consecutive AI-only calls, so one stray label costs nothing
  const graded = aiOnly && c.ai_flags < 2 ? "irrelevant" : level;
  c.incidents.push({ ts: Date.now() / 1000, item: item.id, topic: item.topic || item.kind, level: graded, ai_said: graded === level ? undefined : level, quote: String(text || "").slice(0, 160) });
  if (graded === "rude" || graded === "abusive") {
    c.warnings += 1;
    return { level: "warning", text: graded === "abusive" ? `Abusive language: warning ${c.warnings}. In a real interview this ends the call.` : `Unprofessional reply: warning ${c.warnings} of 2. The panel notes this.` };
  }
  c.offtrack += 1;
  return { level: "note", text: level === "evasive" ? "You dodged a standard question. The panel notes it." : "That reply didn't answer the question. The panel notes it." };
}

/** The interviewer's own words when the code has to end the call. */
export function terminationLine(name) {
  return `${name ? name + ", " : ""}I don't think we can continue this interview. We'll stop here. Thank you for your time.`;
}

/** A warning in case the AI let abuse pass without saying anything about it. */
export function fallbackWarning(level) {
  return level === "abusive"
    ? "I'm going to stop you there. That kind of language isn't acceptable in an interview. If it happens again, I'll have to end this."
    : "Let's keep this professional, please.";
}

/** Does the interviewer's line already address the conduct? */
export function addressesConduct(say) {
  return /professional|language|acceptable|respect|appropriate|tone|serious|not okay|isn't okay|end this|stop here|keep it civil/i.test(say || "");
}

/** Summary for the feedback report. */
export function conductSummary(s) {
  const c = s.conduct;
  if (!c || !c.incidents.length) return { clean: true, warnings: 0, incidents: [], terminated: null };
  return { clean: false, warnings: c.warnings, offtrack: c.offtrack, terminated: c.terminated, incidents: c.incidents.slice(0, 12) };
}
