import { randomInt } from "node:crypto";

/** Default word list. Kept on the server so clients never receive it. */
export const DEFAULT_WORDS: readonly string[] = [
  // Animals
  "cat", "dog", "fish", "bird", "horse", "cow", "pig", "sheep", "goat", "duck",
  "rabbit", "mouse", "lion", "tiger", "elephant", "giraffe", "zebra", "monkey", "bear", "panda",
  "kangaroo", "penguin", "owl", "eagle", "parrot", "snake", "frog", "turtle", "crocodile", "shark",
  "whale", "dolphin", "octopus", "crab", "jellyfish", "snail", "spider", "bee", "butterfly", "ant",
  "camel", "peacock", "squirrel", "bat", "hedgehog", "flamingo", "dinosaur", "unicorn", "dragon", "mosquito",
  // Food and drink
  "apple", "banana", "mango", "grapes", "watermelon", "pineapple", "strawberry", "cherry", "lemon", "coconut",
  "carrot", "potato", "onion", "tomato", "corn", "mushroom", "pizza", "burger", "sandwich", "hot dog",
  "french fries", "noodles", "rice", "bread", "cheese", "egg", "cake", "cookie", "donut", "ice cream",
  "chocolate", "popcorn", "biryani", "dosa", "samosa", "tea", "coffee", "milkshake", "lollipop", "pancake",
  // Household objects
  "chair", "table", "bed", "sofa", "lamp", "door", "window", "clock", "mirror", "pillow",
  "blanket", "toothbrush", "comb", "towel", "bucket", "broom", "key", "lock", "candle", "umbrella",
  "scissors", "spoon", "fork", "knife", "plate", "cup", "kettle", "fridge", "television", "fan",
  "remote", "ladder", "basket", "bottle", "teapot", "vase", "curtain", "staircase", "doorbell", "mailbox",
  // School and tech
  "book", "pencil", "eraser", "ruler", "backpack", "calculator", "laptop", "keyboard", "computer mouse", "phone",
  "headphones", "camera", "printer", "robot", "battery", "light bulb", "magnet", "microscope", "telescope", "globe",
  "rocket", "satellite", "wifi", "charger", "joystick", "calendar", "envelope", "paperclip", "stapler", "whiteboard",
  // Clothing and accessories
  "hat", "cap", "shirt", "jeans", "dress", "sock", "shoe", "boot", "glove", "scarf",
  "tie", "belt", "glasses", "sunglasses", "watch", "ring", "necklace", "crown", "wallet", "handbag",
  // Places and buildings
  "house", "school", "hospital", "castle", "lighthouse", "bridge", "tower", "temple", "tent", "igloo",
  "pyramid", "windmill", "volcano", "island", "beach", "desert", "forest", "mountain", "waterfall", "cave",
  "playground", "library", "airport", "zoo", "farm", "stadium", "museum", "railway station", "garden", "swimming pool",
  // Transport
  "car", "bus", "train", "bicycle", "motorcycle", "truck", "airplane", "helicopter", "boat", "ship",
  "submarine", "skateboard", "scooter", "tractor", "ambulance", "fire truck", "taxi", "auto rickshaw", "hot air balloon", "parachute",
  // Nature and weather
  "sun", "moon", "star", "cloud", "rain", "rainbow", "snowman", "lightning", "tornado", "tree",
  "flower", "rose", "sunflower", "cactus", "leaf", "grass", "river", "ocean", "wave", "fire",
  // Sports and games
  "football", "cricket bat", "tennis", "basketball", "badminton", "chess", "dice", "kite", "yo-yo", "trophy",
  "medal", "goal", "swing", "slide", "balloon", "puzzle", "boxing gloves", "bowling", "skipping rope", "frisbee",
  // Music and art
  "guitar", "piano", "drum", "violin", "flute", "trumpet", "microphone", "paintbrush", "palette", "sculpture",
  // People and actions
  "pirate", "ninja", "wizard", "astronaut", "doctor", "teacher", "chef", "police", "farmer", "clown",
  "superhero", "ghost", "zombie", "mermaid", "vampire", "king", "queen", "baby", "skeleton", "alien",
  "sleeping", "running", "swimming", "dancing", "fishing", "cooking", "reading", "singing", "laughing", "crying",
  // Miscellaneous
  "heart", "smile", "anchor", "compass", "map", "treasure", "flag", "bell", "gift", "money",
  "diamond", "sword", "shield", "bow and arrow", "hammer", "saw", "screwdriver", "tooth", "eye", "hand",
  "foot", "nose", "ear", "brain", "bone", "spiderweb", "footprint", "shadow", "snowflake", "fireworks",
];

/**
 * Picks `count` distinct random words, avoiding words already used in this
 * game. If too few unused words remain, used words become eligible again.
 */
export function pickWords(count: number, used: ReadonlySet<string>, list: readonly string[] = DEFAULT_WORDS): string[] {
  let pool = list.filter((word) => !used.has(word));
  if (pool.length < count) pool = [...list];

  // Partial Fisher–Yates shuffle: only the first `count` positions are needed.
  const words = [...pool];
  const n = Math.min(count, words.length);
  for (let i = 0; i < n; i++) {
    const j = i + randomInt(words.length - i);
    [words[i], words[j]] = [words[j]!, words[i]!];
  }
  return words.slice(0, n);
}

/**
 * Replaces every letter with "_", keeping spaces and hyphens so word boundaries
 * stay visible. Letters at `revealed` positions (hints) are shown.
 */
export function maskWord(word: string, revealed: ReadonlySet<number> = new Set()): string {
  return [...word].map((char, i) => (char === " " || char === "-" || revealed.has(i) ? char : "_")).join("");
}

/** Positions of letters (not spaces or hyphens) in a word. */
export function letterPositions(word: string): number[] {
  return [...word].flatMap((char, i) => (char === " " || char === "-" ? [] : [i]));
}

/** At most this many hints are given, so that at least half the letters stay hidden. */
export function maxHints(word: string): number {
  return Math.max(0, Math.floor((letterPositions(word).length - 1) / 2));
}
