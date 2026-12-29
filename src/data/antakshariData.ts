export interface LetterEntry {
  letter: string;
  hindi: string;
  hints: string[];
}

export const SINGABLE_LETTERS: LetterEntry[] = [
  {
    letter: 'A',
    hindi: 'अ / आ',
    hints: ['Ajeeb Dastan Hai Yeh', 'Aankhon Ki Gustakhiyan', 'All You Need Is Love'],
  },
  {
    letter: 'B',
    hindi: 'ब / भ',
    hints: ['Badtameez Dil', 'Baharo Phool Barsao', 'Bohemian Rhapsody'],
  },
  {
    letter: 'C',
    hindi: 'च / छ',
    hints: ['Chura Liya Hai Tumne', 'Chaiyya Chaiyya', 'Counting Stars'],
  },
  {
    letter: 'D',
    hindi: 'द / ध',
    hints: ['Dil Chahta Hai', 'Dilwale Dulhania Le Jayenge', 'Dancing Queen'],
  },
  {
    letter: 'E',
    hindi: 'ए',
    hints: ['Ek Ladki Ko Dekha To', 'Ek Do Teen', 'Every Breath You Take'],
  },
  {
    letter: 'G',
    hindi: 'ग / घ',
    hints: ['Gulabi Aankhen', 'Gallan Goodiyaan', 'Good Vibrations'],
  },
  {
    letter: 'H',
    hindi: 'ह',
    hints: ['Hawa Hawai', 'Humma Humma', 'Here Comes The Sun'],
  },
  {
    letter: 'I',
    hindi: 'इ / ई',
    hints: ['Ilahi (YJHD)', 'Iktara', 'I Want It That Way'],
  },
  {
    letter: 'J',
    hindi: 'ज / झ',
    hints: ['Jab Koi Baat Bigad Jaye', 'Jaane Tu Ya Jaane Na', 'Jingle Bell Rock'],
  },
  {
    letter: 'K',
    hindi: 'क / ख',
    hints: ['Kal Ho Naa Ho', 'Kajra Re', 'Kesariya'],
  },
  {
    letter: 'L',
    hindi: 'ल',
    hints: ['Lag Ja Gale', 'London Thumakda', 'Let It Go'],
  },
  {
    letter: 'M',
    hindi: 'म',
    hints: ['Mere Sapno Ki Rani', 'Mitwa', 'Mamma Mia'],
  },
  {
    letter: 'N',
    hindi: 'न',
    hints: ['Neele Neele Ambar Par', 'Nagada Sang Dhol', 'Nadaan Parinde'],
  },
  {
    letter: 'O',
    hindi: 'ओ',
    hints: ['O Mere Dil Ke Chain', 'Om Shanti Om', 'O Haseena Zulfonwali'],
  },
  {
    letter: 'P',
    hindi: 'प / फ',
    hints: ['Pehla Nasha', 'Pyar Hua Ikrar Hua', 'Perfect (Ed Sheeran)'],
  },
  {
    letter: 'R',
    hindi: 'र',
    hints: ['Roop Tera Mastana', 'Raabta', 'Rolling in the Deep'],
  },
  {
    letter: 'S',
    hindi: 'स / श',
    hints: ['Senorita (ZNMD)', 'Suraj Hua Maddham', 'Sweet Caroline'],
  },
  {
    letter: 'T',
    hindi: 'त / ट',
    hints: ['Tujhe Dekha To Yeh Jaana Sanam', 'Tum Hi Ho', 'Take Me Home, Country Roads'],
  },
  {
    letter: 'U',
    hindi: 'उ',
    hints: ['Uden Jab Jab Zulfein Teri', 'Urvashi Urvashi', 'Uptown Funk'],
  },
  {
    letter: 'V',
    hindi: 'व',
    hints: ['Vande Mataram', 'Ve Maahi', 'Viva La Vida'],
  },
  {
    letter: 'W',
    hindi: 'व',
    hints: ['Woh Shaam Kuch Ajeeb Thi', 'Waka Waka', 'Wonderful Tonight'],
  },
  {
    letter: 'Y',
    hindi: 'य',
    hints: ['Yeh Dosti Hum Nahi Todenge', 'Yeh Shaam Mastani', 'Yellow (Coldplay)'],
  },
];

export const LETTER_MAP: Record<string, LetterEntry> = Object.fromEntries(
  SINGABLE_LETTERS.map((entry) => [entry.letter, entry]),
);

export const ANTAKSHARI_THEMES: string[] = [
  '',
  'Road Trip & Travel Songs',
  '90s Bollywood Classics',
  'Rain & Monsoon Melodies',
  'Happy & Celebration Anthems',
  'Evergreen Retro Gold',
  'Kids & Sing-Along Favorites',
  'Romantic Duets',
];

export function pickRandomLetter(exclude?: string): string {
  const pool = SINGABLE_LETTERS.filter((item) => item.letter !== exclude);
  const chosen = pool[Math.floor(Math.random() * pool.length)];
  return chosen ? chosen.letter : 'M';
}

export function getLetterEntry(letter: string): LetterEntry {
  const upper = (letter || 'M').toUpperCase();
  return (
    LETTER_MAP[upper] || {
      letter: upper,
      hindi: '',
      hints: ['Sing any favorite melody starting with ' + upper + '!'],
    }
  );
}

/**
 * Extracts the last singable A-Z letter from a typed song line or title.
 * Falls back to the last alphabetic letter if not in SINGABLE_LETTERS.
 */
export function extractLastSingableLetter(text: string): string | null {
  const cleaned = text.toUpperCase().replace(/[^A-Z]/g, '');
  if (!cleaned) return null;
  for (let i = cleaned.length - 1; i >= 0; i -= 1) {
    if (LETTER_MAP[cleaned[i]]) {
      return cleaned[i];
    }
  }
  return cleaned[cleaned.length - 1] || null;
}
