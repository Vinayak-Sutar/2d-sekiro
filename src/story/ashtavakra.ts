import type { Script } from '../npc/talk';

/**
 * Ashtavakra, the sage bent in eight places. What he says is the teaching of the Ashtavakra Gita (his talk with King
 * Janaka) put in plain new words; the verse behind each part is noted beside it, so it can be checked or changed.
 * How he belongs in the story is Vinayak's to write: nothing here says why he is in this jungle.
 */
export const ASHTAVAKRA: Script = {
  name: 'Ashtavakra',
  role: 'the sage bent in eight places',
  openings: [
    { part: 'first', once: true },
    { part: 'forget', once: true, when: (f) => ['witness', 'free', 'rope', 'sea', 'doer', 'pot'].every(f.heard) },
    { part: 'died', when: (f) => f.deaths > 0 },
    { part: 'hurt', when: (f) => f.health < 0.35 },
    { part: 'won', when: (f) => f.wins > 0 },
    { part: 'again' },
  ],
  parts: {
    first: {
      lines: [
        { say: 'Two feet, two knees, two hands, a chest and a neck. *Eight.* I have saved you the counting.', mood: 'smug' },
        { say: 'A court full of scholars once laughed at them. So I laughed too, and louder.', mood: 'laughing' },
        { say: 'I had walked a long way to meet wise men, I said. And I had found *judges of leather.* They saw the skin, and stopped there.', mood: 'calm' },
        { say: 'You did not laugh. Good. Then we can talk.', mood: 'calm' },
      ],
      to: 'menu',
    },
    again: { lines: [{ say: 'Sit, or stand. The one who listens does neither.', mood: 'calm' }], to: 'menu' },
    // the self is not born and does not die (1.18-20, 15.7-10)
    died: { lines: [{ say: 'I hear you died. And here you are, to hear it said.', mood: 'smug' }, { say: 'So which of you was it that died? *Look for him.* I will wait.', mood: 'calm' }], to: 'menu' },
    hurt: { lines: [{ say: 'Your body is bleeding. You are not the cart, but it is foolish not to mend the wheel. {heal}', mood: 'calm' }], to: 'menu' },
    // the wise man is the same in gain and in loss (17.11, 18.65)
    won: { lines: [{ say: 'You won. I can see it, you are still carrying it.', mood: 'smug' }, { say: 'Put it down. *A full hand cannot hold a sword.*', mood: 'calm' }], to: 'menu' },

    menu: {
      lines: [{ say: 'Ask. It is the only thing here that weighs nothing.', mood: 'calm' }],
      ask: [
        { text: 'Who am I?', to: 'witness' },
        { text: 'How do I become free?', to: 'free' },
        { text: 'I am afraid.', to: 'rope' },
        { text: 'Ask something else…', to: 'more' },
        { text: 'I will go.', to: 'bye' },
      ],
    },
    more: {
      lines: [{ say: 'There is always something else. That is how the mind earns its rice.', mood: 'smug' }],
      ask: [
        { text: 'I cannot find peace.', to: 'sea' },
        { text: 'I have killed many.', to: 'doer' },
        { text: 'What must I give up?', to: 'poison' },
        { text: 'Are the bends a burden?', to: 'pot' },
        { text: 'And the stick?', to: 'stick' },
        { text: 'Back', to: 'menu' },
      ],
    },

    // not the body, not the elements: the one who sees them (1.3, 1.5, 1.7)
    witness: {
      lines: [
        { say: 'You will tell me a name, a sword, a face. I did not ask what you own.', mood: 'calm' },
        { say: 'When you were struck, something in you *saw* the pain. When you slept, something saw the dream.', mood: 'calm' },
        { say: 'It was not hurt. It did not sleep. It has never once drawn a blade. *That one is you.*', mood: 'calm' },
      ],
      ask: [{ text: 'Then who is it that fights?', to: 'doer' }, { text: 'Let me ask another thing', to: 'menu' }, { text: 'I need to think.', to: 'bye' }],
    },
    // Janaka's first question; and "as one thinks, so one becomes" (1.1, 1.11)
    free: {
      lines: [
        { say: 'A king asked me that. He sat on gold when he said it.', mood: 'calm' },
        { say: 'Who has tied you? Show me the rope. Show me the knot.', mood: 'smug' },
        { say: 'Hold that you are bound, and you are bound. Hold that you are free, and you are free. *The mind is the whole of the prison,* and it has no lock.', mood: 'calm' },
      ],
      ask: [{ text: 'It cannot be so simple.', to: 'simple' }, { text: 'Let me ask another thing', to: 'menu' }],
    },
    simple: {
      lines: [
        { say: 'It is simple. I did not say it was easy.', mood: 'laughing' },
        { say: 'You have practised being a prisoner for a long time. You are *very good at it.*', mood: 'smug' },
      ],
      to: 'menu',
    },
    // the world seen in the self as a snake is seen in a rope (1.10, 2.7)
    rope: {
      lines: [
        { say: 'A man sees a snake on the path at dusk. He sweats. He runs. He may even fight it, and fight it well.', mood: 'calm' },
        { say: 'Then someone brings a lamp, and it is a *rope.* It was a rope all night.', mood: 'calm' },
        { say: 'The rope did not change. Nothing was killed. He only *saw.* Look closely at a thing before you fear it. And before you cut it.', mood: 'calm' },
      ],
      ask: [{ text: 'And if it is a snake?', to: 'snake' }, { text: 'Let me ask another thing', to: 'menu' }],
    },
    snake: { lines: [{ say: 'Then {parry} , I think. I am a sage. I am not a fool.', mood: 'laughing' }], to: 'menu' },
    // waves rise and fall in the boundless sea, which gains and loses nothing (7.1-3, 2.23-25)
    sea: {
      lines: [
        { say: 'You want the waves to stop. So you go in, and push them down with your hands.', mood: 'smug' },
        { say: 'Let anger rise. Let joy rise. Let them fall. They are only water, and *the sea has lost nothing.*', mood: 'calm' },
        { say: 'You have been calling yourself a wave. That is all your trouble. It is a small mistake about size.', mood: 'calm' },
      ],
      to: 'menu',
    },
    // "I am the doer": the bite of the great black snake; the nectar is to know "I am not" (1.8)
    doer: {
      lines: [
        { say: '*I did this.* Three small words. No snake in this forest has worse in its teeth.', mood: 'calm' },
        { say: 'It bites when you win, and you swell. It bites when you lose, and you burn. It is one poison.', mood: 'calm' },
        { say: 'Do what is in front of you, with the whole of your hand. Then leave it lying there. *Do not wear it.*', mood: 'calm' },
      ],
      ask: [{ text: 'Then I may do as I like?', to: 'licence' }, { text: 'Let me ask another thing', to: 'menu' }],
    },
    licence: {
      lines: [
        { say: 'Ha! Everyone finds that door, and everyone thinks he is the first.', mood: 'laughing' },
        { say: 'Who is it that *would like?* You see. He is back already, and he wants a bigger sword.', mood: 'smug' },
      ],
      to: 'menu',
    },
    // shun the objects of sense as poison; take forgiveness, honesty, kindness, contentment, truth as nectar (1.2)
    poison: {
      lines: [
        { say: 'Not your sword. Not your supper. Give up the *hunger* that says: when I have that, I will be whole.', mood: 'calm' },
        { say: 'That is the poison. And there are five things to drink instead. Forgive. Be straight. Be kind. Be content. Be true.', mood: 'calm' },
        { say: 'I notice I am the one telling you to be *straight.* You may smile.', mood: 'smug' },
      ],
      to: 'menu',
    },
    // the one space is inside the jar and outside it (1.20); the body, whether it lasts or goes, takes nothing away (15.10)
    pot: {
      lines: [
        { say: 'It troubles my sandals.', mood: 'laughing' },
        { say: 'Take a crooked pot. Is the sky inside it crooked? Break the pot. *Is the sky broken?*', mood: 'calm' },
        { say: 'They bent the pot in eight places. No one has ever found a way to bend the sky.', mood: 'calm' },
      ],
      to: 'menu',
    },
    stick: { lines: [{ say: 'I hold it up. It is very old, and it would fall without me.', mood: 'smug' }, { say: 'It says the same of me. We do not argue. *That is most of wisdom.*', mood: 'laughing' }], to: 'menu' },
    // you may hear and recite every scripture, but there is no resting in the self until all is forgotten (16.1)
    forget: {
      lines: [
        { say: 'You have heard all of it now. Snakes, seas, pots. Well done.', mood: 'calm' },
        { say: 'Now *forget it.* Words are a stick. You lean on one until you can stand, and then you do not carry it about to show people.', mood: 'calm' },
        { say: 'I still have mine, yes. I am fond of it.', mood: 'laughing' },
      ],
      to: 'menu',
    },
    bye: { lines: [{ say: 'Go, then. You will not get far from yourself.', mood: 'smug' }] },
  },
};
