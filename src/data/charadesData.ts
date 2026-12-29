import type { CharadesPack, MovieHint } from '../types/game';

export interface MovieItem {
  id: string;
  title: string;
  category: CharadesPack;
  year: number;
  clue: string;
}

export const PACK_LABELS: Record<CharadesPack, { label: string; badge: string }> = {
  bollywood: { label: 'Bollywood', badge: 'Hindi Hits & Classics' },
  hollywood: { label: 'Hollywood', badge: 'Global Blockbusters' },
  kids: { label: 'Family & Kids', badge: 'All-Ages Fun' },
};

export const MOVIE_CATALOG: MovieItem[] = [
  // BOLLYWOOD (60 iconic, actable movies)
  { id: 'b01', title: 'Sholay', category: 'bollywood', year: 1975, clue: 'Motorbike sidecar, coin toss, Gabbar' },
  { id: 'b02', title: '3 Idiots', category: 'bollywood', year: 2009, clue: 'All is well, tapping heart, college friends' },
  { id: 'b03', title: 'Dilwale Dulhania Le Jayenge', category: 'bollywood', year: 1995, clue: 'Running for a train, open arms in mustard fields' },
  { id: 'b04', title: 'Zindagi Na Milegi Dobara', category: 'bollywood', year: 2011, clue: 'Road trip, skydiving, tomato festival' },
  { id: 'b05', title: 'Hera Pheri', category: 'bollywood', year: 2000, clue: 'Wrong phone number, glasses, funny chaos' },
  { id: 'b06', title: 'Lagaan', category: 'bollywood', year: 2001, clue: 'Village cricket match, waiting for rain' },
  { id: 'b07', title: 'Jab We Met', category: 'bollywood', year: 2007, clue: 'Missing a train, non-stop talking, dancing' },
  { id: 'b08', title: 'Kuch Kuch Hota Hai', category: 'bollywood', year: 1998, clue: 'Basketball, friendship bands, summer camp' },
  { id: 'b09', title: 'Chak De India', category: 'bollywood', year: 2007, clue: 'Hockey stick, 70 minutes coach speech' },
  { id: 'b10', title: 'Dangal', category: 'bollywood', year: 2016, clue: 'Wrestling mat, gold medal, waking up at 5 AM' },
  { id: 'b11', title: 'Queen', category: 'bollywood', year: 2014, clue: 'Solo honeymoon to Paris, Eiffel Tower' },
  { id: 'b12', title: 'Baahubali', category: 'bollywood', year: 2015, clue: 'Climbing a giant waterfall, lifting heavy stone' },
  { id: 'b13', title: 'Munna Bhai MBBS', category: 'bollywood', year: 2003, clue: 'Jadoo ki jhappi (warm hug), stethoscope' },
  { id: 'b14', title: 'Dil Chahta Hai', category: 'bollywood', year: 2001, clue: 'Goa road trip, convertible car, three best friends' },
  { id: 'b15', title: 'Kabhi Khushi Kabhie Gham', category: 'bollywood', year: 2001, clue: 'Helicopter landing, puja thali, big family' },
  { id: 'b16', title: 'PK', category: 'bollywood', year: 2014, clue: 'Blinking big eyes, cassette player, lost remote' },
  { id: 'b17', title: 'Yeh Jawaani Hai Deewani', category: 'bollywood', year: 2013, clue: 'Manali snow trek, camera, big wedding dance' },
  { id: 'b18', title: 'Om Shanti Om', category: 'bollywood', year: 2007, clue: 'Red carpet wave, movie set spotlight' },
  { id: 'b19', title: 'Barfi', category: 'bollywood', year: 2012, clue: 'Charlie Chaplin walk, bicycle bell, sweet smile' },
  { id: 'b20', title: 'Stree', category: 'bollywood', year: 2018, clue: 'Writing "come tomorrow" on wall, spooky laugh' },
  { id: 'b21', title: 'Drishyam', category: 'bollywood', year: 2015, clue: 'October 2nd calendar, pav bhaji, movie ticket' },
  { id: 'b22', title: 'Andhadhun', category: 'bollywood', year: 2018, clue: 'Playing piano, dark sunglasses, walking cane' },
  { id: 'b23', title: 'Bajrangi Bhaijaan', category: 'bollywood', year: 2015, clue: 'Little girl on shoulders, walking across border' },
  { id: 'b24', title: 'Gully Boy', category: 'bollywood', year: 2019, clue: 'Rap battle with microphone, headphones' },
  { id: 'b25', title: 'RRR', category: 'bollywood', year: 2022, clue: 'Fast suspender dance (Naatu Naatu), piggyback fight' },
  { id: 'b26', title: 'Chennai Express', category: 'bollywood', year: 2013, clue: 'Pulling train chain, carrying bride up stairs' },
  { id: 'b27', title: 'Bhool Bhulaiyaa', category: 'bollywood', year: 2007, clue: 'Locked haunted door, classical ghungroo dance' },
  { id: 'b28', title: 'Kal Ho Naa Ho', category: 'bollywood', year: 2003, clue: 'Reading from a diary, Brooklyn Bridge, big heart' },
  { id: 'b29', title: 'Swades', category: 'bollywood', year: 2004, clue: 'Water wheel generating a glowing light bulb' },
  { id: 'b30', title: 'Bhaag Milkha Bhaag', category: 'bollywood', year: 2013, clue: 'Sprinting on track, looking back over shoulder' },
  { id: 'b31', title: 'Piku', category: 'bollywood', year: 2015, clue: 'Road trip to Kolkata, luggage strapped on car roof' },
  { id: 'b32', title: 'Golmaal', category: 'bollywood', year: 2006, clue: 'Four friends, blind couple, comedy confusion' },
  { id: 'b33', title: 'Welcome', category: 'bollywood', year: 2007, clue: 'Painting a donkey on a horse, "Control!"' },
  { id: 'b34', title: 'Jodhaa Akbar', category: 'bollywood', year: 2008, clue: 'Royal sword duel, elephant, Mughal crown' },
  { id: 'b35', title: 'Don', category: 'bollywood', year: 2006, clue: 'Chasing across 11 countries, cool sunglasses' },
  { id: 'b36', title: 'Kahaani', category: 'bollywood', year: 2012, clue: 'Searching Kolkata streets during Durga Puja' },
  { id: 'b37', title: 'Chhichhore', category: 'bollywood', year: 2019, clue: 'Hostel sports championship, underdog relay race' },
  { id: 'b38', title: 'Lapataa Ladies', category: 'bollywood', year: 2024, clue: 'Two brides swapped on a night train, red veil' },
  { id: 'b39', title: '12th Fail', category: 'bollywood', year: 2023, clue: 'Studying by tiny lamp, "Restart!", exam hall' },
  { id: 'b40', title: 'Jawan', category: 'bollywood', year: 2023, clue: 'Bandages wrapped on face, hijacked metro train' },
  { id: 'b41', title: 'Pathaan', category: 'bollywood', year: 2023, clue: 'Jetpack flying over ice, secret spy mission' },
  { id: 'b42', title: 'Rockstar', category: 'bollywood', year: 2011, clue: 'Electric guitar concert, wild hair, heartbreak' },
  { id: 'b43', title: 'Wake Up Sid', category: 'bollywood', year: 2009, clue: 'Painting a cozy Mumbai apartment, camera' },
  { id: 'b44', title: 'English Vinglish', category: 'bollywood', year: 2012, clue: 'Making laddoos, learning English in New York' },
  { id: 'b45', title: 'Andaz Apna Apna', category: 'bollywood', year: 1994, clue: 'Two goofy rivals, "Teja main hoon", crime master' },
  { id: 'b46', title: 'Mr India', category: 'bollywood', year: 1987, clue: 'Magic wristwatch turning invisible, red light' },
  { id: 'b47', title: 'Mother India', category: 'bollywood', year: 1957, clue: 'Pulling a wooden plow across a farm field' },
  { id: 'b48', title: 'Devdas', category: 'bollywood', year: 2002, clue: 'Glowing diya lamps, grand mansion dance' },
  { id: 'b49', title: 'Krrish', category: 'bollywood', year: 2006, clue: 'Black superhero mask, huge leap across rooftops' },
  { id: 'b50', title: 'Dhoom', category: 'bollywood', year: 2004, clue: 'Speeding superbike chase, helmet visor flip' },
  { id: 'b51', title: 'Hum Aapke Hain Koun', category: 'bollywood', year: 1994, clue: 'Hiding groom shoes, cute white dog umpire' },
  { id: 'b52', title: 'Befikre', category: 'bollywood', year: 2016, clue: 'Carefree dancing on Paris rooftops, dares' },
  { id: 'b53', title: 'Dil Dhadakne Do', category: 'bollywood', year: 2015, clue: 'Big family cruise ship holiday in Europe' },
  { id: 'b54', title: 'Kapoor and Sons', category: 'bollywood', year: 2016, clue: 'Family photo portrait, birthday cake argument' },
  { id: 'b55', title: 'URI The Surgical Strike', category: 'bollywood', year: 2019, clue: 'Salute, "How is the Josh?!", night mission' },
  { id: 'b56', title: 'Padmaavat', category: 'bollywood', year: 2018, clue: 'Ghoomar spinning dance, grand desert fort' },

  // HOLLYWOOD (44 iconic movies)
  { id: 'h01', title: 'Titanic', category: 'hollywood', year: 1997, clue: 'Standing at ship bow with arms wide, iceberg' },
  { id: 'h02', title: 'Jurassic Park', category: 'hollywood', year: 1993, clue: 'Rippling water cup, giant T-Rex stomping' },
  { id: 'h03', title: 'Home Alone', category: 'hollywood', year: 1990, clue: 'Hands on cheeks screaming, paint can trap' },
  { id: 'h04', title: 'Harry Potter', category: 'hollywood', year: 2001, clue: 'Lightning scar on forehead, waving magic wand' },
  { id: 'h05', title: 'The Matrix', category: 'hollywood', year: 1999, clue: 'Leaning way back dodging slow-motion bullets' },
  { id: 'h06', title: 'Inception', category: 'hollywood', year: 2010, clue: 'Spinning tiny top on table, dream within dream' },
  { id: 'h07', title: 'Avatar', category: 'hollywood', year: 2009, clue: 'Tall blue alien flying on giant winged creature' },
  { id: 'h08', title: 'Forrest Gump', category: 'hollywood', year: 1994, clue: 'Box of chocolates on park bench, running fast' },
  { id: 'h09', title: 'Spider Man', category: 'hollywood', year: 2002, clue: 'Shooting webs from wrists, swinging skyscrapers' },
  { id: 'h10', title: 'The Dark Knight', category: 'hollywood', year: 2008, clue: 'Bat cape, deep voice, clown card trick' },
  { id: 'h11', title: 'Pirates of the Caribbean', category: 'hollywood', year: 2003, clue: 'Wobbly pirate walk, compass, sword fight' },
  { id: 'h12', title: 'The Avengers', category: 'hollywood', year: 2012, clue: 'Throwing shield, swinging hammer, finger snap' },
  { id: 'h13', title: 'Interstellar', category: 'hollywood', year: 2014, clue: 'Floating in space, pushing books behind shelf' },
  { id: 'h14', title: 'Top Gun', category: 'hollywood', year: 1986, clue: 'Aviator sunglasses, fighter jet cockpit, high five' },
  { id: 'h15', title: 'Jaws', category: 'hollywood', year: 1975, clue: 'Shark fin hand above head, swimming fast' },
  { id: 'h16', title: 'Mission Impossible', category: 'hollywood', year: 1996, clue: 'Hanging horizontally from ceiling wire' },
  { id: 'h17', title: 'The Godfather', category: 'hollywood', year: 1972, clue: 'Petting a cat in armchair, kissing ring' },
  { id: 'h18', title: 'Star Wars', category: 'hollywood', year: 1977, clue: 'Glowing lightsaber duel, heavy breathing mask' },
  { id: 'h19', title: 'Indiana Jones', category: 'hollywood', year: 1981, clue: 'Cracking a whip, running from giant boulder' },
  { id: 'h20', title: 'Back to the Future', category: 'hollywood', year: 1985, clue: 'Skateboard, checking watch, gull-wing car door' },
  { id: 'h21', title: 'Rocky', category: 'hollywood', year: 1976, clue: 'Boxing shadow punches, jumping arms up on stairs' },
  { id: 'h22', title: 'Ghostbusters', category: 'hollywood', year: 1984, clue: 'Backpack proton beam catching floating ghost' },
  { id: 'h23', title: 'Life of Pi', category: 'hollywood', year: 2012, clue: 'Small lifeboat on ocean with a Bengal tiger' },
  { id: 'h24', title: 'Slumdog Millionaire', category: 'hollywood', year: 2008, clue: 'Quiz show hot seat, final question, Jai Ho dance' },
  { id: 'h25', title: 'La La Land', category: 'hollywood', year: 2016, clue: 'Dancing on highway cars, jazz piano, starry sky' },
  { id: 'h26', title: 'The Karate Kid', category: 'hollywood', year: 1984, clue: 'Wax on wax off, one-legged crane kick' },
  { id: 'h27', title: 'Men in Black', category: 'hollywood', year: 1997, clue: 'Putting on dark shades, flashing memory pen' },
  { id: 'h28', title: 'Gravity', category: 'hollywood', year: 2013, clue: 'Spinning weightless astronaut reaching for tether' },
  { id: 'h29', title: 'Oppenheimer', category: 'hollywood', year: 2023, clue: 'Hat, chalkboard equations, countdown test' },
  { id: 'h30', title: 'Barbie', category: 'hollywood', year: 2023, clue: 'Stepping out of heels on tiptoes, pink convertible' },
  { id: 'h31', title: 'The Wizard of Oz', category: 'hollywood', year: 1939, clue: 'Clicking red heels three times, skipping road' },
  { id: 'h32', title: 'The Sound of Music', category: 'hollywood', year: 1965, clue: 'Twirling on a mountain hilltop singing' },
  { id: 'h33', title: 'E T', category: 'hollywood', year: 1982, clue: 'Touching glowing fingertips, bicycle flying past moon' },
  { id: 'h34', title: 'The Truman Show', category: 'hollywood', year: 1998, clue: 'Sailing boat hitting painted sky wall, bowing' },
  { id: 'h35', title: 'Fast and Furious', category: 'hollywood', year: 2001, clue: 'Shifting gears furiously, street racing, "Family"' },
  { id: 'h36', title: 'James Bond Skyfall', category: 'hollywood', year: 2012, clue: 'Adjusting tuxedo cuffs, secret agent pose' },
  { id: 'h37', title: 'Mamma Mia', category: 'hollywood', year: 2008, clue: 'Greek island wedding, dancing in overalls' },
  { id: 'h38', title: 'Charlie and the Chocolate Factory', category: 'hollywood', year: 2005, clue: 'Unwrapping golden ticket, swimming chocolate river' },

  // FAMILY & KIDS (34 joyful all-ages hits)
  { id: 'k01', title: 'The Lion King', category: 'kids', year: 1994, clue: 'Holding baby cub up to the sunrise on a cliff' },
  { id: 'k02', title: 'Finding Nemo', category: 'kids', year: 2003, clue: 'Tiny fish swimming, scuba diver mask, shark' },
  { id: 'k03', title: 'Frozen', category: 'kids', year: 2013, clue: 'Shooting ice magic from hands, building snowman' },
  { id: 'k04', title: 'Toy Story', category: 'kids', year: 1995, clue: 'Freezing like a toy when someone enters, cowboy' },
  { id: 'k05', title: 'Kung Fu Panda', category: 'kids', year: 2008, clue: 'Eating dumplings with chopsticks, martial arts kick' },
  { id: 'k06', title: 'Ratatouille', category: 'kids', year: 2007, clue: 'Little mouse pulling chef hair to stir soup' },
  { id: 'k07', title: 'Shrek', category: 'kids', year: 2001, clue: 'Big green ogre ears, swamp, talking donkey' },
  { id: 'k08', title: 'Inside Out', category: 'kids', year: 2015, clue: 'Five emotions pushing control panel buttons in head' },
  { id: 'k09', title: 'Despicable Me', category: 'kids', year: 2010, clue: 'Stealing the moon, tiny giggling yellow minions' },
  { id: 'k10', title: 'Aladdin', category: 'kids', year: 1992, clue: 'Rubbing a magic lamp, flying on a carpet' },
  { id: 'k11', title: 'The Jungle Book', category: 'kids', year: 1967, clue: 'Bear scratching back on tree, swinging vines' },
  { id: 'k12', title: 'Coco', category: 'kids', year: 2017, clue: 'Strumming white guitar, marigold bridge, dancing' },
  { id: 'k13', title: 'Zootopia', category: 'kids', year: 2016, clue: 'Bunny police officer, super slow-motion sloth' },
  { id: 'k14', title: 'Up', category: 'kids', year: 2009, clue: 'House floating away with thousands of balloons' },
  { id: 'k15', title: 'Wall E', category: 'kids', year: 2008, clue: 'Tiny boxy robot compacting trash, holding green plant' },
  { id: 'k16', title: 'How to Train Your Dragon', category: 'kids', year: 2010, clue: 'Holding out hand gently to pet a flying dragon' },
  { id: 'k17', title: 'Moana', category: 'kids', year: 2016, clue: 'Paddling wooden canoe, ocean wave waving hello' },
  { id: 'k18', title: 'Encanto', category: 'kids', year: 2021, clue: 'Glowing magic house doors, blooming flowers' },
  { id: 'k19', title: 'Cars', category: 'kids', year: 2006, clue: 'Zooming racecar saying Ka-chow, pit stop tires' },
  { id: 'k20', title: 'The Incredibles', category: 'kids', year: 2004, clue: 'Stretching long arms, super-speed running family' },
  { id: 'k21', title: 'Monsters Inc', category: 'kids', year: 2001, clue: 'Stepping through closet doors, funny roar, giggling' },
  { id: 'k22', title: 'Paddington', category: 'kids', year: 2014, clue: 'Bear in red hat eating marmalade sandwich' },
  { id: 'k23', title: 'Beauty and the Beast', category: 'kids', year: 1991, clue: 'Enchanted rose in glass jar, ballroom waltz' },
  { id: 'k24', title: 'Cinderella', category: 'kids', year: 1950, clue: 'Clock strikes midnight, dropping glass slipper' },
  { id: 'k25', title: 'Taare Zameen Par', category: 'kids', year: 2007, clue: 'Floating letters, painting colorful canvas, art teacher' },
  { id: 'k26', title: 'Koi Mil Gaya', category: 'kids', year: 2003, clue: 'Friendly blue alien soaking in sunshine, basketball' },
  { id: 'k27', title: 'Makdee', category: 'kids', year: 2002, clue: 'Twin sisters, spooky old mansion, clucking hen' },
  { id: 'k28', title: 'Chillar Party', category: 'kids', year: 2011, clue: 'Neighborhood kids marching to save their pet dog' },
  { id: 'k29', title: 'Ice Age', category: 'kids', year: 2002, clue: 'Squirrel chasing an acorn, cracking glacier' },
  { id: 'k30', title: 'Madagascar', category: 'kids', year: 2005, clue: 'Zoo animals dancing on a tropical beach, penguins' },
  { id: 'k31', title: 'Minions', category: 'kids', year: 2015, clue: 'Goggles, overalls, shouting "Banana!"' },
  { id: 'k32', title: 'Tangled', category: 'kids', year: 2010, clue: 'Super long golden hair, glowing floating lanterns' },
  { id: 'k33', title: 'Brave', category: 'kids', year: 2012, clue: 'Curly red hair, shooting bow and arrow bullseye' },
  { id: 'k34', title: 'Night at the Museum', category: 'kids', year: 2006, clue: 'Flashlight guard as statues and dinosaur come alive' },
];

export function buildMovieHint(title: string, category: string, year: number): MovieHint {
  const words = title
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const letterPattern = words
    .map((word) => word.replace(/[A-Za-z0-9]/g, '■'))
    .join('   ');
  return {
    category,
    wordCount: words.length,
    letterPattern,
    year,
  };
}

export function drawRandomMovie(
  packs: CharadesPack[],
  usedIds: string[],
): { movie: MovieItem; resetUsed: boolean } {
  const activePacks: CharadesPack[] =
    packs.length > 0 ? packs : ['bollywood', 'hollywood', 'kids'];
  const pool = MOVIE_CATALOG.filter((m) => activePacks.includes(m.category));
  const usedSet = new Set(usedIds);
  const available = pool.filter((m) => !usedSet.has(m.id));
  if (available.length > 0) {
    const movie = available[Math.floor(Math.random() * available.length)];
    return { movie, resetUsed: false };
  }
  const fallbackPool = pool.length > 0 ? pool : MOVIE_CATALOG;
  const movie = fallbackPool[Math.floor(Math.random() * fallbackPool.length)];
  return { movie, resetUsed: true };
}
