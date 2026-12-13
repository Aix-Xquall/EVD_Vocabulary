const DEFAULT_PLAYBACK_RATE = 1.0;
const DEFAULT_ENGLISH_REPEAT_COUNT = 5;
const DEFAULT_ENGLISH_VOICE = "en-US-Neural2-J";
const AVIONICS_LESSON_SOURCE = "航電整合測試.csv";
const ENGLISH_VOICE_OPTIONS = Object.freeze({
  "en-US-Neural2-J": "男聲，目前最清楚",
  "en-US-Neural2-E": "女聲，目前最清楚",
});
const ENGLISH_REPEAT_DELAY_MS = 1500;
const EXAMPLE_GROUP_DELAY_MS = 2000;
const WORD_GROUP_DELAY_MS = 2000;
const REPEAT_CURRENT_DELAY_MS = 1500;
const ANSWER_DIFFERENCE_HIGHLIGHT_THRESHOLD = 75;
const DEFAULT_WORD_VOWEL_COLOR = "#2563eb";
const DEFAULT_WORD_CONSONANT_COLOR = "#1f2937";
const DEFAULT_IPA_VOWEL_COLOR = "#2563eb";
const DEFAULT_IPA_CONSONANT_COLOR = "#1f2937";
const LEARNING_COLOR_OPTIONS = Object.freeze([
  ["黑色", "#111827"], ["深灰", "#1f2937"], ["石板灰", "#334155"], ["灰色", "#4b5563"],
  ["紅色", "#eb2424"], ["深紅", "#991b1b"], ["橙色", "#c2410c"], ["深橙", "#9a3412"],
  ["琥珀", "#b45309"], ["棕黃", "#92400e"], ["橄欖綠", "#4d7c0f"], ["深橄欖綠", "#3f6212"],
  ["綠色", "#15803d"], ["深綠", "#166534"], ["翠綠", "#047857"], ["深翠綠", "#065f46"],
  ["青綠", "#0f766e"], ["深青綠", "#115e59"], ["青色", "#0e7490"], ["深青", "#155e75"],
  ["天藍", "#0369a1"], ["深天藍", "#075985"], ["藍色", "#2563eb"], ["深藍", "#1d4ed8"],
  ["靛藍", "#4338ca"], ["深靛藍", "#3730a3"], ["紫色", "#7e22ce"], ["深紫", "#6b21a8"],
  ["洋紅", "#a21caf"], ["深洋紅", "#86198f"], ["桃紅", "#be185d"], ["玫瑰紅", "#be123c"],
]);
const LEARNING_COLOR_SETTINGS = Object.freeze({
  wordVowelColor: "單字 aeiou",
  wordConsonantColor: "單字其他字母",
  ipaVowelColor: "音標母音",
  ipaConsonantColor: "音標子音",
});
const {
  buildClozeCandidates,
  buildLessonRecallCandidates,
  buildSuggestionSegments,
  calculateSpellingSimilarity,
  describePluralAnswerRequirement,
  describeVerbAnswerRequirement,
  findClosestVocabularyMatch,
  findChineseVerbHighlightRanges,
  findLiteralHighlightRanges,
  findTargetPhraseMatches,
  findVocabularySource,
  incrementPracticeRecord,
  isCorrectClozeAnswer,
  ipaVowelHighlightSegments,
  normalizeHexColor,
  orderedWordsForPlayback,
  playbackIndex,
  repeatCountForWord,
  routeMsfcNewChapters,
  resolveChapterWordIndex,
  shouldHidePronunciation,
  vowelHighlightSegments,
} = window.EvdLearningHelpers;
const HARD_WORDS_PASSCODE_KEY = "evd-hard-words-passcode";
const HARD_WORDS_LOCAL_KEY = "evd-hard-words-local-state";
const MASTERED_WORDS_LOCAL_KEY = "evd-mastered-words-local-state";
const PRACTICE_STATS_LOCAL_KEY = "evd-practice-stats-v1";
const IMPORTANT_EXAMPLES_LOCAL_KEY = "evd-important-examples-v1";
const PRACTICE_STATS_SENTINEL_WORD = "__EVD_PRACTICE_STATS__";
const PRACTICE_STATS_SYNC_DELAY_MS = 5000;
const PRACTICE_STATS_MIN_SYNC_INTERVAL_MS = 15000;
const CLOUD_STATE_REFRESH_MIN_INTERVAL_MS = 10000;
const CLOUD_STATE_TIMEOUT_MS = 15000;
const AUTO_IMPORTANT_EXAMPLE_ATTRIBUTIONS = new Set(["原文摘錄", "改寫自"]);
const IMPORTANT_EXAMPLES_BASELINE_AT = "2026-09-04T12:45:04.376Z";
const HARD_WORD_STATUS = {
  active: "active",
  removed: "removed",
};
const MASTERY_STATUS = {
  mastered: "mastered",
  masteredActive: "mastered_active",
};

const state = {
  data: null,
  baseChapters: [],
  chapters: [],
  currentChapterIndex: 0,
  currentIndex: 0,
  chapterProgress: {},
  chapterWordPositions: {},
  readNewWordKeys: new Set(),
  familiarMsfcWordKeys: new Set(),
  hideMeaning: false,
  repeatAll: true,
  repeatCurrent: false,
  includeExamples: true,
  playbackDirection: "forward",
  playbackRate: DEFAULT_PLAYBACK_RATE,
  englishRepeatCount: DEFAULT_ENGLISH_REPEAT_COUNT,
  englishVoice: DEFAULT_ENGLISH_VOICE,
  wordVowelColor: DEFAULT_WORD_VOWEL_COLOR,
  wordConsonantColor: DEFAULT_WORD_CONSONANT_COLOR,
  ipaVowelColor: DEFAULT_IPA_VOWEL_COLOR,
  ipaConsonantColor: DEFAULT_IPA_CONSONANT_COLOR,
  playbackQueue: [],
  queueIndex: 0,
  isPaused: false,
  pausedQueueIndex: 0,
  isChapterPlayback: false,
  queueTimer: null,
  wakeLock: null,
  wantsWakeLock: false,
  mediaSessionReady: false,
  hardWordsWriteUrl: "",
  hardWordsPending: new Map(),
  masteredWordStatuses: new Map(),
  practiceStats: new Map(),
  practiceStatsView: "frequent",
  practiceStatsDirty: false,
  practiceStatsSyncTimer: null,
  practiceStatsLastSyncAt: 0,
  practiceSettingsUpdatedAt: "",
  importantExamples: new Map(),
  importantExamplesPending: new Set(),
  importantExamplesSyncing: false,
  cloudStateLastRefreshAt: 0,
  cloudStateRequest: null,
  directPlayback: null,
  practice: {
    current: null,
    attempts: 0,
    correct: 0,
    lessonStage: "",
  },
};

const elements = {
  chapterSelect: document.getElementById("chapterSelect"),
  wordListTitle: document.getElementById("wordListTitle"),
  wordList: document.getElementById("wordList"),
  examplesPanel: document.querySelector(".examples"),
  categoryText: document.getElementById("categoryText"),
  wordText: document.getElementById("wordText"),
  pronunciationText: document.getElementById("pronunciationText"),
  meaningText: document.getElementById("meaningText"),
  currentWordStats: document.getElementById("currentWordStats"),
  familiarMsfcButton: document.getElementById("familiarMsfcButton"),
  objectReference: document.getElementById("objectReference"),
  objectReferenceImage: document.getElementById("objectReferenceImage"),
  objectReferenceLink: document.getElementById("objectReferenceLink"),
  objectReferenceHelp: document.getElementById("objectReferenceHelp"),
  objectReferenceDialog: document.getElementById("objectReferenceDialog"),
  objectReferenceDialogLink: document.getElementById("objectReferenceDialogLink"),
  objectReferenceCredit: document.getElementById("objectReferenceCredit"),
  objectReferenceLicense: document.getElementById("objectReferenceLicense"),
  objectReferenceProductLink: document.getElementById("objectReferenceProductLink"),
  closeObjectReferenceDialog: document.getElementById("closeObjectReferenceDialog"),
  hardWordButton: document.getElementById("hardWordButton"),
  hardWordHelp: document.getElementById("hardWordHelp"),
  hardWordStatus: document.getElementById("hardWordStatus"),
  masteredWordToggle: document.getElementById("masteredWordToggle"),
  masteredWordStatus: document.getElementById("masteredWordStatus"),
  statisticsSummary: document.getElementById("statisticsSummary"),
  statisticsSyncStatus: document.getElementById("statisticsSyncStatus"),
  statisticsList: document.getElementById("statisticsList"),
  frequentStatsButton: document.getElementById("frequentStatsButton"),
  forgottenStatsButton: document.getElementById("forgottenStatsButton"),
  syncStatsButton: document.getElementById("syncStatsButton"),
  settingsSummary: document.getElementById("settingsSummary"),
  settingsSyncStatus: document.getElementById("settingsSyncStatus"),
  syncSettingsButton: document.getElementById("syncSettingsButton"),
  exampleOneEn: document.getElementById("exampleOneEn"),
  exampleOneZh: document.getElementById("exampleOneZh"),
  exampleOneSource: document.getElementById("exampleOneSource"),
  exampleTwoEn: document.getElementById("exampleTwoEn"),
  exampleTwoZh: document.getElementById("exampleTwoZh"),
  exampleTwoSource: document.getElementById("exampleTwoSource"),
  exampleOneImportant: document.getElementById("exampleOneImportant"),
  exampleTwoImportant: document.getElementById("exampleTwoImportant"),
  importantExamplesSyncStatus: document.getElementById("importantExamplesSyncStatus"),
  playButton: document.getElementById("playButton"),
  previousButton: document.getElementById("previousButton"),
  nextButton: document.getElementById("nextButton"),
  repeatAllToggle: document.getElementById("repeatAllToggle"),
  repeatCurrentToggle: document.getElementById("repeatCurrentToggle"),
  includeExamplesToggle: document.getElementById("includeExamplesToggle"),
  playbackDirectionInputs: document.querySelectorAll('input[name="playbackDirection"]'),
  englishVoice: document.getElementById("englishVoice"),
  playbackRate: document.getElementById("playbackRate"),
  playbackRateValue: document.getElementById("playbackRateValue"),
  exampleRepeatCount: document.getElementById("exampleRepeatCount"),
  exampleRepeatCountValue: document.getElementById("exampleRepeatCountValue"),
  wordVowelColor: document.getElementById("wordVowelColor"),
  wordConsonantColor: document.getElementById("wordConsonantColor"),
  ipaVowelColor: document.getElementById("ipaVowelColor"),
  ipaConsonantColor: document.getElementById("ipaConsonantColor"),
  colorPalette: document.getElementById("colorPalette"),
  colorPaletteTitle: document.getElementById("colorPaletteTitle"),
  colorPaletteOptions: document.getElementById("colorPaletteOptions"),
  toggleMeaningButton: document.getElementById("toggleMeaningButton"),
  audioPlayer: document.getElementById("audioPlayer"),
  practiceScore: document.getElementById("practiceScore"),
  questionMode: document.getElementById("questionMode"),
  questionText: document.getElementById("questionText"),
  questionHint: document.getElementById("questionHint"),
  clozeAnswerInput: document.getElementById("clozeAnswerInput"),
  submitAnswerButton: document.getElementById("submitAnswerButton"),
  answerFeedback: document.getElementById("answerFeedback"),
  nextQuestionButton: document.getElementById("nextQuestionButton"),
};

async function loadDailyData() {
  const candidates = [
    "data/latest.json",
    "../output/data/latest.json",
    "output/data/latest.json",
  ];

  for (const path of candidates) {
    try {
      const response = await fetch(path, { cache: "no-store" });
      if (response.ok) {
        return response.json();
      }
    } catch (error) {
      // Try the next location. This lets the page work from /web or /output.
    }
  }
  throw new Error("Cannot load latest vocabulary data.");
}

function normalizeData(data) {
  if (Array.isArray(data.chapters) && data.chapters.length > 0) {
    return sortHardWordsFirst(data.chapters);
  }
  return sortHardWordsFirst([
    {
      id: "daily",
      title: "Daily",
      word_count: data.words?.length || 0,
      words: data.words || [],
    },
  ]);
}

function sortHardWordsFirst(chapters) {
  return [...chapters].sort((first, second) => (
    Number(Boolean(second.is_hard_words)) - Number(Boolean(first.is_hard_words))
  ));
}

const MSFC_NEW_CHAPTER_ID = "msfc-new-words";
const OBJECT_PRODUCT_REFERENCES = Object.freeze({
  "knitted wire mesh gasket": {
    url: "https://shielding-solutions.com/product/knitted-wire-mesh-gaskets/",
    label: "查看同類墊片實物",
  },
  "piano hinge": {
    url: "https://twcn.rs-online.com/web/p/hinges/3289666",
    label: "查看同類鉸鏈實物",
  },
});

function commonsPhoto(filename, author, license) {
  const file = encodeURIComponent(filename.replaceAll(" ", "_"));
  const match = /^CC (BY(?:-SA)?) (\d\.\d)$/.exec(license);
  const licenseUrl = match
    ? `https://creativecommons.org/licenses/${match[1].toLowerCase()}/${match[2]}/`
    : (license === "CC0"
      ? "https://creativecommons.org/publicdomain/zero/1.0/"
      : "https://creativecommons.org/publicdomain/mark/1.0/");
  return Object.freeze({
    image: `https://commons.wikimedia.org/wiki/Special:Redirect/file/${file}?width=320`,
    source: `https://commons.wikimedia.org/wiki/File:${file}`,
    author,
    license,
    licenseUrl,
  });
}

const OBJECT_PHOTOS = Object.freeze({
  vehicle: commonsPhoto("STS-133 Space Shuttle Discovery after undocking 3 (cropped).jpg", "NASA", "Public domain"),
  pipe: commonsPhoto("Cast-iron plumbing pipe.jpg", "Joe Mabel", "CC BY-SA 3.0"),
  chassis: commonsPhoto("Chassis of Vacuum Tube Radio.JPG", "TeWeBs", "CC BY-SA 4.0"),
  breaker: commonsPhoto("Circuit breaker 2 pole on DIN rail.JPG", "Kae", "CC BY-SA 3.0"),
  meter: commonsPhoto("Microohmmeter.jpg", "FearChild", "Public domain"),
  terminal: commonsPhoto("Solder lug terminals.jpg", "しまでん", "CC BY-SA 3.0"),
  panel: commonsPhoto("Gemini XII Mission Image - Spacecraft Skin - DPLA - 2caddf6928aff93ecd0e7d10e0ae129b.jpg", "NASA", "Public domain"),
  antenna: commonsPhoto("Collinear folded dipole antenna array.jpg", "Milonica / Chetvorno", "CC BY-SA 3.0"),
  bolt: commonsPhoto("Bolt, Plain washer and Spring lock washer.jpg", "andersen_mrjh", "CC BY-SA 2.0"),
  flange: commonsPhoto("Pump flanges from New Pump House.jpg", "VTDoubleE", "CC BY 4.0"),
  nut: commonsPhoto("Spring Nut.jpg", "Bob Blaylock", "CC BY-SA 4.0"),
  screw: commonsPhoto("Selftap.jpg", "在原ヶ谷戸", "CC BY-SA 3.0"),
  washer: commonsPhoto("Many washers of different sizes.png", "Taylor 49", "CC BY-SA 4.0"),
  "star-washer": commonsPhoto("1990s external tooth lock washers stored on a machine bolt.jpg", "R. Henrik Nilsson", "CC BY 4.0"),
  "conical-washer": commonsPhoto("Belleville washer with rubber back.tif", "Susan Wright", "Public domain"),
  "spring-washer": commonsPhoto("Grower01.jpg", "Tiesse / Xoristzatziki", "Public domain"),
  "split-washer": commonsPhoto("Grower01.jpg", "Tiesse / Xoristzatziki", "Public domain"),
  rivet: commonsPhoto("A stack of blind rivets 2017.jpg", "Fructibus", "CC0"),
  strap: commonsPhoto("Tekapo A Power Station - Bonding Strap on light fixture.jpg", "David Palmer", "CC BY-SA 4.0"),
  mesh: commonsPhoto("2008-08-28 Metal mesh.jpg", "Ildar Sagdejev", "CC BY-SA 4.0"),
  brush: commonsPhoto("Fileboerste.jpg", "Hans Christophersen", "Public domain"),
  gasket: commonsPhoto("Asian Sealing Product - Industrial Gasket.png", "Asian sealing product", "CC BY-SA 4.0"),
  cover: commonsPhoto("Expansion Slot Blanking plate.jpg", "tony_duell", "CC BY 2.0"),
  connector: commonsPhoto("38999 connector nickel-teflon.jpg", "Abaillieul", "CC BY-SA 3.0"),
  tube: commonsPhoto("Plastic tubing.jpg", "Paul Goyette", "CC BY-SA 2.0"),
  rotary: commonsPhoto("Exxelia-slip-ring.jpg", "Exxelia Groupe", "CC BY-SA 4.0"),
  "slip-ring": commonsPhoto("Exxelia-slip-ring.jpg", "Exxelia Groupe", "CC BY-SA 4.0"),
  "shock-mount": commonsPhoto("Vibration isolator (1).JPG", "S.J. de Waard", "CC BY 2.5"),
  strip: commonsPhoto("Radio antenna mast bonding strips.JPG", "Chetvorno", "CC0"),
  blanket: commonsPhoto("Huygens thermal multilayer insulation.jpg", "ESA / NASA", "Public domain"),
  honeycomb: commonsPhoto("HONEYCOMB PANEL ON HONEYCOMB SIDE - NARA - 17419922.jpg", "U.S. National Archives", "Public domain"),
  rack: commonsPhoto("EFTA00002522 - Cluttered server rack filled with colorful cables and networking equipment.jpg", "FBI", "Public domain"),
  bracket: commonsPhoto("23 0053504 Convair Negative Image - Mounting bracket test setup - bracket closeup 05-06-1964 (53919064215).jpg", "San Diego Air & Space Museum", "Public domain"),
  "test-lead": commonsPhoto("Mastech test leads.JPG", "Dmitry G", "Public domain"),
  cloth: commonsPhoto("Microfiber cloth.jpg", "BeVegan22", "CC BY-SA 4.0"),
  tray: commonsPhoto("Wire cable tray01.jpg", "Leotard", "Public domain"),
});

const OBJECT_PHOTO_OVERRIDES = Object.freeze({
  "plumbing": commonsPhoto("STS053-246-005 - STS-053 - Engineering view of the plumbing in the WCS for the FARE experiment. - DPLA - 3e1ab80880e208f24aa372f1206966cc.jpg", "NASA", "Public domain"),
  "brazed joint": commonsPhoto("BRAZED TRANSITION JOINTS - 1 UNBRAZED ASSEMBLY - 2 BRAZED PIPE JOINTS - NARA - 17443720.jpg", "NASA / U.S. National Archives", "Public domain"),
  "connector flange": commonsPhoto("EIA parts.jpg", "LUNDAVRA", "CC BY 2.5"),
  "metallic wool": commonsPhoto("Steel-wool.jpg", "Johan", "CC BY-SA 3.0"),
  "elastomeric gasket": Object.freeze({
    image: "https://shielding-solutions.com/wp-content/uploads/2015/05/elecconduct_large.jpg",
    source: "https://shielding-solutions.com/product/conductive-elastomer/",
    author: "Shielding Solutions Ltd",
    license: "© Shielding Solutions Ltd，非開放授權",
    licenseUrl: "https://shielding-solutions.com/product/conductive-elastomer/",
  }),
  "knitted wire mesh gasket": Object.freeze({
    image: "https://shielding-solutions.com/wp-content/uploads/2015/05/knittedmesh_large.jpg",
    source: "https://shielding-solutions.com/product/knitted-wire-mesh-gaskets/",
    author: "Shielding Solutions Ltd",
    license: "© Shielding Solutions Ltd，非開放授權",
    licenseUrl: "https://shielding-solutions.com/product/knitted-wire-mesh-gaskets/",
  }),
  "bonding clamp": Object.freeze({
    image: "https://cdn11.bigcommerce.com/s-dtwuls/images/stencil/1280x1280/products/22823/6083/an735d34__85548.1402513769.jpg?c=2",
    source: "https://www.univair.com/view-all-clamps/an735d34-loop-type-bonding-clamp/",
    author: "Univair Aircraft Corporation",
    license: "© Univair Aircraft Corporation，非開放授權",
    licenseUrl: "https://www.univair.com/view-all-clamps/an735d34-loop-type-bonding-clamp/",
  }),
  "plain bonding clamp": Object.freeze({
    image: "https://cdn11.bigcommerce.com/s-dtwuls/images/stencil/1280x1280/products/22823/6083/an735d34__85548.1402513769.jpg?c=2",
    source: "https://www.univair.com/view-all-clamps/an735d34-loop-type-bonding-clamp/",
    author: "Univair Aircraft Corporation",
    license: "© Univair Aircraft Corporation，非開放授權",
    licenseUrl: "https://www.univair.com/view-all-clamps/an735d34-loop-type-bonding-clamp/",
  }),
  "cushion clamp": Object.freeze({
    image: "https://cdn.aircraftspruce.com/cache/400-400-/catalog/graphics/M/MS21919-DG8.jpg",
    source: "https://www.aircraftspruce.com/catalog/appages/ms21919clamps.php",
    author: "Aircraft Spruce",
    license: "© Aircraft Spruce，非開放授權",
    licenseUrl: "https://www.aircraftspruce.com/catalog/appages/ms21919clamps.php",
  }),
  "rotating joint": Object.freeze({
    image: "https://www.wartsila.com/images/default-source/encyclopedia/shaft-earthing-device1.jpg?sfvrsn=373cd045_5",
    source: "https://www.wartsila.com/encyclopedia/term/shaft-earthing-device",
    author: "Wärtsilä",
    license: "© Wärtsilä，非開放授權",
    licenseUrl: "https://www.wartsila.com/encyclopedia/term/shaft-earthing-device",
  }),
  "slip ring": Object.freeze({
    image: "https://www.moog.com/content/dam/sites/moog/images/Products/Slip_Rings/AW6018-helicopter-slip-rings-grey-bkgrd.jpg.transform/common-l/image.jpeg",
    source: "https://www.moog.com/products/slip-rings/aerospace-military-slip-rings/helicopter-slip-rings.html",
    author: "Moog Inc.",
    license: "© Moog Inc.，非開放授權",
    licenseUrl: "https://www.moog.com/products/slip-rings/aerospace-military-slip-rings/helicopter-slip-rings.html",
  }),
  "piano hinge": commonsPhoto("Teardrop plastic piano hinge.jpg", "Wikiwerks", "Public domain"),
  "permanent joint": commonsPhoto("Roostevabaterase keevisõmblus.jpg", "Tanel Eensoo", "CC BY-SA 3.0"),
  "semi-permanent joint": commonsPhoto("Bolted joint.jpg", "NASA", "Public domain"),
  "structural joint": commonsPhoto("Bolted joint.jpg", "NASA", "Public domain"),
  "mating flange": Object.freeze({
    ...commonsPhoto("Waveguide-flange-with-threaded-collar.jpg", "Catslash", "Public domain"),
    image: "images/mating-flange-photo.jpg",
    photoEdit: "網站截圖裁切",
  }),
  "shock mount": Object.freeze({
    ...commonsPhoto("Vibration isolator (1).JPG", "S.J. de Waard", "CC BY 2.5"),
    image: "images/shock-mount-photo.jpg",
    photoEdit: "網站截圖裁切",
  }),
  "equipment rack": Object.freeze({
    ...commonsPhoto("Apollo Telescope Mount Rack 7025632.jpg", "NASA", "Public domain"),
    image: "images/equipment-rack-photo.jpg",
    photoEdit: "網站截圖裁切",
  }),
  "countersinking": Object.freeze({
    image: "images/countersinking-photo.jpg",
    source: "https://workforce.libretexts.org/Sandboxes/a072766d-16cb-4dbc-9dd2-2f3c784c59e6/Introduction_to_Machining/08:_Drill_Presses/8.13:_8.13_Countersinking",
    author: "Micky R. Jennings, Wenatchee Valley College / WA Open ProfTech / SBCTC",
    license: "CC BY 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
    photoEdit: "網站截圖裁切",
  }),
});


const OBJECT_SPECS = [
  ["space vehicle", "vehicle"], ["plumbing", "pipe"], ["chassis", "chassis"],
  ["protective device", "breaker"], ["upstream protective device", "breaker"],
  ["exposed case", "chassis"], ["micro-ohmmeter", "meter"],
  ["soldered terminals", "terminal"], ["vehicle skin", "panel"],
  ["active antenna element", "antenna"], ["brazed joint", "joint"],
  ["threaded fastener", "bolt"], ["high-strength steel bolt", "bolt"],
  ["mating flange", "flange"], ["spring nut", "nut"],
  ["self-tapping screw", "screw"], ["countersinking", "countersink"], ["washer", "washer"],
  ["flat washer", "washer"], ["star washer", "star-washer"],
  ["conical washer", "conical-washer"], ["helical-spring washer", "spring-washer"],
  ["lock washer", "split-washer"], ["rivet", "rivet"],
  ["blind structural rivet", "rivet"], ["blind nonstructural rivet", "rivet"],
  ["strap", "strap"], ["jumper", "strap"], ["round strap", "round-strap"],
  ["flat strap", "strap"], ["bond strap terminal", "terminal"],
  ["terminal stack", "terminal-stack"], ["Belleville washer", "conical-washer"],
  ["metallic wool", "mesh"], ["wire brush", "brush"], ["fiber wool", "mesh"],
  ["gasket", "gasket"], ["conductive gasket", "gasket"],
  ["resilient conductive gasket", "gasket"], ["knitted wire mesh gasket", "mesh"],
  ["elastomeric gasket", "gasket"], ["removable cover plate", "cover"],
  ["connector shell", "connector"], ["connector backshell", "connector"],
  ["connector flange", "flange"], ["conductive pipe", "pipe"],
  ["nonmetallic tubing", "tube"], ["bonding clamp", "clamp"],
  ["plain bonding clamp", "clamp"], ["cushion clamp", "cushioned-clamp"],
  ["rotating joint", "rotary"], ["slip ring", "slip-ring"],
  ["phosphor-bronze finger", "contact-finger"], ["shock mount", "shock-mount"],
  ["piano hinge", "joint"], ["conductive metal strip", "strip"],
  ["multilayer insulation", "blanket"], ["honeycomb panel", "honeycomb"],
  ["equipment rack", "rack"], ["mounting bracket", "bracket"],
  ["milliohm meter", "meter"], ["connector body", "connector"],
  ["test lead", "test-lead"], ["conductive clamp", "clamp"],
  ["clamp tang", "clamp"], ["lint-free cloth", "cloth"],
  ["permanent joint", "joint"], ["semi-permanent joint", "joint"],
  ["preload-critical joint", "joint"], ["structural joint", "joint"],
  ["cable shield termination", "cable"], ["tray-to-tray bond", "tray"],
];

// Show only photos whose visible object directly matches the vocabulary term.
const OBJECT_VERIFIED_PHOTOS = new Set([
  "space vehicle", "plumbing", "chassis", "micro-ohmmeter", "vehicle skin",
  "brazed joint", "threaded fastener", "mating flange", "spring nut", "self-tapping screw", "countersinking",
  "washer", "flat washer", "star washer", "conical washer", "helical-spring washer", "lock washer",
  "rivet", "strap", "Belleville washer", "metallic wool", "wire brush",
  "gasket", "elastomeric gasket", "knitted wire mesh gasket", "connector flange", "conductive pipe",
  "nonmetallic tubing", "bonding clamp", "plain bonding clamp", "cushion clamp",
  "rotating joint", "slip ring", "conductive metal strip",
  "shock mount", "multilayer insulation", "honeycomb panel", "equipment rack", "mounting bracket", "test lead",
  "permanent joint", "semi-permanent joint",
]);

const OBJECT_REFERENCES = Object.freeze(Object.fromEntries(OBJECT_SPECS.flatMap(([term, kind]) => {
  if (!OBJECT_VERIFIED_PHOTOS.has(term)) return [];
  const photo = OBJECT_PHOTO_OVERRIDES[term] || OBJECT_PHOTOS[kind];
  if (!photo) return [];
  const product = OBJECT_PRODUCT_REFERENCES[term];
  return [[term, {
    ...photo,
    url: photo.source,
    label: `查看 ${term} 同類實物照片來源`,
    productUrl: product?.url,
    productLabel: product?.label,
  }]];
})));

function rebuildStudyChapters() {
  const oldChapter = currentChapter();
  const oldChapterId = chapterKey(oldChapter);
  const oldWordKey = hardWordKey(currentWord());
  const { pending, chapters } = routeMsfcNewChapters(
    state.baseChapters,
    state.familiarMsfcWordKeys,
  );
  const featuredIndex = chapters.findIndex((chapter) => chapter.source_file === AVIONICS_LESSON_SOURCE);
  if (featuredIndex > 1) {
    chapters.splice(1, 0, chapters.splice(featuredIndex, 1)[0]);
  }
  state.chapters = [{
    id: MSFC_NEW_CHAPTER_ID,
    title: "MSFC新單字(5單字/每日)",
    source_file: "msfc_new_words",
    word_count: pending.length,
    words: pending,
  }, ...chapters];
  let chapterIndex = state.chapters.findIndex((chapter) => chapterKey(chapter) === oldChapterId);
  if (chapterIndex < 0) {
    chapterIndex = pending.length > 0 ? 0 : state.chapters.findIndex((chapter) => chapter.words?.length > 0);
  }
  if (chapterIndex < 0) chapterIndex = 0;
  state.currentChapterIndex = chapterIndex;
  const words = currentWords();
  const previousWordIndex = words.findIndex((word) => hardWordKey(word) === oldWordKey);
  state.currentIndex = previousWordIndex >= 0
    ? previousWordIndex
    : Math.min(state.currentIndex, Math.max(words.length - 1, 0));
}

function currentChapter() {
  return state.chapters[state.currentChapterIndex] || { words: [] };
}

function currentWords() {
  return currentChapter().words || [];
}

function currentWord() {
  return currentWords()[state.currentIndex] || {};
}

function render() {
  const chapter = currentChapter();
  const words = currentWords();
  const word = currentWord();
  const isAvionicsLesson = chapter.source_file === AVIONICS_LESSON_SOURCE;
  const isSentence = isAvionicsLesson && word.learning_stage === "sentence";
  const readStateChanged = markCurrentNewWordRead();
  saveCurrentChapterProgress();
  elements.wordListTitle.textContent = isAvionicsLesson ? "本章練習" : "今日單字";
  elements.categoryText.textContent = isAvionicsLesson
    ? (word.category || "航電整合測試")
    : `${word.category || "Category"} · Difficulty ${word.difficulty || "-"}`;
  elements.wordText.classList.toggle("sentence-text", isSentence);
  elements.wordText.innerHTML = word.word
    ? (isSentence ? escapeHtml(word.word) : renderWordWithVowels(word.word))
    : (chapterKey(chapter) === MSFC_NEW_CHAPTER_ID ? "目前沒有待熟悉單字" : "請選擇章節");
  const pronunciationHtml = renderPronunciation(word);
  elements.pronunciationText.innerHTML = pronunciationHtml;
  elements.pronunciationText.hidden = !pronunciationHtml;
  elements.meaningText.textContent = word.chinese_meaning || "";
  const objectReference = OBJECT_REFERENCES[hardWordKey(word)];
  elements.objectReference.hidden = !objectReference;
  if (objectReference) {
    elements.objectReferenceImage.src = objectReference.image;
    elements.objectReferenceImage.alt = `${word.word || "實物"}同類實物照片，非手冊原圖`;
    elements.objectReferenceLink.href = objectReference.url;
    elements.objectReferenceLink.setAttribute("aria-label", objectReference.label);
  }
  elements.familiarMsfcButton.hidden = chapterKey(chapter) !== MSFC_NEW_CHAPTER_ID || !word.word;
  elements.exampleOneEn.innerHTML = highlightExampleText(word.example_1_en, word.word, word.example_1_tense?.highlights);
  elements.exampleOneZh.innerHTML = renderTranslationWithTense(word.example_1_zh, word.example_1_tense);
  elements.exampleOneSource.textContent = word.word ? formatExampleSource(word.example_1_source) : "";
  elements.exampleOneSource.hidden = !elements.exampleOneSource.textContent;
  elements.exampleTwoEn.innerHTML = highlightExampleText(word.example_2_en, word.word, word.example_2_tense?.highlights);
  elements.exampleTwoZh.innerHTML = renderTranslationWithTense(word.example_2_zh, word.example_2_tense);
  elements.exampleTwoSource.textContent = word.word ? formatExampleSource(word.example_2_source) : "";
  elements.exampleTwoSource.hidden = !elements.exampleTwoSource.textContent;
  elements.examplesPanel.hidden = isAvionicsLesson;
  updateImportantExampleControls(chapter, word);

  document.body.classList.toggle("hidden-meaning", state.hideMeaning);
  renderChapterSelect();
  renderWordList();
  updateHardWordControls();
  updateMasteredControls();
  renderPracticeStatistics();
  updateSettingsControls();
  saveProgress();
  if (readStateChanged) {
    markPracticeSettingsChanged();
  }
  const lessonStage = isAvionicsLesson ? word.learning_stage : "";
  if (lessonStage && state.practice.lessonStage !== lessonStage) {
    state.practice.lessonStage = lessonStage;
    buildQuestion();
  } else if (!lessonStage) {
    state.practice.lessonStage = "";
  }
}

function renderChapterSelect() {
  elements.chapterSelect.innerHTML = "";
  state.chapters.forEach((chapter, index) => {
    const option = document.createElement("option");
    option.value = chapterKey(chapter);
    const unreadMarker = chapterHasUnreadNewWords(chapter) ? "● " : "";
    option.textContent = `${unreadMarker}${chapter.title || `Chapter ${index + 1}`} (${chapterProgressText(chapter, index)})`;
    option.title = "目前練習單字序號 / 已熟記數量 / 總單字數量";
    option.selected = index === state.currentChapterIndex;
    elements.chapterSelect.appendChild(option);
  });
}

function selectChapter(chapterId, synchronize = true) {
  const index = state.chapters.findIndex((chapter) => chapterKey(chapter) === chapterId);
  if (index < 0 || index === state.currentChapterIndex) {
    return;
  }
  stopQueue();
  saveCurrentChapterProgress();
  state.currentChapterIndex = index;
  state.currentIndex = Math.max(0, savedChapterIndex(state.chapters[index]));
  render();
  if (synchronize) {
    markPracticeSettingsChanged();
  }
  buildQuestion();
}

function chapterWordCount(chapter) {
  const words = chapter.words || [];
  if (chapter.is_hard_words) {
    return words.length;
  }
  return chapter.word_count || words.length;
}

function chapterProgressText(chapter, index) {
  const total = chapterWordCount(chapter);
  if (total <= 0) {
    return "0/0/0";
  }
  const mastered = (chapter.words || []).filter((word) => isMasteredWord(word)).length;
  if (index === state.currentChapterIndex) {
    return `${Math.min(state.currentIndex + 1, total)}/${mastered}/${total}`;
  }
  const savedIndex = savedChapterIndex(chapter);
  const position = savedIndex >= 0 ? Math.min(savedIndex + 1, total) : 0;
  return `${position}/${mastered}/${total}`;
}

function chapterKey(chapter) {
  return chapter.id || chapter.source_file || chapter.title || "";
}

function isUnreadNewWord(word) {
  const key = hardWordKey(word);
  return word?.is_new === true && Boolean(key) && !state.readNewWordKeys.has(key);
}

function chapterHasUnreadNewWords(chapter) {
  return (chapter.words || []).some((word) => isUnreadNewWord(word));
}

function markCurrentNewWordRead() {
  const word = currentWord();
  if (!isUnreadNewWord(word)) {
    return false;
  }
  state.readNewWordKeys.add(hardWordKey(word));
  return true;
}

function savedChapterIndex(chapter) {
  const key = chapterKey(chapter);
  return resolveChapterWordIndex(
    chapter.words || [],
    state.chapterWordPositions[key],
    state.chapterProgress[key],
  );
}

function saveCurrentChapterProgress() {
  const chapter = currentChapter();
  const key = chapterKey(chapter);
  if (key && chapterWordCount(chapter) > 0) {
    state.chapterProgress[key] = state.currentIndex;
    const wordKey = hardWordKey((chapter.words || [])[state.currentIndex]);
    if (wordKey) {
      state.chapterWordPositions[key] = wordKey;
    }
  }
}

function renderWordList() {
  elements.wordList.innerHTML = "";
  const isAvionicsLesson = currentChapter().source_file === AVIONICS_LESSON_SOURCE;
  let previousStage = "";
  currentWords().forEach((word, index) => {
    const stage = word.category?.startsWith("簡報 · ") ? "slide" : word.learning_stage;
    if (isAvionicsLesson && stage !== previousStage) {
      const heading = document.createElement("p");
      heading.className = "word-stage-label";
      heading.textContent = stage === "slide" ? "簡報逐句 · P1 → P5"
        : stage === "sentence" ? "會議口說 · Opening → Closing" : "單字／片語";
      elements.wordList.appendChild(heading);
      previousStage = stage;
    }
    const button = document.createElement("button");
    button.type = "button";
    const masteredClass = isMasteredWord(word) ? "word-item mastered" : "word-item";
    button.className = `${masteredClass}${index === state.currentIndex ? " active" : ""}${word.learning_stage === "sentence" ? " sentence-item" : ""}`;
    if (index === state.currentIndex) button.setAttribute("aria-current", "true");
    const unreadMarker = isUnreadNewWord(word)
      ? '<span class="new-word-dot" role="img" aria-label="新單字" title="新單字"></span>'
      : "";
    button.innerHTML = `<strong>${unreadMarker}${index + 1}. ${escapeHtml(word.word)}</strong><small>${escapeHtml(word.chinese_meaning)}</small>`;
    button.addEventListener("click", () => {
      stopQueue();
      state.currentIndex = index;
      render();
      markPracticeSettingsChanged();
      playCurrent();
    });
    elements.wordList.appendChild(button);
  });
  scrollActiveWordIntoView();
}

function showObjectReference(reference) {
  elements.objectReferenceDialogLink.href = reference.source;
  elements.objectReferenceDialogLink.textContent = "查看照片來源";
  elements.objectReferenceCredit.textContent = `攝影／來源：${reference.author}${reference.photoEdit ? `（${reference.photoEdit}）` : ""} · `;
  elements.objectReferenceLicense.href = reference.licenseUrl;
  elements.objectReferenceLicense.textContent = reference.license;
  elements.objectReferenceProductLink.hidden = !reference.productUrl;
  if (reference.productUrl) {
    elements.objectReferenceProductLink.href = reference.productUrl;
    elements.objectReferenceProductLink.textContent = reference.productLabel;
  }
  elements.objectReferenceDialog.showModal();
}

function scrollActiveWordIntoView() {
  const container = elements.wordList;
  const activeButton = container.querySelector(".word-item.active");
  if (!activeButton) {
    return;
  }
  const containerRect = container.getBoundingClientRect();
  const activeRect = activeButton.getBoundingClientRect();
  const targetTop = container.scrollTop + activeRect.top - containerRect.top
    - container.clientHeight / 2 + activeButton.clientHeight / 2;
  container.scrollTop = Math.max(0, targetTop);
}

function playCurrent(isRepeatCycle = false) {
  const word = currentWord();
  const queue = buildWordQueue(word, isRepeatCycle);
  playQueue(queue, false);
}

function resumeOrPlayCurrent() {
  if (state.isPaused && state.playbackQueue.length > 0) {
    state.pausedQueueIndex = Math.min(state.pausedQueueIndex, state.playbackQueue.length - 1);
    state.queueIndex = state.pausedQueueIndex;
    state.playbackQueue[state.queueIndex].delayMs = 0;
    state.isPaused = false;
    requestWakeLock();
    updateMediaSession();
    playNextQueueSegment();
    return;
  }
  playCurrent();
}

function togglePlayback() {
  if (elements.playButton.getAttribute("aria-pressed") === "true") {
    pausePlayback();
    return;
  }
  resumeOrPlayCurrent();
}

function buildWordQueue(word, isRepeatCycle = false) {
  const segments = word?.audio_segments || {};
  const queue = [];
  const repeatCount = repeatCountForWord(
    isMasteredWord(word),
    state.englishRepeatCount,
    state.includeExamples,
  );
  const requiredGroups = [
    [segments.word, word?.word, segments.meaning, word?.chinese_meaning],
  ];
  if (state.includeExamples) {
    requiredGroups.push(
      [segments.example_1_en, word?.example_1_en, segments.example_1_zh, word?.example_1_zh],
      [segments.example_2_en, word?.example_2_en, segments.example_2_zh, word?.example_2_zh],
    );
  }
  const hasMissingAudio = requiredGroups.some(([
    englishSegment,
    englishText,
    chineseSegment,
    chineseText,
  ]) => (
    (englishText && !selectedNarrationSegment(englishSegment, "en"))
    || (chineseText && !selectedNarrationSegment(chineseSegment, "zh"))
  ));
  if (hasMissingAudio) {
    return [];
  }
  addRepeatedEnglishWithChinese(queue, segments.word, segments.meaning, repeatCount);
  if (state.includeExamples) {
    addRepeatedEnglishWithChinese(queue, segments.example_1_en, segments.example_1_zh, repeatCount);
    addRepeatedEnglishWithChinese(queue, segments.example_2_en, segments.example_2_zh, repeatCount, EXAMPLE_GROUP_DELAY_MS);
  }
  if (queue.length > 0) {
    queue[0].startsWord = word;
    queue[queue.length - 1].completesWord = true;
    queue[queue.length - 1].practiceWord = word;
    queue[queue.length - 1].isRepeatCycle = isRepeatCycle;
  }
  return queue;
}

function addRepeatedEnglishWithChinese(
  queue,
  englishSegment,
  chineseSegment,
  repeatCount,
  startDelayMs = 0,
) {
  const groupStartIndex = queue.length;
  addNarration(queue, englishSegment, "en");
  addNarration(queue, chineseSegment, "zh");
  for (let count = 1; count < repeatCount; count += 1) {
    addNarration(queue, englishSegment, "en", ENGLISH_REPEAT_DELAY_MS);
  }
  if (queue.length > groupStartIndex) {
    queue[groupStartIndex].delayMs = startDelayMs;
  }
}

function addNarration(queue, segment, fallbackLanguage, delayMs = 0) {
  const selectedSegment = selectedNarrationSegment(segment, fallbackLanguage);
  if (selectedSegment?.src) {
    queue.push({
      src: selectedSegment.src,
      language: selectedSegment.language || fallbackLanguage,
      delayMs,
    });
  }
}

function selectedNarrationSegment(segment, language) {
  if (!segment || typeof segment !== "object") {
    return null;
  }
  if (language !== "en") {
    return segment.src ? segment : null;
  }
  if (segment.voices && typeof segment.voices === "object") {
    return segment.voices[state.englishVoice] || null;
  }
  if (segment.voice && segment.voice !== state.englishVoice) {
    return null;
  }
  return state.englishVoice === DEFAULT_ENGLISH_VOICE && segment.src ? segment : null;
}

function playQueue(queue, isChapterPlayback) {
  if (queue.length === 0) {
    showPlaybackError("目前沒有可播放的音訊。");
    return;
  }
  stopQueue();
  state.playbackQueue = queue;
  state.queueIndex = 0;
  state.isPaused = false;
  state.pausedQueueIndex = 0;
  state.isChapterPlayback = isChapterPlayback;
  requestWakeLock();
  updateMediaSession();
  playNextQueueSegment();
}

function playNextQueueSegment() {
  const segment = state.playbackQueue[state.queueIndex];
  if (!segment) {
    finishQueue();
    return;
  }
  state.queueIndex += 1;
  const startSegment = () => {
    if (segment.startsWord) {
      showPlaybackWord(segment.startsWord);
    }
    updateMediaSession();
    elements.audioPlayer.src = resolveAssetPath(segment.src);
    try {
      elements.audioPlayer.currentTime = 0;
    } catch (error) {
      // Some browsers reject seeking before metadata is available.
    }
    applyPlaybackRate(segment);
    elements.audioPlayer.play().catch(() => {
      showPlaybackError("瀏覽器無法播放這段音訊。");
    });
  };
  if (segment.delayMs > 0) {
    state.queueTimer = window.setTimeout(startSegment, segment.delayMs);
  } else {
    startSegment();
  }
}

function showPlaybackWord(word) {
  const wordIndex = currentWords().indexOf(word);
  if (wordIndex < 0 || wordIndex === state.currentIndex) {
    return;
  }
  state.currentIndex = wordIndex;
  render();
  markPracticeSettingsChanged();
}

function updateHardWordControls() {
  if (!elements.hardWordButton || !elements.hardWordStatus) {
    return;
  }
  if (!state.hardWordsWriteUrl || currentWord().learning_stage === "sentence") {
    elements.hardWordButton.hidden = true;
    elements.hardWordHelp.hidden = true;
    elements.hardWordStatus.hidden = true;
    elements.hardWordStatus.textContent = "";
    return;
  }
  const word = currentWord();
  const wordKey = hardWordKey(word);
  const alreadyAdded = isHardWord(wordKey);
  const mastered = isMasteredWord(word);
  elements.hardWordButton.hidden = false;
  elements.hardWordButton.disabled = !word.word || mastered;
  elements.hardWordButton.textContent = alreadyAdded ? "從未熟記單字移除" : "加入未熟記單字";
  elements.hardWordHelp.hidden = !mastered;
  elements.hardWordStatus.hidden = !alreadyAdded;
  elements.hardWordStatus.textContent = alreadyAdded ? "?" : "";
  elements.hardWordStatus.title = alreadyAdded ? "目前在未熟記單字練習" : "";
  if (alreadyAdded) {
    elements.hardWordStatus.setAttribute("aria-label", "目前在未熟記單字練習");
  } else {
    elements.hardWordStatus.removeAttribute("aria-label");
  }
}

function masteryStatus(word) {
  return state.masteredWordStatuses.get(hardWordKey(word)) || "";
}

function isMasteredWord(word) {
  const status = masteryStatus(word);
  return status === MASTERY_STATUS.mastered || status === MASTERY_STATUS.masteredActive;
}

function updateMasteredControls() {
  if (!elements.masteredWordToggle || !elements.masteredWordStatus) {
    return;
  }
  const word = currentWord();
  elements.masteredWordToggle.checked = isMasteredWord(word);
  elements.masteredWordToggle.disabled = !word.word || !state.hardWordsWriteUrl;
  const repeatCount = repeatCountForWord(
    isMasteredWord(word),
    state.englishRepeatCount,
    state.includeExamples,
  );
  elements.masteredWordStatus.textContent = isMasteredWord(word)
    ? `播放${repeatCount}次`
    : "";
}

function isHardWord(wordKey) {
  if (!wordKey) {
    return false;
  }
  if (state.hardWordsPending.has(wordKey)) {
    return state.hardWordsPending.get(wordKey);
  }
  return state.chapters.some((chapter) => (
    chapter.is_hard_words
    && (chapter.words || []).some((word) => hardWordKey(word) === wordKey)
  ));
}

function hardWordKey(word) {
  return String(word?.word || "").trim().toLowerCase();
}

function hardWordsChapter() {
  return state.chapters.find((chapter) => chapter.is_hard_words);
}

function ensureHardWordsChapter() {
  let chapter = hardWordsChapter();
  if (!chapter) {
    chapter = {
      id: "hard-words",
      title: "未熟記單字練習",
      source_file: "hard_words.csv",
      is_hard_words: true,
      word_count: 0,
      words: [],
    };
    state.chapters.unshift(chapter);
  }
  return chapter;
}

function applyHardWordLocalState(word, status) {
  const chapter = ensureHardWordsChapter();
  const wordKey = hardWordKey(word);
  if (!wordKey) {
    return;
  }
  chapter.words = chapter.words || [];
  const existingIndex = chapter.words.findIndex((item) => hardWordKey(item) === wordKey);
  if (status === HARD_WORD_STATUS.active && existingIndex === -1) {
    chapter.words.unshift({ ...word });
  } else if (status === HARD_WORD_STATUS.removed && existingIndex !== -1) {
    chapter.words.splice(existingIndex, 1);
    if (currentChapter() === chapter) {
      state.currentIndex = Math.min(state.currentIndex, Math.max(0, chapter.words.length - 1));
    }
  }
  chapter.word_count = chapter.words.length;
}

function readHardWordsLocalState() {
  const empty = { active: [], removed: [] };
  const raw = localStorage.getItem(HARD_WORDS_LOCAL_KEY);
  if (!raw) {
    return empty;
  }
  try {
    const saved = JSON.parse(raw);
    return {
      active: Array.isArray(saved.active) ? saved.active : [],
      removed: Array.isArray(saved.removed) ? saved.removed : [],
    };
  } catch (error) {
    localStorage.removeItem(HARD_WORDS_LOCAL_KEY);
    return empty;
  }
}

function saveHardWordsLocalState(word, status) {
  const wordKey = hardWordKey(word);
  if (!wordKey) {
    return;
  }
  const saved = readHardWordsLocalState();
  saved.active = saved.active.filter((savedWord) => hardWordKey(savedWord) !== wordKey);
  saved.removed = saved.removed.filter((savedWordKey) => savedWordKey !== wordKey);
  if (status === HARD_WORD_STATUS.active) {
    saved.active.unshift({ ...word });
  } else if (status === HARD_WORD_STATUS.removed) {
    saved.removed.push(wordKey);
  }
  localStorage.setItem(HARD_WORDS_LOCAL_KEY, JSON.stringify(saved));
}

function restoreHardWordsLocalState() {
  const saved = readHardWordsLocalState();
  saved.removed.forEach((wordKey) => applyHardWordLocalState({ word: wordKey }, HARD_WORD_STATUS.removed));
  saved.active.slice().reverse().forEach(
    (savedWord) => applyHardWordLocalState(savedWord, HARD_WORD_STATUS.active),
  );
  const chapter = hardWordsChapter();
  if (chapter) {
    chapter.word_count = (chapter.words || []).length;
  }
}

function readMasteredLocalState() {
  const raw = localStorage.getItem(MASTERED_WORDS_LOCAL_KEY);
  if (!raw) {
    return {};
  }
  try {
    const saved = JSON.parse(raw);
    return saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {};
  } catch (error) {
    localStorage.removeItem(MASTERED_WORDS_LOCAL_KEY);
    return {};
  }
}

function saveMasteredLocalState(word, status) {
  const wordKey = hardWordKey(word);
  if (!wordKey) {
    return;
  }
  const saved = readMasteredLocalState();
  saved[wordKey] = status;
  localStorage.setItem(MASTERED_WORDS_LOCAL_KEY, JSON.stringify(saved));
}

function restoreMasteredLocalState() {
  Object.entries(readMasteredLocalState()).forEach(([wordKey, status]) => {
    state.masteredWordStatuses.set(wordKey, status);
  });
}

async function toggleMasteredWord() {
  if (!state.hardWordsWriteUrl) {
    return;
  }
  const word = currentWord();
  const wordKey = hardWordKey(word);
  if (!wordKey) {
    return;
  }
  const currentStatus = masteryStatus(word);
  const wasHardWord = isHardWord(wordKey);
  const nextStatus = elements.masteredWordToggle.checked
    ? (wasHardWord ? MASTERY_STATUS.masteredActive : MASTERY_STATUS.mastered)
    : (currentStatus === MASTERY_STATUS.masteredActive ? HARD_WORD_STATUS.active : HARD_WORD_STATUS.removed);
  const passcode = getHardWordsPasscode();
  if (!passcode) {
    elements.masteredWordToggle.checked = isMasteredWord(word);
    elements.masteredWordStatus.textContent = "未設定同步密碼";
    return;
  }

  elements.masteredWordToggle.disabled = true;
  elements.masteredWordStatus.textContent = "同步中...";
  try {
    await postHardWord(word, passcode, nextStatus);
    state.masteredWordStatuses.set(wordKey, nextStatus);
    saveMasteredLocalState(word, nextStatus);
    if (nextStatus === MASTERY_STATUS.masteredActive) {
      state.hardWordsPending.set(wordKey, false);
      saveHardWordsLocalState(word, HARD_WORD_STATUS.removed);
      applyHardWordLocalState(word, HARD_WORD_STATUS.removed);
    } else if (nextStatus === HARD_WORD_STATUS.active) {
      state.hardWordsPending.set(wordKey, true);
      saveHardWordsLocalState(word, HARD_WORD_STATUS.active);
      applyHardWordLocalState(word, HARD_WORD_STATUS.active);
    }
    render();
  } catch (error) {
    elements.masteredWordToggle.disabled = false;
    elements.masteredWordToggle.checked = isMasteredWord(word);
    elements.masteredWordStatus.textContent = "同步失敗，請稍後再試";
  }
}

async function toggleHardWord() {
  if (!state.hardWordsWriteUrl) {
    return;
  }
  const word = currentWord();
  const wordKey = hardWordKey(word);
  if (!wordKey) {
    updateHardWordControls();
    return;
  }
  const nextStatus = isHardWord(wordKey) ? HARD_WORD_STATUS.removed : HARD_WORD_STATUS.active;
  const passcode = getHardWordsPasscode();
  if (!passcode) {
    elements.hardWordStatus.textContent = "未設定同步密碼";
    return;
  }

  elements.hardWordButton.disabled = true;
  elements.hardWordStatus.textContent = "同步中...";
  try {
    await postHardWord(word, passcode, nextStatus);
    state.hardWordsPending.set(wordKey, nextStatus === HARD_WORD_STATUS.active);
    saveHardWordsLocalState(word, nextStatus);
    applyHardWordLocalState(word, nextStatus);
    render();
    elements.hardWordStatus.textContent = nextStatus === HARD_WORD_STATUS.active
      ? "已加入未熟記單字練習"
      : "已從未熟記單字移除";
  } catch (error) {
    elements.hardWordButton.disabled = false;
    elements.hardWordStatus.textContent = "同步失敗，請稍後再試";
  }
}

function getHardWordsPasscode() {
  const saved = localStorage.getItem(HARD_WORDS_PASSCODE_KEY);
  if (saved) {
    return saved;
  }
  const entered = window.prompt("請輸入未熟記單字同步密碼");
  if (!entered) {
    return "";
  }
  localStorage.setItem(HARD_WORDS_PASSCODE_KEY, entered);
  return entered;
}

async function postHardWord(word, passcode, status) {
  const chapter = currentChapter();
  const payload = {
    passcode,
    "status": status,
    added_at: new Date().toISOString(),
    source_chapter: chapter.title || "",
    source_id: word.id || "",
    id: word.id || "",
    word: word.word || "",
    pronunciation: word.pronunciation || "",
    chinese_meaning: word.chinese_meaning || "",
    example_1_en: word.example_1_en || "",
    example_1_zh: word.example_1_zh || "",
    example_2_en: word.example_2_en || "",
    example_2_zh: word.example_2_zh || "",
    category: word.category || "",
    difficulty: word.difficulty || "",
    review_count: word.review_count || "0",
    last_review_date: word.last_review_date || "",
  };
  const response = await fetch(state.hardWordsWriteUrl, {
    method: "POST",
    mode: "no-cors",
    headers: {
      "Content-Type": "text/plain;charset=utf-8",
    },
    body: JSON.stringify(payload),
  });
  if (response.type !== "opaque" && !response.ok) {
    throw new Error("Hard words sync failed.");
  }
}

function importantExampleKey(word, exampleNumber) {
  const wordKey = hardWordKey(word);
  return wordKey ? `${wordKey}::${exampleNumber}` : "";
}

function normalizeImportantExample(record, fallbackKey = "") {
  const exampleKey = String(record?.example_key || fallbackKey || "").trim();
  if (!exampleKey) {
    return null;
  }
  return {
    example_key: exampleKey,
    source_chapter: String(record?.source_chapter || ""),
    source_id: String(record?.source_id || ""),
    example_number: Number(record?.example_number) === 2 ? 2 : 1,
    word: String(record?.word || ""),
    example_en: String(record?.example_en || ""),
    important: record?.important === true || String(record?.important).toLowerCase() === "true",
    updated_at: String(record?.updated_at || ""),
  };
}

function readImportantExamplesLocalState() {
  const empty = { records: {}, pending: [] };
  const raw = localStorage.getItem(IMPORTANT_EXAMPLES_LOCAL_KEY);
  if (!raw) {
    return empty;
  }
  try {
    const saved = JSON.parse(raw);
    return {
      records: saved?.records && typeof saved.records === "object" ? saved.records : {},
      pending: Array.isArray(saved?.pending) ? saved.pending : [],
    };
  } catch (error) {
    localStorage.removeItem(IMPORTANT_EXAMPLES_LOCAL_KEY);
    return empty;
  }
}

function saveImportantExamplesLocalState() {
  localStorage.setItem(IMPORTANT_EXAMPLES_LOCAL_KEY, JSON.stringify({
    records: Object.fromEntries(state.importantExamples),
    pending: [...state.importantExamplesPending],
  }));
}

function restoreImportantExamplesLocalState() {
  const saved = readImportantExamplesLocalState();
  Object.entries(saved.records).forEach(([exampleKey, record]) => {
    const normalized = normalizeImportantExample(record, exampleKey);
    if (normalized) {
      state.importantExamples.set(exampleKey, normalized);
    }
  });
  saved.pending.forEach((exampleKey) => {
    if (state.importantExamples.has(exampleKey)) {
      state.importantExamplesPending.add(exampleKey);
    }
  });
}

function importantExampleRecord(chapter, word, exampleNumber, important) {
  return {
    example_key: importantExampleKey(word, exampleNumber),
    source_chapter: word.source_chapter || chapter.title || chapterKey(chapter),
    source_id: String(word.id || ""),
    example_number: exampleNumber,
    word: word.word || "",
    example_en: word[`example_${exampleNumber}_en`] || "",
    important,
    updated_at: new Date().toISOString(),
  };
}

function shouldMarkImportantExample(word, exampleNumber, record) {
  const attribution = String(
    word?.[`example_${exampleNumber}_source`]?.attribution || "",
  ).trim();
  if (!AUTO_IMPORTANT_EXAMPLE_ATTRIBUTIONS.has(attribution)) {
    return Boolean(record?.important);
  }
  if (!record || record.important) {
    return true;
  }
  return String(record.updated_at || "") <= IMPORTANT_EXAMPLES_BASELINE_AT;
}

function updateImportantExampleControls(chapter, word) {
  [1, 2].forEach((exampleNumber) => {
    const checkbox = exampleNumber === 1
      ? elements.exampleOneImportant
      : elements.exampleTwoImportant;
    const exampleText = String(word[`example_${exampleNumber}_en`] || "").trim();
    const record = state.importantExamples.get(importantExampleKey(word, exampleNumber));
    checkbox.checked = shouldMarkImportantExample(word, exampleNumber, record);
    checkbox.disabled = !exampleText;
  });
  updateImportantExamplesSyncStatus();
}

function updateImportantExamplesSyncStatus(message = "") {
  const pendingCount = state.importantExamplesPending.size;
  const text = message || (pendingCount > 0 ? `有 ${pendingCount} 筆重要例句待同步` : "");
  elements.importantExamplesSyncStatus.textContent = text;
  elements.importantExamplesSyncStatus.hidden = !text;
}

function toggleImportantExample(exampleNumber, important) {
  const chapter = currentChapter();
  const word = currentWord();
  const record = importantExampleRecord(chapter, word, exampleNumber, important);
  if (!record.example_key || !record.example_en) {
    return;
  }
  state.importantExamples.set(record.example_key, record);
  state.importantExamplesPending.add(record.example_key);
  saveImportantExamplesLocalState();
  updateImportantExamplesSyncStatus();
  syncPendingImportantExamples(true);
}

async function postClientPayload(payload) {
  const response = await fetch(state.hardWordsWriteUrl, {
    method: "POST",
    mode: "no-cors",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(payload),
  });
  if (response.type !== "opaque" && !response.ok) {
    throw new Error("Cloud sync failed.");
  }
}

async function syncPendingImportantExamples(promptForPasscode = false) {
  if (
    state.importantExamplesSyncing
    || state.importantExamplesPending.size === 0
    || !state.hardWordsWriteUrl
    || !navigator.onLine
  ) {
    return;
  }
  const passcode = promptForPasscode
    ? getHardWordsPasscode()
    : localStorage.getItem(HARD_WORDS_PASSCODE_KEY) || "";
  if (!passcode) {
    updateImportantExamplesSyncStatus("重要例句已保存在本機，設定同步密碼後將自動同步");
    return;
  }
  state.importantExamplesSyncing = true;
  let finalStatus = "";
  updateImportantExamplesSyncStatus("重要例句同步中...");
  try {
    const cloudState = await refreshCloudState(false, true);
    if (!cloudState || Number(cloudState.api_version) < 2) {
      finalStatus = "請先更新並重新部署 Google Apps Script，重要例句已保存在本機";
      return;
    }
    for (const exampleKey of [...state.importantExamplesPending]) {
      const record = state.importantExamples.get(exampleKey);
      if (record) {
        await postClientPayload({ action: "important_example", passcode, ...record });
      }
    }
    await new Promise((resolve) => window.setTimeout(resolve, 400));
    await refreshCloudState(false, true);
  } catch (error) {
    finalStatus = "重要例句同步失敗，恢復連線後會自動重試";
  } finally {
    state.importantExamplesSyncing = false;
    saveImportantExamplesLocalState();
    updateImportantExamplesSyncStatus(finalStatus);
  }
}

function mergeCloudImportantExamples(records = {}) {
  Object.entries(records).forEach(([exampleKey, cloudRecord]) => {
    const normalized = normalizeImportantExample(cloudRecord, exampleKey);
    if (!normalized) {
      return;
    }
    const local = state.importantExamples.get(exampleKey);
    const isPending = state.importantExamplesPending.has(exampleKey);
    if (isPending && local && local.updated_at > normalized.updated_at) {
      return;
    }
    if (!local || normalized.updated_at >= local.updated_at) {
      state.importantExamples.set(exampleKey, normalized);
    }
    if (
      isPending
      && local
      && normalized.important === local.important
      && normalized.updated_at >= local.updated_at
    ) {
      state.importantExamplesPending.delete(exampleKey);
    }
  });
  saveImportantExamplesLocalState();
}

function fetchCloudState(passcode) {
  return new Promise((resolve, reject) => {
    const callbackName = `__evdCloudState${Date.now()}${Math.floor(Math.random() * 100000)}`;
    const script = document.createElement("script");
    const timeout = window.setTimeout(() => {
      cleanup();
      reject(new Error("Cloud state request timed out."));
    }, CLOUD_STATE_TIMEOUT_MS);
    const cleanup = () => {
      window.clearTimeout(timeout);
      script.remove();
      delete window[callbackName];
    };
    window[callbackName] = (payload) => {
      cleanup();
      if (!payload?.ok) {
        reject(new Error(payload?.error || "Cloud state request failed."));
        return;
      }
      resolve(payload);
    };
    const url = new URL(state.hardWordsWriteUrl);
    url.searchParams.set("action", "client_state");
    url.searchParams.set("passcode", passcode);
    url.searchParams.set("callback", callbackName);
    url.searchParams.set("_", String(Date.now()));
    script.onerror = () => {
      cleanup();
      reject(new Error("Cloud state request failed."));
    };
    script.src = url.toString();
    document.head.appendChild(script);
  });
}

function applyCloudPracticeState(snapshot = {}) {
  (Array.isArray(snapshot.r) ? snapshot.r : []).forEach((record) => {
    if (!Array.isArray(record) || record.length < 4) {
      return;
    }
    mergePracticeStat({
      word: record[0],
      practice_count: record[1],
      repeat_current_count: record[2],
      last_practiced_at: record[3],
    });
  });
  const cloudSettingsUpdatedAt = String(snapshot.su || "");
  mergeReadNewWordKeys(snapshot.s?.read_new_word_keys);
  if (mergeFamiliarMsfcWordKeys(snapshot.s?.familiar_msfc_word_keys)) {
    rebuildStudyChapters();
  }
  if (cloudSettingsUpdatedAt > state.practiceSettingsUpdatedAt && snapshot.s) {
    applyPracticeSettings(snapshot.s);
    state.practiceSettingsUpdatedAt = cloudSettingsUpdatedAt;
  }
  const cloudFamiliarKeys = new Set(snapshot.s?.familiar_msfc_word_keys || []);
  if ([...state.familiarMsfcWordKeys].some((key) => !cloudFamiliarKeys.has(key))) {
    state.practiceStatsDirty = true;
    schedulePracticeStatsSync();
  }
  savePracticeStatistics();
}

async function refreshCloudState(promptForPasscode = false, force = false) {
  if (!state.hardWordsWriteUrl || !navigator.onLine) {
    return null;
  }
  const passcode = promptForPasscode
    ? getHardWordsPasscode()
    : localStorage.getItem(HARD_WORDS_PASSCODE_KEY) || "";
  if (!passcode) {
    return null;
  }
  if (state.cloudStateRequest) {
    return state.cloudStateRequest;
  }
  if (!force && Date.now() - state.cloudStateLastRefreshAt < CLOUD_STATE_REFRESH_MIN_INTERVAL_MS) {
    return null;
  }
  state.cloudStateRequest = fetchCloudState(passcode)
    .then((payload) => {
      state.cloudStateLastRefreshAt = Date.now();
      mergeCloudImportantExamples(payload.important_examples || {});
      applyCloudPracticeState(payload.practice_state || {});
      render();
      return payload;
    })
    .finally(() => {
      state.cloudStateRequest = null;
    });
  return state.cloudStateRequest;
}

function normalizePracticeStat(record, fallbackWord = "") {
  const word = String(record?.word || fallbackWord || "").trim();
  if (!word) {
    return null;
  }
  return {
    word,
    practice_count: Math.max(0, Number.parseInt(record?.practice_count, 10) || 0),
    repeat_current_count: Math.max(0, Number.parseInt(record?.repeat_current_count, 10) || 0),
    last_practiced_at: String(record?.last_practiced_at || ""),
  };
}

function mergePracticeStat(record) {
  const normalized = normalizePracticeStat(record);
  if (!normalized) {
    return;
  }
  const key = hardWordKey(normalized);
  const current = state.practiceStats.get(key);
  if (!current) {
    state.practiceStats.set(key, normalized);
    return;
  }
  state.practiceStats.set(key, {
    word: normalized.word || current.word,
    practice_count: Math.max(current.practice_count, normalized.practice_count),
    repeat_current_count: Math.max(current.repeat_current_count, normalized.repeat_current_count),
    last_practiced_at: normalized.last_practiced_at > current.last_practiced_at
      ? normalized.last_practiced_at
      : current.last_practiced_at,
  });
}

function readPracticeStatsLocalState() {
  const raw = localStorage.getItem(PRACTICE_STATS_LOCAL_KEY);
  if (!raw) {
    return { records: {}, settings: {}, settingsUpdatedAt: "", dirty: false, lastSyncAt: 0 };
  }
  try {
    const saved = JSON.parse(raw);
    return {
      records: saved?.records && typeof saved.records === "object" ? saved.records : {},
      settings: saved?.settings && typeof saved.settings === "object" ? saved.settings : {},
      settingsUpdatedAt: String(saved?.settingsUpdatedAt || ""),
      dirty: saved?.dirty === true,
      lastSyncAt: Number(saved?.lastSyncAt) || 0,
    };
  } catch (error) {
    localStorage.removeItem(PRACTICE_STATS_LOCAL_KEY);
    return { records: {}, settings: {}, settingsUpdatedAt: "", dirty: false, lastSyncAt: 0 };
  }
}

function restorePracticeState(cloudRecords = {}, cloudSettings = {}, cloudSettingsUpdatedAt = "") {
  state.practiceStats.clear();
  Object.entries(cloudRecords || {}).forEach(([wordKey, record]) => {
    mergePracticeStat(normalizePracticeStat(record, wordKey));
  });
  const local = readPracticeStatsLocalState();
  Object.entries(local.records).forEach(([wordKey, record]) => {
    mergePracticeStat(normalizePracticeStat(record, wordKey));
  });
  const cloudTimestamp = String(cloudSettingsUpdatedAt || "");
  const localTimestamp = String(local.settingsUpdatedAt || "");
  const hasCloudSettings = Object.keys(cloudSettings || {}).length > 0;
  const hasLocalSettings = Object.keys(local.settings || {}).length > 0;
  const cloudFamiliarKeys = new Set(cloudSettings?.familiar_msfc_word_keys || []);
  mergeReadNewWordKeys(cloudSettings?.read_new_word_keys);
  mergeReadNewWordKeys(local.settings?.read_new_word_keys);
  mergeFamiliarMsfcWordKeys(cloudSettings?.familiar_msfc_word_keys);
  mergeFamiliarMsfcWordKeys(local.settings?.familiar_msfc_word_keys);
  rebuildStudyChapters();
  if (hasLocalSettings && (!hasCloudSettings || localTimestamp > cloudTimestamp)) {
    applyPracticeSettings(local.settings);
    state.practiceSettingsUpdatedAt = localTimestamp;
  } else if (hasCloudSettings) {
    applyPracticeSettings(cloudSettings);
    state.practiceSettingsUpdatedAt = cloudTimestamp;
  } else {
    state.practiceSettingsUpdatedAt = new Date().toISOString();
  }
  state.practiceStatsDirty = local.dirty;
  if ([...state.familiarMsfcWordKeys].some((key) => !cloudFamiliarKeys.has(key))) {
    state.practiceStatsDirty = true;
  }
  if (!hasCloudSettings && !hasLocalSettings) {
    state.practiceStatsDirty = true;
  }
  state.practiceStatsLastSyncAt = local.lastSyncAt;
  savePracticeStatistics();
  if (state.practiceStatsDirty) {
    schedulePracticeStatsSync();
  }
}

function currentPracticeSettings() {
  saveCurrentChapterProgress();
  return {
    selected_chapter_id: chapterKey(currentChapter()),
    chapter_positions: { ...state.chapterWordPositions },
    read_new_word_keys: [...state.readNewWordKeys].sort(),
    familiar_msfc_word_keys: [...state.familiarMsfcWordKeys].sort(),
    repeat_all: state.repeatAll,
    repeat_current: state.repeatCurrent,
    include_examples: state.includeExamples,
    playback_direction: state.playbackDirection,
    playback_rate: state.playbackRate,
    english_repeat_count: state.englishRepeatCount,
    english_voice: state.englishVoice,
    word_vowel_color: state.wordVowelColor,
    word_consonant_color: state.wordConsonantColor,
    ipa_vowel_color: state.ipaVowelColor,
    ipa_consonant_color: state.ipaConsonantColor,
  };
}

function applyPracticeSettings(settings) {
  if (typeof settings.repeat_all === "boolean") {
    state.repeatAll = settings.repeat_all;
  }
  if (typeof settings.repeat_current === "boolean") {
    state.repeatCurrent = settings.repeat_current;
  }
  if (typeof settings.include_examples === "boolean") {
    state.includeExamples = settings.include_examples;
  }
  if (["forward", "reverse"].includes(settings.playback_direction)) {
    state.playbackDirection = settings.playback_direction;
  }
  if (settings.chapter_positions && typeof settings.chapter_positions === "object"
      && !Array.isArray(settings.chapter_positions)) {
    const positions = Object.fromEntries(
      Object.entries(settings.chapter_positions)
        .filter(([, wordKey]) => typeof wordKey === "string")
        .map(([chapterId, wordKey]) => [String(chapterId).trim(), wordKey.trim().toLowerCase()])
        .filter(([chapterId, wordKey]) => chapterId && wordKey),
    );
    state.chapterWordPositions = { ...state.chapterWordPositions, ...positions };
  }
  mergeReadNewWordKeys(settings.read_new_word_keys);
  if (mergeFamiliarMsfcWordKeys(settings.familiar_msfc_word_keys)) {
    rebuildStudyChapters();
  }
  const playbackRate = Number(settings.playback_rate);
  if (playbackRate >= 0.5 && playbackRate <= 1.5) {
    state.playbackRate = playbackRate;
  }
  state.englishRepeatCount = clampRepeatCount(
    settings.english_repeat_count ?? state.englishRepeatCount,
  );
  if (Object.hasOwn(ENGLISH_VOICE_OPTIONS, settings.english_voice)) {
    state.englishVoice = settings.english_voice;
  }
  state.wordVowelColor = normalizeHexColor(
    settings.word_vowel_color,
    state.wordVowelColor,
  );
  state.wordConsonantColor = normalizeHexColor(
    settings.word_consonant_color,
    state.wordConsonantColor,
  );
  state.ipaVowelColor = normalizeHexColor(
    settings.ipa_vowel_color,
    state.ipaVowelColor,
  );
  state.ipaConsonantColor = normalizeHexColor(
    settings.ipa_consonant_color,
    state.ipaConsonantColor,
  );
  applyLearningColors();
  const chapterId = String(settings.selected_chapter_id || "");
  let chapterIndex = state.chapters.findIndex((chapter) => chapterKey(chapter) === chapterId);
  const selectedWordKey = state.chapterWordPositions[chapterId];
  if (chapterIndex >= 0 && selectedWordKey && state.chapters[0]?.id === MSFC_NEW_CHAPTER_ID
      && state.chapters[0].words.some((word) => hardWordKey(word) === selectedWordKey)) {
    state.chapterWordPositions[MSFC_NEW_CHAPTER_ID] = selectedWordKey;
    chapterIndex = 0;
  }
  if (chapterIndex < 0 && chapterId.startsWith("msfc-hdbk-3697")) {
    chapterIndex = migrateLegacyMsfcChapterPosition(settings.chapter_positions, chapterId);
  }
  if (chapterIndex >= 0) {
    state.currentChapterIndex = chapterIndex;
    state.currentIndex = Math.max(0, savedChapterIndex(state.chapters[chapterIndex]));
  }
}

function mergeReadNewWordKeys(values) {
  if (!Array.isArray(values)) {
    return false;
  }
  let changed = false;
  values.forEach((value) => {
    const key = hardWordKey({ word: value });
    if (key && !state.readNewWordKeys.has(key)) {
      state.readNewWordKeys.add(key);
      changed = true;
    }
  });
  return changed;
}

function mergeFamiliarMsfcWordKeys(values) {
  if (!Array.isArray(values)) return false;
  let changed = false;
  values.forEach((value) => {
    const key = hardWordKey({ word: value });
    if (key && !state.familiarMsfcWordKeys.has(key)) {
      state.familiarMsfcWordKeys.add(key);
      changed = true;
    }
  });
  return changed;
}

function markCurrentMsfcWordFamiliar() {
  if (chapterKey(currentChapter()) !== MSFC_NEW_CHAPTER_ID) return;
  const word = currentWord();
  const key = hardWordKey(word);
  if (!key) return;
  stopQueue();
  state.familiarMsfcWordKeys.add(key);
  state.readNewWordKeys.add(key);
  const nextIndex = state.currentIndex;
  rebuildStudyChapters();
  if (currentWords().length > 0) {
    state.currentIndex = Math.min(nextIndex, currentWords().length - 1);
  } else {
    state.currentChapterIndex = state.chapters.findIndex((chapter) => chapter.source_file === word.source_file);
    state.currentIndex = Math.max(0, currentWords().findIndex((entry) => hardWordKey(entry) === key));
  }
  render();
  buildQuestion();
  markPracticeSettingsChanged();
}

function migrateLegacyMsfcChapterPosition(chapterPositions, preferredChapterId = "msfc-hdbk-3697") {
  const positionEntries = Object.entries(chapterPositions || {});
  const legacyPosition = [
    [preferredChapterId, chapterPositions?.[preferredChapterId]],
    ["msfc-hdbk-3697", chapterPositions?.["msfc-hdbk-3697"]],
    ...positionEntries.filter(([key]) => key.startsWith("msfc-hdbk-3697")),
  ].find(([, wordKey]) => String(wordKey || "").trim());
  const legacyWordKey = String(legacyPosition?.[1] || "").trim().toLowerCase();
  let chapterIndex = -1;
  if (legacyWordKey) {
    chapterIndex = state.chapters.findIndex((chapter) => (
      String(chapter.source_file || "").startsWith("MSFC-HDBK-3697_")
      && (chapter.words || []).some((word) => hardWordKey(word) === legacyWordKey)
    ));
  }
  if (chapterIndex < 0) {
    chapterIndex = state.chapters.findIndex((chapter) => (
      String(chapter.source_file || "").startsWith("MSFC-HDBK-3697_")
    ));
  }
  if (chapterIndex >= 0 && legacyWordKey) {
    state.chapterWordPositions[chapterKey(state.chapters[chapterIndex])] = legacyWordKey;
  }
  return chapterIndex;
}

function markPracticeSettingsChanged() {
  state.practiceSettingsUpdatedAt = new Date().toISOString();
  state.practiceStatsDirty = true;
  savePracticeStatistics();
  updateSettingsControls();
  schedulePracticeStatsSync();
}

function practiceStatsObject() {
  return Object.fromEntries(
    [...state.practiceStats.entries()].map(([key, record]) => [key, { ...record }]),
  );
}

function savePracticeStatistics() {
  localStorage.setItem(PRACTICE_STATS_LOCAL_KEY, JSON.stringify({
    records: practiceStatsObject(),
    settings: currentPracticeSettings(),
    settingsUpdatedAt: state.practiceSettingsUpdatedAt,
    dirty: state.practiceStatsDirty,
    lastSyncAt: state.practiceStatsLastSyncAt,
  }));
}

function recordCompletedWordPractice(word, isRepeatCycle = false) {
  const key = hardWordKey(word);
  if (!key) {
    return;
  }
  const updated = incrementPracticeRecord(
    state.practiceStats.get(key),
    word.word,
    isRepeatCycle,
  );
  state.practiceStats.set(key, updated);
  state.practiceStatsDirty = true;
  savePracticeStatistics();
  renderPracticeStatistics();
  schedulePracticeStatsSync();
}

function currentWordPracticeStat() {
  return state.practiceStats.get(hardWordKey(currentWord())) || {
    practice_count: 0,
    repeat_current_count: 0,
  };
}

function renderPracticeStatistics() {
  if (!elements.statisticsList || !elements.currentWordStats) {
    return;
  }
  const current = currentWordPracticeStat();
  elements.currentWordStats.textContent = `練習 ${current.practice_count} 次 · 重複 ${current.repeat_current_count} 次`;

  const records = [...state.practiceStats.values()].filter((record) => record.practice_count > 0);
  const totalPractices = records.reduce((total, record) => total + record.practice_count, 0);
  elements.statisticsSummary.textContent = records.length > 0
    ? `(${records.length} 個單字 · ${totalPractices} 次練習)`
    : "(尚無練習紀錄)";
  const sorted = [...records].sort((first, second) => {
    if (state.practiceStatsView === "forgotten") {
      return second.repeat_current_count - first.repeat_current_count
        || second.practice_count - first.practice_count
        || first.word.localeCompare(second.word, "en");
    }
    return second.practice_count - first.practice_count
      || second.repeat_current_count - first.repeat_current_count
      || first.word.localeCompare(second.word, "en");
  });
  elements.statisticsList.innerHTML = sorted.length > 0
    ? sorted.map((record) => (
      `<div class="statistics-item">`
      + `<strong>${escapeHtml(record.word)}</strong>`
      + `<span>練習 ${record.practice_count}</span>`
      + `<span>重複 ${record.repeat_current_count}</span>`
      + `</div>`
    )).join("")
    : '<p class="sync-status">尚無練習紀錄</p>';
  const frequent = state.practiceStatsView === "frequent";
  elements.frequentStatsButton.classList.toggle("active", frequent);
  elements.forgottenStatsButton.classList.toggle("active", !frequent);
  elements.frequentStatsButton.setAttribute("aria-pressed", String(frequent));
  elements.forgottenStatsButton.setAttribute("aria-pressed", String(!frequent));
}

function setPracticeStatsView(view) {
  state.practiceStatsView = view;
  renderPracticeStatistics();
}

function updateSettingsControls() {
  elements.repeatAllToggle.checked = state.repeatAll;
  elements.repeatCurrentToggle.checked = state.repeatCurrent;
  elements.includeExamplesToggle.checked = state.includeExamples;
  elements.playbackDirectionInputs.forEach((input) => {
    input.checked = input.value === state.playbackDirection;
  });
  elements.playbackRate.value = String(state.playbackRate);
  elements.playbackRateValue.textContent = `${state.playbackRate.toFixed(1)}x`;
  elements.exampleRepeatCount.value = String(state.englishRepeatCount);
  elements.exampleRepeatCountValue.textContent = String(state.englishRepeatCount);
  elements.englishVoice.value = state.englishVoice;
  updateColorPickerTriggers();
  applyLearningColors();
  const directionLabel = state.playbackDirection === "reverse" ? "反向播放" : "正向播放";
  const voiceLabel = ENGLISH_VOICE_OPTIONS[state.englishVoice] || "男";
  elements.settingsSummary.textContent = `(${voiceLabel} · ${state.playbackRate.toFixed(1)}x · 重複 ${state.englishRepeatCount} 次 · ${directionLabel})`;
}

function applyLearningColors() {
  const root = document.documentElement;
  root.style.setProperty("--word-vowel", state.wordVowelColor);
  root.style.setProperty("--word-consonant", state.wordConsonantColor);
  root.style.setProperty("--ipa-vowel", state.ipaVowelColor);
  root.style.setProperty("--ipa-consonant", state.ipaConsonantColor);
}

let activeColorStateKey = "";

function colorOptionName(value) {
  return LEARNING_COLOR_OPTIONS.find((option) => option[1] === value)?.[0]
    || value.toUpperCase();
}

function updateColorPickerTriggers() {
  Object.entries(LEARNING_COLOR_SETTINGS).forEach(([stateKey, label]) => {
    const trigger = elements[stateKey];
    const color = state[stateKey];
    const colorName = colorOptionName(color);
    trigger.style.setProperty("--selected-color", color);
    trigger.title = `${label}：${colorName}`;
    trigger.setAttribute("aria-label", `${label}目前為${colorName}，選擇顏色`);
    trigger.setAttribute(
      "aria-expanded",
      String(activeColorStateKey === stateKey && !elements.colorPalette.hidden),
    );
  });
}

function closeColorPalette() {
  activeColorStateKey = "";
  elements.colorPalette.hidden = true;
  updateColorPickerTriggers();
}

function renderColorPaletteOptions() {
  elements.colorPaletteOptions.replaceChildren();
  LEARNING_COLOR_OPTIONS.forEach(([name, value]) => {
    const swatch = document.createElement("button");
    const selected = state[activeColorStateKey] === value;
    swatch.type = "button";
    swatch.className = `color-option${selected ? " selected" : ""}`;
    swatch.style.setProperty("--swatch-color", value);
    swatch.title = `${name} ${value.toUpperCase()}`;
    swatch.setAttribute("aria-label", name);
    swatch.setAttribute("aria-pressed", String(selected));
    swatch.addEventListener("click", () => {
      const stateKey = activeColorStateKey;
      if (!stateKey) {
        return;
      }
      state[stateKey] = value;
      closeColorPalette();
      applyLearningColors();
      markPracticeSettingsChanged();
    });
    elements.colorPaletteOptions.appendChild(swatch);
  });
}

function toggleColorPalette(stateKey) {
  if (activeColorStateKey === stateKey && !elements.colorPalette.hidden) {
    closeColorPalette();
    return;
  }
  activeColorStateKey = stateKey;
  elements.colorPaletteTitle.textContent = `${LEARNING_COLOR_SETTINGS[stateKey]}顏色`;
  elements.colorPalette.hidden = false;
  renderColorPaletteOptions();
  updateColorPickerTriggers();
}

function initializeColorPalette() {
  Object.keys(LEARNING_COLOR_SETTINGS).forEach((stateKey) => {
    elements[stateKey].addEventListener("click", () => toggleColorPalette(stateKey));
  });
  document.addEventListener("click", (event) => {
    if (
      elements.colorPalette.hidden
      || elements.colorPalette.contains(event.target)
      || event.target.closest(".color-picker-trigger")
    ) {
      return;
    }
    closeColorPalette();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !elements.colorPalette.hidden) {
      closeColorPalette();
    }
  });
}

function compactPracticeStatsSnapshot() {
  const records = [...state.practiceStats.values()]
    .filter((record) => record.practice_count > 0)
    .sort((first, second) => first.word.localeCompare(second.word, "en"))
    .map((record) => [
      record.word,
      record.practice_count,
      record.repeat_current_count,
      record.last_practiced_at,
    ]);
  return JSON.stringify({
    v: 2,
    u: new Date().toISOString(),
    r: records,
    s: currentPracticeSettings(),
    su: state.practiceSettingsUpdatedAt,
  });
}

function practiceStatsPayload(passcode) {
  return {
    passcode,
    status: "practice_stats",
    added_at: new Date().toISOString(),
    source_chapter: "practice_statistics",
    source_id: "practice_statistics",
    id: "practice_statistics",
    word: PRACTICE_STATS_SENTINEL_WORD,
    pronunciation: "",
    chinese_meaning: "",
    example_1_en: "",
    example_1_zh: "",
    example_2_en: "",
    example_2_zh: "",
    category: "system",
    difficulty: "",
    review_count: "0",
    last_review_date: "",
    note: compactPracticeStatsSnapshot(),
  };
}

function schedulePracticeStatsSync() {
  if (!state.practiceStatsDirty || state.practiceStatsSyncTimer || !state.hardWordsWriteUrl) {
    return;
  }
  const sinceLastSync = Date.now() - state.practiceStatsLastSyncAt;
  const waitForThrottle = Math.max(0, PRACTICE_STATS_MIN_SYNC_INTERVAL_MS - sinceLastSync);
  const delay = Math.max(PRACTICE_STATS_SYNC_DELAY_MS, waitForThrottle);
  state.practiceStatsSyncTimer = window.setTimeout(() => {
    state.practiceStatsSyncTimer = null;
    syncPracticeStatistics(false);
  }, delay);
}

async function syncPracticeStatistics(promptForPasscode = true) {
  if (!state.hardWordsWriteUrl) {
    setCloudSyncStatus("尚未設定雲端同步");
    return;
  }
  const passcode = promptForPasscode
    ? getHardWordsPasscode()
    : localStorage.getItem(HARD_WORDS_PASSCODE_KEY) || "";
  if (!passcode) {
    setCloudSyncStatus("點選同步按鈕以設定同步密碼");
    return;
  }
  if (state.practiceStatsSyncTimer) {
    window.clearTimeout(state.practiceStatsSyncTimer);
    state.practiceStatsSyncTimer = null;
  }
  elements.syncStatsButton.disabled = true;
  elements.syncSettingsButton.disabled = true;
  setCloudSyncStatus("同步中...");
  try {
    if (promptForPasscode) {
      await refreshCloudState(false, true).catch(() => null);
    }
    await postClientPayload(practiceStatsPayload(passcode));
    state.practiceStatsDirty = false;
    state.practiceStatsLastSyncAt = Date.now();
    savePracticeStatistics();
    await new Promise((resolve) => window.setTimeout(resolve, 400));
    await refreshCloudState(false, true).catch(() => null);
    await syncPendingImportantExamples(false);
    setCloudSyncStatus("已同步最新資料");
  } catch (error) {
    state.practiceStatsDirty = true;
    savePracticeStatistics();
    setCloudSyncStatus("同步失敗，將稍後重試");
    schedulePracticeStatsSync();
  } finally {
    elements.syncStatsButton.disabled = false;
    elements.syncSettingsButton.disabled = false;
  }
}

function setCloudSyncStatus(message) {
  elements.statisticsSyncStatus.textContent = message;
  elements.settingsSyncStatus.textContent = message;
}

function sendPracticeStatisticsOnPageHide() {
  const passcode = localStorage.getItem(HARD_WORDS_PASSCODE_KEY) || "";
  if (!state.practiceStatsDirty || !state.hardWordsWriteUrl || !passcode || !navigator.sendBeacon) {
    return;
  }
  const body = new Blob(
    [JSON.stringify(practiceStatsPayload(passcode))],
    { type: "text/plain;charset=utf-8" },
  );
  navigator.sendBeacon(state.hardWordsWriteUrl, body);
}

function handleAudioEnded() {
  const segment = currentQueueSegment();
  if (segment.completesWord) {
    recordCompletedWordPractice(segment.practiceWord, segment.isRepeatCycle);
  } else if (state.directPlayback?.word) {
    recordCompletedWordPractice(
      state.directPlayback.word,
      state.directPlayback.isRepeatCycle,
    );
    state.directPlayback = null;
  }
  playNextQueueSegment();
}

function finishQueue() {
  if (state.isChapterPlayback) {
    state.isChapterPlayback = false;
    releaseWakeLock();
    updateMediaSessionPlaybackState("none");
    return;
  }
  if (state.repeatCurrent) {
    scheduleCurrentWordRepeat();
    return;
  }
  scheduleNextWord();
}

function scheduleCurrentWordRepeat() {
  state.playbackQueue = [];
  state.queueIndex = 0;
  state.isPaused = false;
  state.pausedQueueIndex = 0;
  state.queueTimer = window.setTimeout(() => {
    state.queueTimer = null;
    playCurrent(true);
  }, REPEAT_CURRENT_DELAY_MS);
}

function scheduleNextWord() {
  state.playbackQueue = [];
  state.queueIndex = 0;
  state.isPaused = false;
  state.pausedQueueIndex = 0;
  state.queueTimer = window.setTimeout(() => {
    state.queueTimer = null;
    const autoplay = state.repeatAll;
    nextWord(autoplay);
    if (!autoplay) {
      releaseWakeLock();
      updateMediaSessionPlaybackState("none");
    }
  }, WORD_GROUP_DELAY_MS);
}

function stopQueue() {
  if (state.queueTimer) {
    window.clearTimeout(state.queueTimer);
    state.queueTimer = null;
  }
  state.playbackQueue = [];
  state.queueIndex = 0;
  state.isPaused = false;
  state.pausedQueueIndex = 0;
  state.isChapterPlayback = false;
  state.directPlayback = null;
  state.wantsWakeLock = false;
  releaseWakeLock();
  updateMediaSessionPlaybackState("none");
  elements.audioPlayer.pause();
}

function playDirectAudio(src, language, tracking = null) {
  stopQueue();
  state.directPlayback = tracking;
  const playbackLanguage = language === true ? "en" : language === false ? "zh" : language;
  elements.audioPlayer.src = resolveAssetPath(src);
  applyPlaybackRate({ language: playbackLanguage || "en" });
  requestWakeLock();
  updateMediaSession();
  elements.audioPlayer.play().catch(() => {
    showPlaybackError("瀏覽器無法播放音訊。");
  });
}

async function requestWakeLock() {
  state.wantsWakeLock = true;
  if (!("wakeLock" in navigator) || state.wakeLock) {
    return;
  }
  try {
    state.wakeLock = await navigator.wakeLock.request("screen");
    state.wakeLock.addEventListener("release", () => {
      state.wakeLock = null;
    });
  } catch (error) {
    state.wakeLock = null;
  }
}

function releaseWakeLock() {
  state.wantsWakeLock = false;
  if (!state.wakeLock) {
    return;
  }
  state.wakeLock.release().catch(() => {});
  state.wakeLock = null;
}

function setupMediaSession() {
  if (!("mediaSession" in navigator) || state.mediaSessionReady) {
    return;
  }
  state.mediaSessionReady = true;
  navigator.mediaSession.setActionHandler("play", () => {
    resumeOrPlayCurrent();
  });
  navigator.mediaSession.setActionHandler("pause", pausePlayback);
  navigator.mediaSession.setActionHandler("nexttrack", () => {
    stopQueue();
    nextWord(true);
  });
  navigator.mediaSession.setActionHandler("previoustrack", () => {
    stopQueue();
    previousWord();
    playCurrent();
  });
}

function updateMediaSession() {
  setPlaybackStatus("playing");
  if (!("mediaSession" in navigator) || !("MediaMetadata" in window)) {
    return;
  }
  const chapter = currentChapter();
  const word = currentWord();
  navigator.mediaSession.metadata = new MediaMetadata({
    title: word.word || "EVD Vocabulary",
    artist: word.chinese_meaning || chapter.title || "",
    album: chapter.title || "EVD Vocabulary",
  });
  updateMediaSessionPlaybackState("playing");
}

function updateMediaSessionPlaybackState(playbackState) {
  setPlaybackStatus(playbackState);
  if ("mediaSession" in navigator) {
    navigator.mediaSession.playbackState = playbackState;
  }
}

function setPlaybackStatus(playbackState) {
  const isPlaying = playbackState === "playing";
  elements.playButton.classList.toggle("active", isPlaying);
  elements.playButton.setAttribute("aria-pressed", String(isPlaying));
  elements.playButton.textContent = isPlaying ? "暫停" : "播放";
}

function pausePlayback() {
  if (state.queueTimer) {
    window.clearTimeout(state.queueTimer);
    state.queueTimer = null;
  }
  if (state.playbackQueue.length > 0) {
    state.isPaused = true;
    state.pausedQueueIndex = Math.max(0, state.queueIndex - 1);
  }
  elements.audioPlayer.pause();
  releaseWakeLock();
  updateMediaSessionPlaybackState("paused");
}

function nextWord(autoplay = false) {
  const words = currentWords();
  const nextIndex = playbackIndex(
    state.currentIndex,
    words.length,
    state.playbackDirection,
    1,
    state.repeatAll,
  );
  if (nextIndex < 0 || (nextIndex === state.currentIndex && !state.repeatAll)) {
    return;
  }
  state.currentIndex = nextIndex;
  render();
  markPracticeSettingsChanged();
  if (autoplay) {
    playCurrent();
  }
}

function previousWord() {
  const previousIndex = playbackIndex(
    state.currentIndex,
    currentWords().length,
    state.playbackDirection,
    -1,
    true,
  );
  if (previousIndex < 0) {
    return;
  }
  state.currentIndex = previousIndex;
  render();
  markPracticeSettingsChanged();
}

function resolveAssetPath(path) {
  if (!path) {
    return "";
  }
  const normalized = path.replaceAll("\\", "/");
  if (window.location.pathname.includes("/output/") && normalized.startsWith("output/")) {
    return normalized.replace(/^output\//, "");
  }
  if (window.location.pathname.includes("/web/") && normalized.startsWith("output/")) {
    return `../${normalized}`;
  }
  return normalized;
}

function buildQuestion(focusInput = false) {
  const isAvionicsLesson = currentChapter().source_file === AVIONICS_LESSON_SOURCE;
  const lessonStage = currentWord().learning_stage || "word";
  const candidates = isAvionicsLesson
    ? buildLessonRecallCandidates(currentWords(), lessonStage)
    : buildClozeCandidates(currentWords());
  if (candidates.length === 0) {
    state.practice.current = null;
    elements.questionMode.textContent = "英文例句填空";
    elements.questionText.textContent = "本章節沒有可用的填空例句";
    elements.questionHint.textContent = "";
    elements.clozeAnswerInput.value = "";
    elements.clozeAnswerInput.disabled = true;
    elements.submitAnswerButton.disabled = true;
    elements.answerFeedback.textContent = "";
    return;
  }
  const candidate = candidates[Math.floor(Math.random() * candidates.length)];
  state.practice.current = {
    word: candidate.word,
    correctAnswer: candidate.answer,
    source: findVocabularySource(candidate.word, state.chapters),
    tense: candidate.word?.[`example_${candidate.exampleIndex}_tense`] || {},
  };
  elements.questionMode.textContent = isAvionicsLesson
    ? (lessonStage === "sentence" ? "依中文提示寫出完整句子" : "依中文提示寫出單字或片語")
    : "請依中文提示填空";
  elements.questionText.textContent = candidate.clozeText;
  elements.questionHint.textContent = candidate.hint;
  elements.answerFeedback.textContent = "";
  elements.answerFeedback.className = "feedback";
  elements.clozeAnswerInput.value = "";
  elements.clozeAnswerInput.disabled = false;
  elements.submitAnswerButton.disabled = false;
  if (focusInput) {
    elements.clozeAnswerInput.focus();
  }
}

function answerQuestion(answer) {
  const current = state.practice.current;
  if (!current) {
    return;
  }
  state.practice.attempts += 1;
  const sourceText = !current.source ? "" : current.word.learning_stage === "sentence"
    ? `（出處：${current.source.chapterTitle}，第 ${current.source.wordIndex} 項）`
    : `（出處：${current.source.chapterTitle}，第 ${current.source.wordIndex} 個單字）`;
  if (isCorrectClozeAnswer(answer, current.correctAnswer)) {
    state.practice.correct += 1;
    elements.answerFeedback.textContent = `答對${sourceText}`;
    elements.answerFeedback.className = "feedback correct";
  } else {
    const formalWords = state.chapters
      .filter((chapter) => !chapter.is_hard_words)
      .flatMap((chapter) => chapter.words || []);
    const closest = findClosestVocabularyMatch(answer, formalWords);
    const grammarExplanation = describeVerbAnswerRequirement(
      answer,
      current.correctAnswer,
      current.tense,
    ) || describePluralAnswerRequirement(answer, current.correctAnswer, current.tense);
    const highlightDifferences = calculateSpellingSimilarity(answer, current.correctAnswer)
      >= ANSWER_DIFFERENCE_HIGHLIGHT_THRESHOLD;
    renderWrongAnswerFeedback(
      answer,
      current.correctAnswer,
      sourceText,
      closest,
      grammarExplanation,
      highlightDifferences,
    );
    elements.answerFeedback.className = "feedback wrong";
  }
  elements.clozeAnswerInput.disabled = true;
  elements.submitAnswerButton.disabled = true;
  elements.nextQuestionButton.focus();
  updatePracticeScore();
  saveProgress();
}

function renderWrongAnswerFeedback(
  input,
  correctAnswer,
  sourceText,
  closest,
  grammarExplanation,
  highlightDifferences,
) {
  elements.answerFeedback.textContent = "";
  elements.answerFeedback.append(document.createTextNode("答錯，答案是 "));
  if (!highlightDifferences) {
    elements.answerFeedback.append(document.createTextNode(correctAnswer));
  } else {
    buildSuggestionSegments(input, correctAnswer).forEach((segment) => {
      if (!segment.changed) {
        elements.answerFeedback.append(document.createTextNode(segment.text));
        return;
      }
      const difference = document.createElement("strong");
      difference.className = "suggestion-difference";
      difference.textContent = segment.text;
      elements.answerFeedback.append(difference);
    });
  }
  elements.answerFeedback.append(document.createTextNode(sourceText));
  if (grammarExplanation) {
    const explanationLine = document.createElement("span");
    explanationLine.className = "grammar-explanation";
    explanationLine.textContent = grammarExplanation;
    elements.answerFeedback.append(explanationLine);
    return;
  }
  if (!closest) {
    return;
  }
  const suggestionLine = document.createElement("span");
  suggestionLine.className = "suggestion-line";
  const inputText = String(input).trim();
  const meaning = closest.word.chinese_meaning || "無中文意思";
  suggestionLine.textContent = closest.similarity === 100
    ? `你輸入的「${inputText}」是：${meaning}`
    : `你輸入的 ${inputText} 可能是 ${closest.word.word}：${meaning}`;
  elements.answerFeedback.append(suggestionLine);
}

function submitCurrentAnswer() {
  answerQuestion(elements.clozeAnswerInput.value);
}

function updatePracticeScore() {
  elements.practiceScore.textContent = `(正確率${state.practice.correct}/${state.practice.attempts})`;
}

function applyPlaybackRate(segment = currentQueueSegment()) {
  const rate = segment.language === "en" ? state.playbackRate : 1;
  elements.audioPlayer.playbackRate = rate;
  elements.playbackRate.value = String(state.playbackRate);
  elements.playbackRateValue.textContent = `${state.playbackRate.toFixed(1)}x`;
  elements.exampleRepeatCount.value = String(state.englishRepeatCount);
  elements.exampleRepeatCountValue.textContent = String(state.englishRepeatCount);
  elements.includeExamplesToggle.checked = state.includeExamples;
}

function currentQueueSegment() {
  return state.playbackQueue[Math.max(0, state.queueIndex - 1)] || { language: "en" };
}

function showPlaybackError(message) {
  elements.answerFeedback.textContent = message;
  elements.answerFeedback.className = "feedback wrong";
}

function saveProgress() {
  if (!state.data) {
    return;
  }
  const key = `evd-progress-${state.data.date}`;
  localStorage.setItem(
    key,
    JSON.stringify({
      currentChapterId: chapterKey(currentChapter()),
      currentWordKey: hardWordKey(currentWord()),
      currentChapterIndex: state.currentChapterIndex,
      currentIndex: state.currentIndex,
      chapterProgress: state.chapterProgress,
      chapterWordPositions: state.chapterWordPositions,
      practice: state.practice,
    }),
  );
}

function restoreProgress() {
  const key = `evd-progress-${state.data.date}`;
  const raw = localStorage.getItem(key);
  if (!raw) {
    return;
  }
  try {
    const saved = JSON.parse(raw);
    const savedChapterId = String(saved.currentChapterId || "");
    const chapterIndex = state.chapters.findIndex((chapter) => chapterKey(chapter) === savedChapterId);
    state.currentChapterIndex = chapterIndex >= 0
      ? chapterIndex
      : Math.min(saved.currentChapterIndex || 0, state.chapters.length - 1);
    const wordIndex = currentWords().findIndex((word) => hardWordKey(word) === saved.currentWordKey);
    state.currentIndex = wordIndex >= 0
      ? wordIndex
      : Math.max(0, Math.min(saved.currentIndex || 0, currentWords().length - 1));
    state.chapterProgress = saved.chapterProgress || {};
    state.chapterWordPositions = saved.chapterWordPositions || {};
    state.practice.attempts = saved.practice?.attempts || 0;
    state.practice.correct = saved.practice?.correct || 0;
  } catch (error) {
    localStorage.removeItem(key);
  }
}

function clampRepeatCount(value) {
  return Math.min(5, Math.max(1, Number(value) || DEFAULT_ENGLISH_REPEAT_COUNT));
}

function escapeHtml(value) {
  return String(value || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function renderWordWithVowels(value) {
  return vowelHighlightSegments(value).map((segment) => (
    segment.isVowel
      ? `<span class="word-vowel">${escapeHtml(segment.text)}</span>`
      : escapeHtml(segment.text)
  )).join("");
}

function renderPronunciation(word) {
  if (shouldHidePronunciation(word?.word)) {
    return "";
  }
  return ipaVowelHighlightSegments(word?.pronunciation).map((segment) => (
    segment.isVowel
      ? `<span class="pronunciation-vowel">${escapeHtml(segment.text)}</span>`
      : escapeHtml(segment.text)
  )).join("");
}

function highlightExampleText(text, target, tenseHighlights = []) {
  const value = String(text || "");
  const keyword = String(target || "").trim();
  if (!value) {
    return "";
  }
  const ranges = [];
  if (keyword) {
    findTargetPhraseMatches(value, keyword).forEach((match) => {
      ranges.push({ start: match.start, end: match.end, className: "example-target" });
    });
  }
  findLiteralHighlightRanges(value, tenseHighlights).forEach((range) => {
    ranges.push({ ...range, className: "tense-target" });
  });
  if (ranges.length === 0) {
    return escapeHtml(value);
  }
  return renderHighlightedRanges(value, ranges);
}

function renderHighlightedRanges(value, ranges) {
  const boundaries = Array.from(new Set([
    0,
    value.length,
    ...ranges.flatMap((range) => [range.start, range.end]),
  ])).filter((index) => index >= 0 && index <= value.length).sort((first, second) => first - second);
  let html = "";
  for (let index = 0; index < boundaries.length - 1; index += 1) {
    const start = boundaries[index];
    const end = boundaries[index + 1];
    const text = value.slice(start, end);
    if (!text) {
      continue;
    }
    const classNames = Array.from(new Set(
      ranges
        .filter((range) => start >= range.start && end <= range.end)
        .map((range) => range.className),
    ));
    const escaped = escapeHtml(text);
    html += classNames.length > 0
      ? `<span class="${classNames.join(" ")}">${escaped}</span>`
      : escaped;
  }
  return html;
}

function renderTranslationWithTense(translation, tense) {
  const value = String(translation || "");
  const verbRanges = findChineseVerbHighlightRanges(value, tense?.highlights);
  const text = verbRanges.length > 0
    ? renderHighlightedRanges(value, verbRanges.map((range) => ({ ...range, className: "translation-verb" })))
    : escapeHtml(value);
  const translationHtml = `<span class="translation-text">${text}</span>`;
  const name = String(tense?.display_name_zh || tense?.name_zh || "").trim();
  const formula = String(tense?.display_formula || tense?.formula || "").trim();
  if (!name || !formula) {
    return translationHtml;
  }
  return `${translationHtml}<br><span class="tense-note">(${escapeHtml(name)}&#65306;${escapeHtml(formula)})</span>`;
}

function formatExampleSource(source) {
  if (!source) {
    return "來源待確認";
  }
  const attribution = String(source.attribution || "來源").trim();
  const documentName = String(source.document || "").replace(/\.(?:pdf|docx)$/i, "").trim();
  const section = String(source.section || "").trim();
  const page = String(source.page || "").trim();
  const location = [documentName, section].filter(Boolean).join(" · ");
  return `${attribution}｜${location}${page ? ` · p. ${page}` : ""}`;
}

elements.playButton.addEventListener("click", togglePlayback);
elements.nextButton.addEventListener("click", () => {
  stopQueue();
  nextWord(true);
});
elements.previousButton.addEventListener("click", () => {
  stopQueue();
  previousWord();
  playCurrent();
});
elements.chapterSelect.addEventListener("change", (event) => {
  selectChapter(event.target.value, true);
});
elements.repeatAllToggle.addEventListener("change", (event) => {
  state.repeatAll = event.target.checked;
  markPracticeSettingsChanged();
});
elements.repeatCurrentToggle.addEventListener("change", (event) => {
  state.repeatCurrent = event.target.checked;
  markPracticeSettingsChanged();
});
elements.includeExamplesToggle.addEventListener("change", (event) => {
  state.includeExamples = event.target.checked;
  updateMasteredControls();
  markPracticeSettingsChanged();
});
elements.playbackDirectionInputs.forEach((input) => {
  input.addEventListener("change", (event) => {
    if (!event.target.checked) {
      return;
    }
    stopQueue();
    state.playbackDirection = event.target.value === "reverse" ? "reverse" : "forward";
    render();
    markPracticeSettingsChanged();
  });
});
elements.englishVoice.addEventListener("change", (event) => {
  const selectedVoice = String(event.target.value || "");
  if (!Object.hasOwn(ENGLISH_VOICE_OPTIONS, selectedVoice)) {
    return;
  }
  stopQueue();
  state.englishVoice = selectedVoice;
  render();
  markPracticeSettingsChanged();
});
elements.playbackRate.addEventListener("input", (event) => {
  state.playbackRate = Number(event.target.value);
  applyPlaybackRate();
  markPracticeSettingsChanged();
});
elements.exampleRepeatCount.addEventListener("input", (event) => {
  state.englishRepeatCount = clampRepeatCount(event.target.value);
  applyPlaybackRate();
  updateMasteredControls();
  markPracticeSettingsChanged();
});
initializeColorPalette();
elements.toggleMeaningButton.addEventListener("click", () => {
  state.hideMeaning = !state.hideMeaning;
  elements.toggleMeaningButton.textContent = state.hideMeaning ? "顯示中文" : "隱藏中文";
  render();
});
elements.nextQuestionButton.addEventListener("click", () => buildQuestion(true));
elements.submitAnswerButton.addEventListener("click", submitCurrentAnswer);
elements.clozeAnswerInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !elements.submitAnswerButton.disabled) {
    event.preventDefault();
    submitCurrentAnswer();
  }
});
document.addEventListener("keydown", (event) => {
  if (event.repeat || event.ctrlKey || event.altKey || event.metaKey) return;
  if (elements.objectReferenceDialog.open) return;
  const target = event.target;
  if (target instanceof Element && target.closest("input, textarea, select, [contenteditable]")) return;
  if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
    event.preventDefault();
    (event.key === "ArrowLeft" ? elements.previousButton : elements.nextButton).click();
    return;
  }
  if (event.code !== "Space") return;
  if (target instanceof Element && target.closest("button, a")) return;
  event.preventDefault();
  togglePlayback();
});
elements.hardWordButton.addEventListener("click", toggleHardWord);
elements.familiarMsfcButton.addEventListener("click", markCurrentMsfcWordFamiliar);
elements.objectReferenceHelp.addEventListener("click", () => {
  const reference = OBJECT_REFERENCES[hardWordKey(currentWord())];
  if (reference) showObjectReference(reference);
});
elements.closeObjectReferenceDialog.addEventListener("click", () => elements.objectReferenceDialog.close());
elements.masteredWordToggle.addEventListener("change", toggleMasteredWord);
elements.frequentStatsButton.addEventListener("click", () => setPracticeStatsView("frequent"));
elements.forgottenStatsButton.addEventListener("click", () => setPracticeStatsView("forgotten"));
elements.syncStatsButton.addEventListener("click", () => syncPracticeStatistics(true));
elements.syncSettingsButton.addEventListener("click", () => syncPracticeStatistics(true));
elements.exampleOneImportant.addEventListener("change", (event) => {
  toggleImportantExample(1, event.target.checked);
});
elements.exampleTwoImportant.addEventListener("change", (event) => {
  toggleImportantExample(2, event.target.checked);
});
elements.audioPlayer.addEventListener("ended", handleAudioEnded);
elements.audioPlayer.addEventListener("loadedmetadata", () => applyPlaybackRate());
elements.audioPlayer.addEventListener("play", () => applyPlaybackRate());
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && state.wantsWakeLock) {
    requestWakeLock();
  }
  if (document.visibilityState === "visible") {
    refreshCloudState(false, true).catch(() => {});
    syncPendingImportantExamples(false);
    if (state.practiceStatsDirty) {
      syncPracticeStatistics(false);
    }
  } else {
    sendPracticeStatisticsOnPageHide();
  }
});
window.addEventListener("pagehide", sendPracticeStatisticsOnPageHide);
window.addEventListener("online", () => {
  refreshCloudState(false, true).catch(() => {});
  syncPendingImportantExamples(false);
  if (state.practiceStatsDirty) {
    syncPracticeStatistics(false);
  }
});

loadDailyData()
  .then((data) => {
    state.data = data;
    state.baseChapters = normalizeData(data);
    rebuildStudyChapters();
    state.hardWordsWriteUrl = data.hard_words?.write_url || "";
    Object.entries(data.mastery?.statuses || {}).forEach(([wordKey, status]) => {
      state.masteredWordStatuses.set(hardWordKey({ word: wordKey }), status);
    });
    restoreHardWordsLocalState();
    restoreMasteredLocalState();
    restoreImportantExamplesLocalState();
    restoreProgress();
    restorePracticeState(
      data.practice_stats?.records || {},
      data.practice_stats?.settings || {},
      data.practice_stats?.settings_updated_at || "",
    );
    setupMediaSession();
    applyPlaybackRate();
    render();
    buildQuestion();
    updatePracticeScore();
    refreshCloudState(false, true).catch(() => {});
    syncPendingImportantExamples(false);
  })
  .catch((error) => {
    elements.wordText.textContent = "無法載入單字資料";
    elements.meaningText.textContent = error.message;
  });
