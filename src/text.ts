// All the words in the game. New text for the game: the short story it comes from is not in this repo.
import type { Fate, Floor, Game, Outcome } from './state.ts';

const money = (n: number) => `€${n.toFixed(2)}`;

export const TITLE = 'The Last Floor';

/** Shown before each night. */
export function opening(g: Game): string[] {
  switch (g.night) {
    case 0:
      return [
        'The second Tuesday in November.\nThe office workers leave at eight, and then the building is mine.',
        'I start at the top and work down. Dust falls, and I follow it.\nThe lift is on the left and the stairs are on the right.',
        'Nobody has ever measured the dust. What they measure is the light.\nMy contract says that none may stay on when I leave.',
      ];
    case 1:
      return g.darks > 0
        ? ['Wednesday.\nThe radio says there was a fault in our street. It began after one and ended at seven.', 'Seven is when the security man turns on the lobby for the day staff.\nI only mention it.']
        : ['Wednesday.\nThe supervisor met me at the door to say good evening, which he does not do.'];
    case 2:
      return [
        g.darks > 0
          ? 'Friday.\nThe engineers have been on the radio. A minister has been to look at a substation.'
          : 'Friday.\nI have a written warning in my coat pocket. I read it again on the tram.',
        'From the street I could see a small light on the fourth floor, under the large ones.',
      ];
    case 3: {
      const pages = [
        'The night before Christmas Eve.\nThey have had a party on every floor, and then they have gone home.',
        'The fault has a name now, and a map on the television. People have bought all the candles, and the shops have bought more.',
        'In the flat below ours a man sleeps with a machine that breathes for him. When the power goes, the neighbours work it by hand, in turns, until seven.\nTonight they are away with their families. There is his wife, and it is six hours.',
        g.strikes > 0
          ? 'I draw no conclusions. I only know which nights I left a light, and that on those nights the street stayed lit.'
          : 'I draw no conclusions. I only know that I have never left a light, and that it has come every night.',
      ];
      if (g.strikes === 2) pages.push('I also know what is in the book. One more light is the end of my contract.');
      return pages;
    }
    case 4:
      return [
        'January.\nThe company has sent everyone a letter. The building will close, and the work will be done from home, where it is cheaper.',
        'The last night for the cleaners is Friday week. After that there will be no security man, and nobody to turn anything on at seven.',
      ];
    default:
      return [
        'The last Friday.\nThe desks went on Wednesday and the day staff went yesterday. There is nothing left to clean.',
        'My instructions are the ones I have always had.\nThey will inspect on Monday, and the last payment depends on it. Nine hundred and forty euros. Two months of the flat.',
        'On the fourth floor somebody has left a lamp on.',
      ];
  }
}

export interface Meeting {
  floor: Floor;
  pages: string[];
}

/** Whoever is waiting in the building tonight. It starts when the cleaner reaches the floor. */
export function meeting(g: Game): Meeting | null {
  if (g.night === 1)
    return {
      floor: 5,
      pages: [
        'There is a note on the parrot’s cage, from reception, in capitals.\n“HE SCREAMS WHEN THE LIGHTS GO. PLEASE LEAVE HIS LAMP. WE WILL SAY IT WAS US.”',
        g.darks > 0
          ? g.coveredParrot
            ? 'I had put his cloth on before I left, for all the good cloth does when the whole street goes.'
            : 'He was here last night, then, when it all went. Nobody had asked him.'
          : 'He has never liked the nights. He watches my hand when it goes to the switch.',
        'It does not matter who says it was them. A light found on is a quarter of an hour of my pay, and my name in the book.',
      ],
    };
  if (g.night === 2) {
    const pages = [
      'The man with the photograph of the sailing boat is at his desk, in his socks.\nThere is a sleeping bag behind the cabinet. I have dusted round it since October.',
      '“I know about the lights,” he says. “Only leave me the lamp. I have never been able to sleep in the dark. In the morning I will say it was me.”',
      'I tell him it makes no difference who says it.\nHe says he knows, and that he is asking anyway.',
    ];
    if (g.strikes === 2) pages.push('I tell him that one more light is the end of my contract.\nHe looks at the photograph.');
    return { floor: 4, pages };
  }
  if (g.night === 4)
    return {
      floor: 1,
      pages: [
        'The security man is at the desk with the book open. Nineteen years of mornings, he says, and every light he found is in it.',
        g.strikes === 0
          ? '“You are not in it,” he says. “Not once. I looked.”'
          : g.strikes === 1
            ? '“You are in it once,” he says. “I did not like writing it.”'
            : '“You are in it twice,” he says. “I did not like writing it.”',
        '“This is my last week. If you leave one on tonight, I will not see it. Call it my notice.”',
      ],
    };
  return null;
}

/** One line for the corner of the screen: what a light means tonight. */
export function ask(g: Game, met: boolean): string {
  if (g.night === 1 && met) return 'The parrot wants his lamp left on.';
  if (g.night === 2 && met) return 'The man on four wants his lamp left on.';
  if (g.night === 3) return 'Any light left on, and the machine runs by itself.';
  if (g.night === 4 && met) return 'Nobody asked tonight. A light left on goes unwritten.';
  if (g.night === 5) return 'A light left on costs the last payment.';
  return '';
}

const LOOKS: Record<string, Record<number, string>> = {
  table: {
    0: 'Twelve chairs. I have never seen anyone in them.',
    1: 'Twelve chairs. One of them has been moved.',
    2: 'A carafe of water and two clean glasses. Nobody has drunk from them.',
    3: 'A paper hat on the director’s chair.',
    4: 'Boxes. The chairs are stacked, all twelve.',
    5: 'Forty-eight small dents in the carpet, where the chairs stood.',
  },
  poster: {
    0: 'Human Resources. A poster says that people are our purpose.',
    1: 'A form about fatigue. It is four pages long.',
    2: 'A notice by the lifts about the rolling fault. Keep torches in the drawers, it says, for the night staff. The drawers are locked.',
    3: 'Somebody has drawn a moustache on the purpose.',
    4: 'The poster is down. The wall behind it is cleaner than I ever got it.',
    5: 'Two drawing-pins on the skirting board, and the pale square on the wall.',
  },
  tank: {
    0: 'Nine fish. Somebody feeds them by day.',
    1: 'The little pump goes all night. In a quiet room it sounds like rain.',
    2: 'Eight fish.',
    3: 'Somebody has taped a strip of tinsel along the glass. The fish stay at the other end.',
    4: 'Three fish. The others have gone home with somebody.',
    5: 'An empty tank. It still hums.',
  },
  plants: {
    0: 'I have tried to count the plants. I lose my place at forty.',
    1: 'Brown leaves under the radiator. They drop faster when the heating comes on.',
    2: 'A new one by the window. Forty-one, then, or so.',
    3: 'A paper cup in the largest pot. Not water.',
    4: 'Nobody has watered them since the letter came. The soil has pulled away from the pots.',
    5: 'Rings of dry earth along the floor, where the pots were.',
  },
  ceiling: {
    0: 'Somebody painted the ceiling blue. Nobody has told me why.',
    1: 'I mopped this whole room once before I looked up.',
    2: 'On the ceiling, in the blue, one white mark. A cloud, or a ball.',
    3: 'At school we learned the first page by heart. Light, then the sky, then the land and the plants. Sun and moon. Fish and birds. Animals, people, and a day of rest.\nI am not a religious woman. I only note that I work from the top down.',
    4: 'You notice the blue more with the desks pushed back.',
    5: 'A very large blue room.',
  },
  desk: {
    0: 'The visitors’ book. The last visitor was in September.',
    1: 'I asked the security man where the lobby switch goes. Its cable runs down into the concrete, he said, and the electricians leave it alone.',
    2: 'Behind the desk, a rack of keys with numbered tags. One tag has no number, and no key.',
    3: 'A mince pie on a napkin, with my name on it, spelt wrong.',
    4: 'He is reading the book from the beginning.',
    5: 'There is no desk. There is the switch.',
  },
};

export const WATERED_LINE = 'I fill a jar at the cleaners’ sink and go down the row. Forty-one takes three trips.';
export const COVERED_PARROT_LINE = 'I fold the grey cloth over the brass ring. He shifts once on the perch and settles.';

export interface Topic {
  id: string;
  prompt: string;
  reply: string[];
}

export function topics(g: Game, met: boolean): Topic[] {
  if (!met) return [];
  if (g.night === 2) {
    return [
      {
        id: 'boat',
        prompt: '“Where is the boat?”',
        reply: [
          '“Viana,” he says. “My brother keeps her on a mooring. I have not been down since the spring.”',
          'He touches the frame with one knuckle, to straighten it, though it was straight.',
        ],
      },
      {
        id: 'home',
        prompt: '“Why not sleep at home?”',
        reply: [
          '“Too quiet,” he says, “and when the power goes you cannot tell whether your eyes are open. Up here there is the glass.”',
        ],
      },
      {
        id: 'fault',
        prompt: '“They say it is a substation.”',
        reply: [
          '“My cousin works for the grid,” he says. “He says there is nothing wrong with the substation. Every morning at seven it comes back by itself.”',
        ],
      },
    ];
  }
  if (g.night === 4) {
    return [
      {
        id: 'first',
        prompt: '“Who was the first name in the book?”',
        reply: [
          'He turns back to the front, where the paper is soft at the corners.',
          '“A woman from Mindelo, in two thousand and seven. Third floor. She told me the heating was drying out the ferns.”',
        ],
      },
      {
        id: 'book',
        prompt: '“What happens to the book on Monday?”',
        reply: [
          '“Locked in a crate in Matosinhos, with the tax years,” he says. “Nineteen winters of quarter-hours, and nobody will ever open it.”',
        ],
      },
      {
        id: 'cable',
        prompt: '“You never found where the lobby switch goes?”',
        reply: [
          '“Older than the offices,” he says. “When they retiled the hall, the foreman took one look at the iron conduit and tiled round it.”',
        ],
      },
    ];
  }
  return [];
}

export type OutsideId = 'moon' | 'sky' | 'wires' | 'trees' | 'street' | 'chemist';

export interface WorldSample {
  wind: number;
  people: number;
  birds: number;
  moon: number;
  trees: number;
  sky: number;
}

export function outsideLabel(id: OutsideId, w: WorldSample): string {
  switch (id) {
    case 'moon': return w.moon > 0.4 ? 'Look at the moon' : 'Look where the moon was';
    case 'sky': return w.sky > 0.4 ? (w.wind > 0.4 ? 'Look at the night sky' : 'Look at the still clouds') : 'Look at the flat sky';
    case 'wires': return w.birds > 0.4 ? 'Look at the birds on the wire' : 'Look at the empty wire';
    case 'trees': return w.trees > 0.4 ? 'Look at the street trees' : 'Look at the bare kerb';
    case 'street': return w.people > 0.4 ? 'Look at the street' : 'Look at the empty rails';
    case 'chemist': return 'Look at the chemist’s sign';
  }
}

export function outsideLook(g: Game, id: OutsideId, w: WorldSample): string {
  switch (id) {
    case 'moon':
      if (w.moon <= 0.4) return 'Nothing there. Not cloud, either — you can see the sky right through the place where it was.';
      return g.night === 3 ? 'Full tonight, and clear above the roofs.' : 'Cold and clean over the chimneys.';
    case 'sky':
      if (w.sky <= 0.4) return 'Flat grey, like painted board at the back of a stage.';
      if (w.wind <= 0.4) return 'The clouds are sitting dead still over the roofs.';
      return 'Low cloud coming in from the sea, with the town’s orange underneath it.';
    case 'wires':
      if (w.birds <= 0.4) return 'The wire between the lamps is bare, and it is not swinging.';
      return g.night === 3
        ? 'Coloured bulbs strung between the posts, and the birds tucked in above them for the warmth.'
        : 'Starlings along the telephone wire, shoulder to shoulder over the lamps.';
    case 'trees':
      if (w.trees <= 0.4) return 'Smooth flagstones from the lamp to the corner. Not even the iron grates.';
      return g.night >= 3
        ? 'Four lime trees along the kerb, with snow sitting on the pollarded forks.'
        : 'Four lime trees along the kerb. The council cuts them back every March.';
    case 'street':
      return w.people <= 0.4
        ? 'The tramlines shine under the lamps, and nothing comes down them.'
        : 'The late tram on the avenue, and a man letting his terrier sniff every post.';
    case 'chemist':
      return 'Shut at eight, and the green cross left burning till morning. Nobody docks him for it.';
  }
}

export function lookLabel(
  g: Game, id: string, canWater: boolean, canCover: boolean, canTalk: boolean,
): string {
  const n = g.night;
  switch (id) {
    case 'table': return n === 5 ? 'Look at the carpet' : 'Look at the boardroom table';
    case 'poster': return n >= 4 ? 'Look at the bare wall' : 'Read the notice';
    case 'tank': return n === 5 ? 'Look at the empty tank' : 'Watch the fish';
    case 'parrot':
      if (canCover) return 'Cover the parrot’s cage';
      return n === 5 ? 'Look where the cage stood' : 'Look at the parrot’s cage';
    case 'photo':
      if (canTalk) return 'Speak to the man on four';
      if (n === 5) return g.sailor !== 'dark' ? 'Read the note' : 'Look at the fourth-floor lamp';
      return 'Look at the photograph';
    case 'plants':
      if (canWater) return 'Water the plants';
      return n === 5 ? 'Look at the rings of earth' : 'Look at the plants';
    case 'stairsNote': return 'Look down the stairwell';
    case 'ceiling': return 'Look up at the blue ceiling';
    case 'desk':
      if (canTalk) return 'Speak to the security man';
      if (n === 3) return 'Look at the mince pie';
      return n === 5 ? 'Look where the desk stood' : 'Look at the reception desk';
    default: return 'Look';
  }
}

const PARROT: Record<number, Record<Exclude<Fate, 'unknown'>, string>> = {
  2: {
    lit: 'He says good night. Nobody taught him that. He has heard me say it.',
    glare: 'His eyes are half-shut from the big lights. Reception hung a sheet of paper on the bars to shade him.',
    dark: 'He has pulled the feathers from his chest. He does not look at me.',
  },
  3: {
    lit: 'They have taught him to say “last one out”.',
    glare: 'They have moved his cage back from the strip light.',
    dark: 'The cover is on already. Reception does it now, before they go.',
  },
  4: {
    lit: 'He asks me who is there. I tell him.',
    glare: 'He mutters to himself while the big lights hum.',
    dark: 'He asks who is there, from under the cover.',
  },
  5: {
    lit: 'The cage has gone. Reception took him home. They left the cover on the floor, folded.',
    glare: 'The cage has gone. Reception took him home, paper shade and all.',
    dark: 'The cage has gone. There are green feathers behind the radiator.',
  },
};

const SAILOR: Record<number, Record<Exclude<Fate, 'unknown'>, string>> = {
  3: {
    lit: 'A card on his desk, for me. My name is spelt right.',
    glare: 'His sleeping bag is rolled up tight. Nobody sleeps under seven strip lights, though he did not complain.',
    dark: 'His desk is clear. The security man found him on the stairs that morning, and they gave him leave.',
  },
  4: {
    lit: 'He has packed everything but the boat and the lamp.',
    glare: 'He has packed his things early. Only the boat is left.',
    dark: 'Somebody else’s boxes are under his desk.',
  },
  5: {
    lit: 'A note where the photograph was: “For whoever cleans. It was the only night I slept.”',
    glare: 'A note under the lamp: “Too bright to sleep, though I know what it cost you.”',
    dark: 'The photograph has gone. The lamp is still here, and still on.',
  },
};

export function look(g: Game, id: string, met: boolean): string | null {
  const n = g.night;
  if (id === 'parrot') {
    if (n === 0) return g.coveredParrot
      ? 'The cloth is over the cage. Not a sound from inside.'
      : 'The parrot belongs to reception. I cover the cage when I go.';
    if (n === 1) return met ? 'He watches my hand, not my face.' : null;
    const f = g.parrot === 'unknown' ? 'dark' : g.parrot;
    return PARROT[n]![f];
  }
  if (id === 'photo') {
    if (n === 0) return 'A sailing boat, and a man on it, too far off to have a face. He has left his lamp on.';
    if (n === 1) return 'The glass roof is over here. You can see the moon through it, on the nights it is there.';
    if (n === 2) return met ? 'He has turned his chair to the photograph. I work round him.' : null;
    if (n === 5 && g.sailor === 'dark' && !g.floors[4].lamp) return 'The photograph has gone. Only the lamp is still here.';
    const f = g.sailor === 'unknown' ? 'dark' : g.sailor;
    return SAILOR[n]![f];
  }
  if (id === 'plants') {
    if (n === 4 && g.watered) return 'The soil is dark in all forty-one pots. They will last the week.';
    if (n === 5 && g.watered) return 'Rings of damp earth along the floor. Somebody took them home after all.';
  }
  if (id === 'stairsNote') {
    if (n === 0) return 'Fire stairs. Nobody uses them by day except the smokers, and they are not supposed to.';
    if (n === 1) return 'A cold mug of tea on the bottom step. Somebody went down for a call and forgot it.';
    if (n === 2) return 'From the stairs you hear the whole building at once. Seven floors of strip lights sound like a hive.';
    if (n === 3) return g.sailor === 'dark'
      ? 'On the landing between three and four, a paperback face-down. This is where the security man found him in the morning.'
      : 'Tinsel on the handrail, all the way down to the lobby.';
    if (n === 4) return 'Black rubber marks on the risers from the sack-barrows. The lifts were too small for the boardroom table.';
    return 'My steps come back to me from the top and the bottom. The lift is quicker, and the stairs are quieter.';
  }
  if (id === 'desk' && n === 4 && !met) return null;
  return LOOKS[id]?.[n] ?? null;
}

/** Said once, the first time a floor goes dark and its part of the world goes with it. */
export const WORLD_NOTE: Record<number, string> = {
  7: 'The clouds have stopped. I had not noticed that they were moving.',
  6: 'There was a man walking a dog down there. Now there is the street.',
  5: 'The birds have gone from the wire. I did not see them fly.',
  4: 'The moon has gone behind something. There is nothing up there to go behind.',
  3: 'I could have sworn there were trees in this street.',
  2: 'The sky has gone flat, like a screen when it is turned off.',
};

/** Said once, the first time the cleaner switches a darkened floor back on to test the link. */
export const WORLD_BACK: Record<number, string> = {
  7: 'I put the seventh back on. Outside, the clouds begin again, where they left off.',
  6: 'I put the sixth back on. Down in the street, the man with the dog comes round the corner.',
  5: 'I put the fifth back on. The birds are on the wire again, without having landed.',
  4: 'I put the fourth back on, and the moon is where it was. I stand with my hand on the plastic.',
  3: 'I put the third back on. The trees are in their places along the kerb.',
  2: 'I put the second back on, and the sky has its depth again. I do not touch it a third time.',
};

const SCOPE_LINES = [
  'The street went out.\nThe lamps, the chemist’s sign, the windows over it, all together.',
  'The district went out.\nThe trams had stopped where they were, with people in them, looking at their hands.',
  'The city went out.\nI had not known the city made a noise until it stopped making it.',
  'The country went out.\nThere used to be a glow behind the hills. I had taken it for the sky.',
  'Most of the continent went out.\nThe pale band overhead is real. I had thought it was a manner of speaking.',
  'It is ten past one.',
];

export function eventLine(o: Outcome): string {
  if (o.dark) return SCOPE_LINES[o.scope]!;
  return o.lights === 1
    ? 'I went out into the street, and everything was where it should be.\nBehind me, one light.'
    : `I went out into the street, and everything was where it should be.\nBehind me, ${o.lights} lights.`;
}

const DIED = 'The man below died on Sunday. It was by day, with the power on and the machine going. I have thought about that.';

/** At home, after the night. g.night is the night that has just ended; g.darks includes tonight. */
export function home(g: Game, o: Outcome): string[] {
  if (o.dark) {
    if (g.night === 0) {
      return ['I walked home by the light of my telephone. My son moved back in with me in the autumn, when his contract ended. He was awake, and asked if it was only us.'];
    }
    if (g.night === 1) {
      const first = g.darks === 1
        ? 'I walked home by the light of my telephone. My son came out of his room for the first time all week, and asked if it was only us.'
        : 'I climbed the stairs by the rail. The woman on our landing, whom I have passed for eleven years, came to borrow matches and stayed until two.';
      return [first, 'The parrot will have screamed. Nobody was there to hear it, which is not the same as it not happening.'];
    }
    if (g.night === 2) {
      const sonLine = g.darks === 1
        ? 'The street was dark when I reached our corner. My son came out of his room blinking, with his telephone in his hand, and sat with me at the table.'
        : 'The neighbours were out on the steps with a paraffin lamp. My son had found a book, and read across the table from me until two.';
      return [
        sonLine,
        'In the flat below ours a man sleeps with a machine that breathes for him. They were taking turns to work it by hand.',
        'On the fourth floor a man was lying awake. I knew the exact shape of the dark he was in, having made it.',
      ];
    }
    if (g.night === 3) {
      return [
        'My son and I went down. His wife showed us the bellows, and we took turns until seven. My son counted aloud so as not to fall asleep. Then he talked instead, about the job, and what they had said to him there.',
        'My arms shook all of Christmas Eve. The man below thanked us by lifting one finger from the blanket.',
      ];
    }
    return [
      g.darks >= 3
        ? 'My son knows the names of some of them now, the stars. He says the pale part is what we are inside of.'
        : 'My son stood with me at the kitchen window. Neither of us had seen the pale band across the sky before. He said it was what we are inside of.',
      DIED,
    ];
  }

  if (o.free) {
    const sonLine = g.darks >= 2
      ? 'The trams were full of light and empty of people. Nobody had asked for the light tonight. At home my son had left the kettle on for me, with his door on the latch.'
      : 'The trams were full of light and empty of people. Nobody had asked for the light tonight, and at home my son’s door was shut again, with the blue light under it.';
    return [
      sonLine,
      'In the morning nobody read me anything. The security man had seen no light, and had written none down.',
      DIED,
    ];
  }

  const docked = `In the morning the supervisor read me the sentence about the lights. ${
    o.strike === 1
      ? 'A quarter of an hour’s pay for each.'
      : 'Then he gave me the written warning. Another light would be the end of the contract.'
  }\n\nLights left on have cost me ${money(g.docked)} so far.`;

  switch (g.night) {
    case 0:
      return ['The tram was on time. My son, who moved back in the autumn, had his door shut, and there was blue light under it.', docked];
    case 1: {
      const parrotLine = g.parrot === 'lit'
        ? 'The parrot will have slept. It cost a quarter of an hour of my pay, and I have spent that worse.'
        : g.parrot === 'glare'
          ? 'I had left the ceiling strip blazing over his cage instead of his lamp. Nobody sleeps under those, and it cost me the same.'
          : 'I had left a light, but not his. He will have screamed all the same.';
      const arrival = g.darks >= 1
        ? 'The tram was on time. With the power back on, my son was in his room again with the door shut.'
        : 'The tram was on time. I passed the woman on our landing, as I have for eleven years. She nodded.';
      return [arrival, parrotLine, docked];
    }
    case 2: {
      const sailorLine = g.sailor === 'lit'
        ? 'He will have said it was him. The supervisor wrote my name.'
        : g.sailor === 'glare'
          ? 'I had left the seven strip lights on over his head instead of the lamp. Nobody sleeps under office lights, and my name went in the book all the same.'
          : 'I had left a light, but not the one he asked for.';
      return [
        'The whole city was lit, for nobody. Through our floor I could hear the machine that breathes for the man in the flat below, going by itself.',
        sailorLine,
        docked,
      ];
    }
    default: {
      const sonHome = g.darks >= 2
        ? 'My son came out to put the kettle on before bed; since the dark nights he leaves his door on the latch. After he slept, I did the sums on an envelope: without the job, the flat is ours for four months.'
        : 'My son ate in his room, with the blue light under the door. I did the sums on an envelope: without the job, the flat is ours for four months.';
      return [
        'The streets had their Christmas lights. Below us the machine went all night by itself, and his wife slept.',
        sonHome,
        docked,
      ];
    }
  }
}

export const DARK_END = [
  'I had told him I would be late. He had asked me to bring candles.',
  'I do not know what happens at seven.\nThere is nobody left to come in and touch the switch.',
  'My son says we have enough for tonight.',
];

export const LAMP_END = [
  'I left a light on.\nThe street stayed as it was, and so did everything behind it.',
  'They inspected on Monday. They found the light, and I did not get the last payment.',
  'We moved in the spring. My son carried the boxes. He does not know what they were worth, and I have not told him.',
  'Nobody has been in to turn it off.\nFrom the tram, if you sit on the left, you can see it.',
];

/** g.night is the night of the third light. */
export function dismissedEnd(g: Game): string[] {
  const pages = ['Three mornings with a light, so that was the end of the contract.\nThe supervisor shook my hand.'];
  if (g.night === 3) pages.push('The man in the flat below had his night, with the machine going by itself. It was the last thing the job bought.');
  else if (g.night === 2 && g.sailor === 'lit') pages.push('The man on the fourth floor had his lamp that night. It was the last thing the job bought.');
  else if (g.night === 2 && g.sailor === 'glare') pages.push('The street stayed lit for the man on the fourth floor, even under the strip lights. It was the last thing the job bought.');
  pages.push(
    g.darks > 0
      ? 'There is somebody else on my floors now. I expect they are careful. In the first week everybody is.'
      : 'There is somebody else on my floors now. I never did see what happens when it is all put out.',
    'At ten past one I was at the kitchen window.\nThe street went out, and then the street behind it.',
    'My son came and stood with me. He asked how far it went.\nI said that it depended on who was cleaning.',
  );
  return pages;
}

/** For the last screen: who got what, where things stood with her son, and what it cost. */
export function summary(g: Game): string {
  const lines: string[] = [];
  if (g.parrot !== 'unknown') {
    lines.push(
      g.parrot === 'lit' ? 'The parrot had his lamp.'
        : g.parrot === 'glare' ? 'The parrot had the ceiling glare.'
          : 'The parrot had the dark.',
    );
  }
  if (g.sailor !== 'unknown') {
    lines.push(
      g.sailor === 'lit' ? 'The man on four slept.'
        : g.sailor === 'glare' ? 'The man on four had the strip lights.'
          : 'The man on four lay awake.',
    );
  }
  if (g.neighbour !== 'unknown') {
    lines.push(g.neighbour === 'lit' ? 'The machine ran by itself.' : 'We worked the machine by hand.');
  }
  if (g.watered) lines.push('Forty-one plants watered. Somebody took them home.');

  if (g.ending === 'dark') lines.push('My son and I had candles enough for tonight.');
  else if (g.ending === 'lamp') lines.push('My son carried the boxes in the spring.');
  else if (g.ending === 'dismissed') lines.push('My son stood with me at the window when the street went out.');
  else lines.push(g.darks > 0 ? 'My son came out of his room when the dark came.' : 'My son kept his door shut.');

  if (g.ending === 'lamp') {
    const prior = Math.round((g.docked - 940) * 100) / 100;
    lines.push(prior > 0 ? `Pay withheld: €940, and ${money(prior)} before it.` : 'Pay withheld: €940. Two months of the flat.');
  } else if (g.docked > 0) {
    lines.push(`Pay docked for lights: ${money(g.docked)}.`);
  } else {
    lines.push('Pay docked for lights: none.');
  }

  lines.push(`Dust swept: ${g.swept} of ${g.dustSeen}. Nobody measured it.`);
  return lines.join('\n');
}

export const CREDITS = 'Made for Game Off 2026. Theme: shift.\nFrom a short story by Tiago Jacinto.\nCode, text, drawing and sound made with Claude Code and Antigravity.';
