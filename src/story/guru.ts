import type { Script } from '../npc/talk';

/**
 * PLACEHOLDER WORDS. The story is Vinayak's to write: everything here only teaches the controls and shows what the
 * window can do. Change any `say` freely; src/npc/talk.ts explains {buttons}, *red words*, openings and answers.
 */
export const GURU: Script = {
  name: 'The Sword Guru',
  role: 'placeholder name',
  openings: [
    { part: 'first', once: true },
    { part: 'taught', once: true, when: (f) => f.heard('did:sword') },
    { part: 'died', when: (f) => f.deaths > 0 },
    { part: 'hurt', when: (f) => f.health < 0.35 },
    { part: 'won', when: (f) => f.wins > 0 },
    { part: 'again' },
  ],
  parts: {
    first: {
      lines: [
        { say: 'Aah! Who, what, where… oh. A student.', mood: 'shocked' },
        { say: 'I was not sleeping. I was *studying the inside of my eyelids.*', mood: 'smug' },
        { say: 'Well? Ask. I charge by the question, and my first price is silence.', mood: 'calm' },
      ],
      to: 'menu',
    },
    again: { lines: [{ say: 'You again. My nap was just reaching the good part.', mood: 'calm' }], to: 'menu' },
    died: { lines: [{ say: 'They told me you died! I wept. I also ate your lunch.', mood: 'crying' }, { say: 'So. What went wrong?', mood: 'calm' }], to: 'menu' },
    hurt: { lines: [{ say: 'You are leaking. Drink from your flask, {heal} , or go and sit by the fire.', mood: 'shocked' }], to: 'menu' },
    won: { lines: [{ say: 'I saw that fight! With one eye. The other was resting.', mood: 'laughing' }], to: 'menu' },
    menu: {
      lines: [{ say: 'What do you want to learn? With your *hands,* not your ears.', mood: 'calm' }],
      ask: [
        { text: 'Teach me the sword', to: 'sword' },
        { text: 'Teach me spells', to: 'chakra' },
        { text: 'Spar with me', to: 'spar' },
        { text: 'Nothing. Sleep well.', to: 'bye' },
      ],
    },
    // the words of the lessons themselves are in lessons.ts
    sword: {
      lines: [{ say: 'The sword! I was once the best in seven villages. Two of them had people in them.', mood: 'smug' }],
      ask: [
        { text: 'From the beginning', then: (w) => w.startLesson('sword') },
        { text: 'Only the deflect', then: (w) => w.startLesson('deflect') },
        { text: 'Only the finish', then: (w) => w.startLesson('finish') },
        { text: 'Splitting a shield', then: (w) => w.startLesson('thrust') },
        { text: 'Something else', to: 'menu' },
      ],
    },
    // what he says when he is spoken to in the middle of a lesson
    stop: {
      lines: [{ say: 'Tired? Already? I am tired, and I am sitting.', mood: 'sleepy' }],
      ask: [
        { text: 'Go on with it' },
        { text: 'Show me again', then: (w) => w.lesson?.reopen() },
        { text: 'Skip this part', then: (w) => w.lesson?.skip() },
        { text: 'Enough for today', then: (w) => w.lesson?.leave() },
      ],
    },
    taught: { lines: [{ say: 'My student still limps when he sees you. I am proud. Of you, not of him.', mood: 'laughing' }], to: 'menu' },
    chakra: {
      lines: [
        { say: 'Chakra is breath with ambition. Land blows and deflects, and it fills.', mood: 'calm' },
        { say: 'Your four spells are on {magic} . Change them in the book, {book} .', mood: 'calm' },
        { say: 'Stand still while your hands make the sign. *Get hit, and you were only waving.*', mood: 'laughing' },
      ],
      ask: [
        { text: 'Let me try', then: (w) => w.startLesson('spell') },
        { text: 'Something else', to: 'menu' },
      ],
    },
    spar: {
      lines: [
        { say: 'Me? Fight? With this knee? This back? This… *lunch?*', mood: 'crying' },
        { say: 'I will send a friend to the training ground, *past the gate.* He is young. He enjoys pain.', mood: 'smug' },
      ],
      ask: [
        { text: 'Send him', then: (w) => w.spawnFoe('padati') },
        { text: 'On second thought…', to: 'menu' },
      ],
    },
    bye: { lines: [{ say: 'Finally, a wise student.', mood: 'sleepy' }] },
  },
};
