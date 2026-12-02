/** Curated word relations. Each relation is applied consistently within a set. Level ≈ vocabulary difficulty. */
export interface Relation {
  name: string;
  phrase: string; // "A is a young B"
  level: number;
  pairs: [string, string][];
}

export const RELATIONS: Relation[] = [
  {
    name: "young", phrase: "is the young of", level: 1,
    pairs: [["puppy", "dog"], ["kitten", "cat"], ["calf", "cow"], ["foal", "horse"], ["cub", "lion"], ["lamb", "sheep"], ["kid", "goat"], ["fawn", "deer"], ["joey", "kangaroo"], ["tadpole", "frog"], ["cygnet", "swan"], ["eaglet", "eagle"], ["leveret", "hare"], ["piglet", "pig"], ["duckling", "duck"], ["gosling", "goose"], ["elver", "eel"], ["kit", "fox"]],
  },
  {
    name: "worker-tool", phrase: "works with a", level: 1,
    pairs: [["carpenter", "saw"], ["surgeon", "scalpel"], ["painter", "brush"], ["tailor", "needle"], ["farmer", "plough"], ["astronomer", "telescope"], ["blacksmith", "anvil"], ["barber", "razor"], ["sculptor", "chisel"], ["fisherman", "net"], ["writer", "pen"], ["photographer", "camera"], ["gardener", "trowel"], ["plumber", "wrench"], ["archer", "bow"], ["miner", "pickaxe"], ["chemist", "beaker"], ["navigator", "compass"]],
  },
  {
    name: "part-whole", phrase: "is part of a", level: 2,
    pairs: [["petal", "flower"], ["page", "book"], ["wheel", "car"], ["key", "keyboard"], ["chapter", "novel"], ["branch", "tree"], ["verse", "poem"], ["finger", "hand"], ["brick", "wall"], ["string", "violin"], ["lens", "camera"], ["scale", "fish"], ["feather", "bird"], ["rung", "ladder"], ["blade", "fan"], ["spoke", "wheel"], ["pixel", "image"], ["note", "melody"], ["tooth", "comb"], ["act", "play"]],
  },
  {
    name: "group", phrase: "is a group of", level: 2,
    pairs: [["flock", "sheep"], ["pride", "lions"], ["swarm", "bees"], ["pack", "wolves"], ["school", "fish"], ["herd", "cattle"], ["fleet", "ships"], ["bouquet", "flowers"], ["choir", "singers"], ["galaxy", "stars"], ["archipelago", "islands"], ["colony", "ants"], ["troupe", "actors"], ["library", "books"], ["constellation", "stars"], ["murder", "crows"], ["anthology", "poems"], ["orchestra", "musicians"]],
  },
  {
    name: "product", phrase: "produces", level: 2,
    pairs: [["bee", "honey"], ["cow", "milk"], ["silkworm", "silk"], ["oyster", "pearl"], ["spider", "web"], ["author", "book"], ["composer", "symphony"], ["baker", "bread"], ["potter", "vase"], ["architect", "blueprint"], ["poet", "verse"], ["cartographer", "map"], ["vintner", "wine"], ["brewer", "beer"], ["weaver", "cloth"], ["sculptor", "statue"], ["volcano", "lava"], ["tree", "sap"]],
  },
  {
    name: "habitat", phrase: "lives in a", level: 1,
    pairs: [["bee", "hive"], ["bird", "nest"], ["horse", "stable"], ["dog", "kennel"], ["rabbit", "burrow"], ["spider", "web"], ["pig", "sty"], ["fox", "den"], ["eagle", "eyrie"], ["monk", "monastery"], ["nun", "convent"], ["beaver", "lodge"], ["bat", "cave"], ["ant", "anthill"], ["fish", "aquarium"], ["hen", "coop"], ["eskimo", "igloo"], ["lion", "den"]],
  },
  {
    name: "degree", phrase: "is an extreme form of", level: 3,
    pairs: [["furious", "angry"], ["ecstatic", "happy"], ["freezing", "cold"], ["exhausted", "tired"], ["starving", "hungry"], ["terrified", "scared"], ["deafening", "loud"], ["ancient", "old"], ["minuscule", "small"], ["gigantic", "big"], ["scorching", "hot"], ["brilliant", "bright"], ["destitute", "poor"], ["parched", "thirsty"], ["torrential", "rainy"], ["devastated", "sad"], ["infinitesimal", "tiny"], ["adore", "like"]],
  },
  {
    name: "cause-effect", phrase: "causes", level: 3,
    pairs: [["virus", "infection"], ["drought", "famine"], ["friction", "heat"], ["fire", "smoke"], ["earthquake", "tsunami"], ["exercise", "fatigue"], ["practice", "proficiency"], ["erosion", "canyon"], ["negligence", "accident"], ["inflation", "hardship"], ["vaccination", "immunity"], ["deforestation", "erosion"], ["insomnia", "drowsiness"], ["rain", "flood"], ["study", "knowledge"], ["joke", "laughter"]],
  },
  {
    name: "measure", phrase: "is measured with a", level: 2,
    pairs: [["temperature", "thermometer"], ["pressure", "barometer"], ["time", "clock"], ["weight", "scale"], ["earthquake", "seismograph"], ["current", "ammeter"], ["speed", "speedometer"], ["humidity", "hygrometer"], ["angle", "protractor"], ["distance", "odometer"], ["voltage", "voltmeter"], ["altitude", "altimeter"], ["length", "ruler"], ["radiation", "dosimeter"]],
  },
  {
    name: "study", phrase: "is the study of", level: 4,
    pairs: [["botany", "plants"], ["ornithology", "birds"], ["entomology", "insects"], ["seismology", "earthquakes"], ["cardiology", "heart"], ["etymology", "words"], ["astronomy", "stars"], ["geology", "rocks"], ["ichthyology", "fish"], ["mycology", "fungi"], ["oncology", "tumours"], ["numismatics", "coins"], ["philately", "stamps"], ["cartography", "maps"], ["herpetology", "reptiles"], ["paleontology", "fossils"], ["meteorology", "weather"], ["dermatology", "skin"]],
  },
  {
    name: "fear", phrase: "is a fear of", level: 5,
    pairs: [["acrophobia", "heights"], ["hydrophobia", "water"], ["claustrophobia", "enclosed spaces"], ["arachnophobia", "spiders"], ["agoraphobia", "open spaces"], ["nyctophobia", "darkness"], ["glossophobia", "public speaking"], ["aerophobia", "flying"], ["cynophobia", "dogs"], ["xenophobia", "strangers"], ["pyrophobia", "fire"], ["ophidiophobia", "snakes"], ["astraphobia", "lightning"], ["trypanophobia", "needles"]],
  },
  {
    name: "currency", phrase: "is the currency of", level: 4,
    pairs: [["yen", "Japan"], ["rupee", "India"], ["peso", "Mexico"], ["won", "Korea"], ["baht", "Thailand"], ["real", "Brazil"], ["rand", "South Africa"], ["krona", "Sweden"], ["ruble", "Russia"], ["dirham", "Morocco"], ["zloty", "Poland"], ["forint", "Hungary"], ["lira", "Turkey"], ["dong", "Vietnam"]],
  },
];

/** Synonym/antonym sets for vocabulary items: [word, synonym, antonym, level] */
export const VOCAB: [string, string, string, number][] = [
  ["abundant", "plentiful", "scarce", 1], ["brave", "courageous", "cowardly", 1], ["rapid", "swift", "sluggish", 1], ["ancient", "antique", "modern", 1],
  ["vacant", "empty", "occupied", 1], ["fragile", "delicate", "sturdy", 1], ["generous", "charitable", "stingy", 1], ["humble", "modest", "arrogant", 1],
  ["candid", "frank", "evasive", 2], ["diligent", "industrious", "lazy", 2], ["obscure", "vague", "evident", 2], ["benevolent", "kind", "malicious", 2],
  ["tranquil", "serene", "turbulent", 2], ["frugal", "thrifty", "extravagant", 2], ["lucid", "clear", "confusing", 2], ["prudent", "cautious", "reckless", 2],
  ["meticulous", "thorough", "careless", 3], ["ephemeral", "transient", "permanent", 3], ["gregarious", "sociable", "reclusive", 3], ["laconic", "terse", "verbose", 3],
  ["candour", "openness", "deceit", 3], ["ameliorate", "improve", "worsen", 3], ["mitigate", "alleviate", "aggravate", 3], ["placid", "calm", "agitated", 3],
  ["obstinate", "stubborn", "compliant", 3], ["copious", "ample", "meagre", 3], ["austere", "severe", "lavish", 3], ["zealous", "fervent", "apathetic", 3],
  ["pragmatic", "practical", "idealistic", 4], ["recalcitrant", "defiant", "docile", 4], ["ubiquitous", "omnipresent", "rare", 4], ["esoteric", "arcane", "mainstream", 4],
  ["sagacious", "wise", "foolish", 4], ["loquacious", "talkative", "taciturn", 4], ["venerate", "revere", "despise", 4], ["capricious", "fickle", "steadfast", 4],
  ["obsequious", "servile", "assertive", 4], ["insipid", "bland", "flavourful", 4], ["magnanimous", "forgiving", "petty", 4], ["exacerbate", "intensify", "relieve", 4],
  ["perfidious", "treacherous", "loyal", 5], ["pusillanimous", "timid", "valiant", 5], ["sycophantic", "fawning", "critical", 5], ["equanimity", "composure", "agitation", 5],
  ["obfuscate", "obscure", "clarify", 5], ["parsimonious", "miserly", "lavish", 5], ["truculent", "belligerent", "amiable", 5], ["insouciant", "carefree", "anxious", 5],
  ["inveterate", "habitual", "occasional", 5], ["perspicacious", "perceptive", "obtuse", 5], ["recondite", "abstruse", "accessible", 5], ["vituperative", "abusive", "laudatory", 5],
  ["tenacious", "persistent", "yielding", 3], ["affable", "friendly", "surly", 3], ["arduous", "strenuous", "effortless", 3], ["mundane", "ordinary", "extraordinary", 2],
  ["cogent", "convincing", "unpersuasive", 4], ["fastidious", "particular", "slovenly", 4], ["garrulous", "chatty", "reticent", 5], ["impecunious", "penniless", "wealthy", 5],
];

/** Category sets for odd-one-out: 5+ members each. */
export const CLASSES: { name: string; level: number; members: string[] }[] = [
  { name: "planets", level: 1, members: ["Mercury", "Venus", "Mars", "Jupiter", "Saturn", "Neptune", "Uranus"] },
  { name: "musical instruments", level: 1, members: ["violin", "flute", "trumpet", "cello", "harp", "oboe", "sitar", "drum"] },
  { name: "metals", level: 2, members: ["copper", "iron", "zinc", "nickel", "tin", "silver", "cobalt"] },
  { name: "mammals", level: 2, members: ["whale", "bat", "dolphin", "otter", "mole", "seal", "walrus"] },
  { name: "units of length", level: 2, members: ["metre", "furlong", "mile", "yard", "inch", "league", "fathom"] },
  { name: "units of mass", level: 2, members: ["gram", "tonne", "ounce", "pound", "carat", "stone"] },
  { name: "noble gases", level: 4, members: ["neon", "argon", "krypton", "xenon", "radon", "helium"] },
  { name: "prime numbers", level: 3, members: ["17", "23", "29", "31", "37", "41", "43"] },
  { name: "bones", level: 3, members: ["femur", "tibia", "ulna", "radius", "fibula", "humerus", "patella"] },
  { name: "geometric solids", level: 3, members: ["cube", "sphere", "cone", "prism", "pyramid", "cylinder"] },
  { name: "rivers", level: 3, members: ["Nile", "Amazon", "Ganges", "Danube", "Mekong", "Volga", "Thames"] },
  { name: "literary forms", level: 4, members: ["sonnet", "haiku", "limerick", "ode", "ballad", "elegy"] },
  { name: "punctuation marks", level: 3, members: ["comma", "colon", "semicolon", "hyphen", "apostrophe", "period"] },
  { name: "gemstones", level: 3, members: ["ruby", "emerald", "sapphire", "topaz", "opal", "garnet"] },
  { name: "deserts", level: 4, members: ["Sahara", "Gobi", "Kalahari", "Atacama", "Thar", "Mojave"] },
  { name: "programming languages", level: 3, members: ["Python", "Java", "Rust", "Kotlin", "Haskell", "Ruby"] },
  { name: "organs", level: 2, members: ["liver", "kidney", "lung", "heart", "spleen", "pancreas"] },
  { name: "trees", level: 2, members: ["oak", "maple", "cedar", "birch", "willow", "teak", "pine"] },
  { name: "cloud types", level: 5, members: ["cirrus", "cumulus", "stratus", "nimbus", "altostratus"] },
  { name: "words meaning 'happy'", level: 4, members: ["jubilant", "elated", "euphoric", "cheerful", "buoyant", "jovial"] },
  { name: "words meaning 'sad'", level: 4, members: ["morose", "doleful", "melancholy", "sombre", "forlorn", "dejected"] },
  { name: "words meaning 'brief'", level: 5, members: ["fleeting", "momentary", "transient", "evanescent", "ephemeral"] },
];
