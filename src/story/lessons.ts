import type { Course, Step } from '../lesson/lesson';

/**
 * PLACEHOLDER WORDS, like guru.ts: the guru's remarks (`done`, `end`) are Vinayak's to write. The rest is instruction
 * and should stay short and plain: `card` is read with the game standing still, `task` and `on` in the middle of a
 * fight, where nobody reads more than three or four words. {parry} becomes the button, *this* is red.
 */
const cut: Step = {
  id: 'cut', partner: 'student', count: 'hit', need: 3,
  card: { title: 'Cut', how: 'Tap {attack}, and again, and again', why: 'Three cuts make one combination. The *third* is the heaviest.', keys: ['attack'] },
  task: 'Cut him with {attack}',
  done: { say: 'Three cuts, one breath. I felt that from here.', mood: 'smug' },
};
const guard: Step = {
  id: 'guard', partner: 'student', count: 'block', need: 2, strikes: true,
  card: { title: 'Guard', how: 'Hold {parry} before the blow lands', why: 'You lose no health, but your *posture* bar fills. When it is full, your guard breaks.', keys: ['parry'] },
  task: 'Hold {parry}',
  on: { block: 'Blocked', perfect: 'A deflect! Now only hold', hurt: 'Hold it up sooner' },
  done: { say: 'A guard keeps you alive. It does not win.', mood: 'calm' },
};
const deflect: Step = {
  id: 'deflect', partner: 'student', count: 'perfect', need: 3, strikes: true, help: true,
  card: { title: 'Deflect', how: 'Tap {parry} just as the axe lands', why: 'His *front foot* comes down, then the axe. Tap too early, or hold, and it is only a guard.', keys: ['parry'] },
  task: 'Tap {parry} as the axe lands',
  on: { perfect: 'Deflect!', block: 'Too early', hurt: 'Too late' },
  done: { say: 'You heard it sing? That is the whole art. The rest is shouting.', mood: 'laughing' },
};
const finish: Step = {
  id: 'finish', partner: 'student', count: 'kill', need: 1, strikes: true, opens: true, help: true,
  card: { title: 'Finish him', how: '{parry} to deflect, then {attack}', why: 'A deflect can break his stance. The *red mark* says he is open: one strike ends it.', keys: ['parry', 'attack'] },
  task: 'Tap {parry} as the axe lands',
  open: 'He is open! Strike with {attack}',
  on: { block: 'Too early', hurt: 'Too late' },
  done: { say: 'Beautiful. Get up, boy. …He always gets up.', mood: 'crying' },
};
const thrust: Step = {
  id: 'thrust', partner: 'shield', count: 'split', need: 1,
  card: { title: 'Thrust', how: 'Hold {attack}, then let go', why: 'Cuts bounce off a shield. A *thrust* goes straight through it.', keys: ['attack'] },
  task: 'Hold {attack}, then let go',
  on: { worn: 'Not cuts: hold it!' },
  done: { say: 'That was my best shield. …It was my only shield.', mood: 'crying' },
};
const spell: Step = {
  id: 'spell', partner: 'student', count: 'spell', need: 2,
  card: { title: 'Spells', how: 'Press {s1}, {s2}, {s3} or {s4}', why: 'Each one spends *chakra,* the blue bar. Blows and deflects fill it again.', keys: ['s1'] },
  task: 'Cast two spells',
  on: { spell: 'Good' },
  done: { say: 'My eyebrows! …They will grow back. They did last time.', mood: 'laughing' },
};

const end = { say: 'Enough. Now go and do it to someone who hits back.', mood: 'smug' } as const;
export const COURSES: Record<string, Course> = {
  sword: { id: 'sword', steps: [cut, guard, deflect, finish, thrust], end: { say: 'You know all that I know. It took me forty years. Go away.', mood: 'crying' } },
  deflect: { id: 'deflect', steps: [deflect], end },
  finish: { id: 'finish', steps: [finish], end },
  thrust: { id: 'thrust', steps: [thrust], end },
  spell: { id: 'spell', steps: [spell], end },
};
