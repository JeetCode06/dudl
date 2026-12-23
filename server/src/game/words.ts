import { randomInt } from "node:crypto";
import type { WordLevel } from "@dudl/shared";

/**
 * Built-in words by difficulty. Kept on the server so clients never receive them.
 * Easy: single objects anyone can draw. Medium: less obvious things, places and
 * actions. Hard: ideas, events and sayings that need some creativity.
 */
export const WORDS: Readonly<Record<WordLevel, readonly string[]>> = {
  easy: [
    "cat", "dog", "fish", "bird", "horse", "cow", "pig", "sheep", "duck", "rabbit",
    "mouse", "lion", "tiger", "elephant", "giraffe", "zebra", "monkey", "bear", "snake", "frog",
    "turtle", "shark", "whale", "octopus", "crab", "snail", "spider", "bee", "butterfly", "ant",
    "owl", "penguin", "apple", "banana", "grapes", "watermelon", "cherry", "lemon", "carrot", "corn",
    "mushroom", "pizza", "burger", "hot dog", "bread", "cheese", "egg", "cake", "cookie", "donut",
    "ice cream", "lollipop", "tea", "chair", "table", "bed", "lamp", "door", "window", "clock",
    "key", "candle", "umbrella", "scissors", "spoon", "fork", "knife", "cup", "fan", "ladder",
    "bottle", "pillow", "mirror", "book", "pencil", "phone", "robot", "rocket", "light bulb", "camera",
    "magnet", "globe", "hat", "cap", "shirt", "sock", "shoe", "glasses", "crown", "ring",
    "watch", "tie", "house", "school", "castle", "tent", "pyramid", "bridge", "tower", "beach",
    "island", "mountain", "car", "bus", "train", "bicycle", "truck", "airplane", "boat", "ship",
    "helicopter", "taxi", "sun", "moon", "star", "cloud", "rain", "rainbow", "snowman", "tree",
    "flower", "fire", "leaf", "grass", "cactus", "football", "dice", "kite", "balloon", "trophy",
    "guitar", "drum", "piano", "heart", "smile", "ghost", "king", "queen", "baby", "alien",
    "eye", "hand", "foot", "nose", "ear", "bone", "tooth", "money", "gift", "flag",
    "map", "sword",
  ],
  medium: [
    "goat", "panda", "kangaroo", "eagle", "parrot", "crocodile", "dolphin", "jellyfish", "camel", "peacock",
    "squirrel", "bat", "hedgehog", "flamingo", "dinosaur", "unicorn", "dragon", "mosquito", "mango", "pineapple",
    "strawberry", "coconut", "potato", "onion", "tomato", "sandwich", "french fries", "noodles", "rice", "chocolate",
    "popcorn", "biryani", "dosa", "samosa", "coffee", "milkshake", "pancake", "sofa", "blanket", "toothbrush",
    "comb", "towel", "bucket", "broom", "lock", "plate", "kettle", "fridge", "television", "remote",
    "basket", "teapot", "vase", "curtain", "staircase", "doorbell", "mailbox", "eraser", "ruler", "backpack",
    "calculator", "laptop", "keyboard", "computer mouse", "headphones", "printer", "battery", "microscope", "telescope", "satellite",
    "wifi", "charger", "joystick", "calendar", "envelope", "paperclip", "stapler", "whiteboard", "jeans", "dress",
    "boot", "glove", "scarf", "belt", "sunglasses", "necklace", "wallet", "handbag", "hospital", "lighthouse",
    "temple", "igloo", "windmill", "volcano", "desert", "forest", "waterfall", "cave", "playground", "library",
    "airport", "zoo", "farm", "stadium", "museum", "railway station", "garden", "swimming pool", "motorcycle", "submarine",
    "skateboard", "scooter", "tractor", "ambulance", "fire truck", "auto rickshaw", "hot air balloon", "parachute", "lightning", "tornado",
    "rose", "sunflower", "river", "ocean", "wave", "cricket bat", "tennis", "basketball", "badminton", "chess",
    "yo-yo", "medal", "goal", "swing", "slide", "puzzle", "boxing gloves", "bowling", "skipping rope", "frisbee",
    "violin", "flute", "trumpet", "microphone", "paintbrush", "palette", "sculpture", "pirate", "ninja", "wizard",
    "astronaut", "doctor", "teacher", "chef", "police", "farmer", "clown", "superhero", "zombie", "mermaid",
    "vampire", "skeleton", "sleeping", "running", "swimming", "dancing", "fishing", "cooking", "reading", "singing",
    "laughing", "crying", "anchor", "compass", "treasure", "bell", "diamond", "shield", "bow and arrow", "hammer",
    "saw", "screwdriver", "brain", "spiderweb", "footprint", "shadow", "snowflake", "fireworks",
  ],
  hard: [
    "black hole", "solar eclipse", "time machine", "traffic jam", "earthquake", "avalanche", "tsunami", "quicksand", "gravity", "echo",
    "evolution", "recycling", "pollution", "global warming", "constellation", "northern lights", "shooting star", "big bang", "food chain", "family tree",
    "daydream", "nightmare", "sleepwalking", "hiccup", "sneeze", "brain freeze", "jet lag", "stage fright", "sunburn", "goosebumps",
    "selfie", "password", "computer virus", "firewall", "screenshot", "dead battery", "wifi signal", "loading screen", "hashtag", "podcast",
    "autocorrect", "video call", "spam email", "captcha", "qr code", "barcode", "hacker", "emoji", "power cut", "deadline",
    "bungee jumping", "scuba diving", "rock climbing", "skydiving", "surfing", "ice skating", "sandcastle", "tug of war", "hide and seek", "musical chairs",
    "karaoke", "magic trick", "juggling", "ventriloquist", "tightrope", "sleepover", "road trip", "stargazing", "meditation", "sign language",
    "high five", "moonwalk", "photobomb", "procrastination", "multitasking", "brainstorm", "all-nighter", "group project", "exam hall", "hostel room",
    "haunted house", "treasure hunt", "crystal ball", "fortune teller", "conveyor belt", "vending machine", "escalator", "revolving door", "roller coaster", "ferris wheel",
    "merry-go-round", "hourglass", "sundial", "pendulum", "periscope", "catapult", "drawbridge", "scarecrow", "totem pole", "wind chime",
    "dreamcatcher", "labyrinth", "oasis", "mirage", "iceberg", "glacier", "geyser", "coral reef", "blueprint", "fingerprint",
    "x-ray", "dna", "chain reaction", "domino effect", "snowball fight", "pillow fight", "sugar rush", "monsoon", "rangoli", "tiffin box",
    "piece of cake", "raining cats and dogs", "elephant in the room", "break the ice", "cold feet", "couch potato", "night owl", "early bird", "bookworm", "spill the beans",
  ],
};

export const WORD_LEVELS: readonly WordLevel[] = ["easy", "medium", "hard"];

/** Every built-in word. */
export const DEFAULT_WORDS: readonly string[] = WORD_LEVELS.flatMap((level) => WORDS[level]);

const LEVEL_OF = new Map<string, WordLevel>(WORD_LEVELS.flatMap((level) => WORDS[level].map((word) => [word, level] as const)));

/** The difficulty of a built-in word, or null for a custom word. */
export function levelOf(word: string): WordLevel | null {
  return LEVEL_OF.get(word) ?? null;
}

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
