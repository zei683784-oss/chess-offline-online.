import { secureStorage } from '../security/crypto.js';

const LANG_KEY = 'lang';

export const dictionaries = {
  en: {
    // App & branding
    'app.title': 'Royal Chess',
    'app.subtitle': 'Offline & Tactics Companion',
    'app.credit': 'Developed by Zein Ali',
    'app.version': 'Version {version}',
    'app.loading': 'Preparing board…',
    'app.skipHint': 'Tap anywhere to skip',

    // Navigation & common actions
    'nav.back': 'Back',
    'nav.close': 'Close',
    'nav.cancel': 'Cancel',
    'nav.confirm': 'Confirm',
    'nav.menu': 'Main Menu',
    'nav.settings': 'About & Settings',
    'action.langSwitch': 'عربي',
    'action.langSwitchAria': 'Switch language to Arabic',
    'action.soundOnAria': 'Sound enabled. Tap to mute',
    'action.soundOffAria': 'Sound muted. Tap to enable',
    'action.settingsAria': 'Open About and Settings',
    'action.on': 'On',
    'action.off': 'Off',

    // Main menu
    'menu.playAi': 'Play vs AI',
    'menu.playAiDesc': '5 difficulty levels • Offline',
    'menu.learn': 'Learn & Tactics',
    'menu.learnDesc': 'Lessons and chess puzzles',
    'menu.online': 'Online Multiplayer',
    'menu.onlineDesc': 'Play against friends anywhere',
    'menu.local': 'Hotspot / Local Wi-Fi',
    'menu.localDesc': 'Local peer-to-peer matches',
    'menu.comingSoon': 'Coming Soon',
    'menu.resume': 'Resume Game',
    'menu.resumeDesc': '{level} • {moves} moves',

    // Play vs AI setup sheet
    'setup.title': 'Play vs AI',
    'setup.levelLabel': 'Difficulty level',
    'setup.sideLabel': 'Choose your side',
    'setup.start': 'Start Match',
    'level.beginner': 'Beginner',
    'level.beginnerSub': 'ELO ~600',
    'level.casual': 'Casual',
    'level.casualSub': 'ELO ~1000',
    'level.intermediate': 'Intermediate',
    'level.intermediateSub': 'ELO ~1400',
    'level.advanced': 'Advanced',
    'level.advancedSub': 'ELO ~1800',
    'level.master': 'Master',
    'level.masterSub': 'ELO ~2200',
    'side.white': 'White',
    'side.black': 'Black',
    'side.random': 'Random',

    // Game screen
    'game.title': 'Chess Match',
    'game.placeholderTitle': 'Board Coming in Step 2',
    'game.placeholderDesc':
      'The interactive chessboard, chess.js rules engine, and offline AI will be connected here.',
    'game.selectedLevel': 'Level: {level}',
    'game.selectedSide': 'Side: {side}',
    'game.backToMenu': 'Back to Menu',
    'game.boardLabel': 'Chessboard',
    'game.you': 'You',
    'game.ai': 'AI ({level})',
    'game.yourTurn': 'Your turn',
    'game.aiThinking': 'AI is thinking…',
    'game.check': 'Check!',
    'game.whiteTurn': 'White to move',
    'game.blackTurn': 'Black to move',
    'game.undo': 'Undo',
    'game.restart': 'Restart',
    'game.resign': 'Resign',
    'game.history': 'History',
    'game.historyTitle': 'Move History',
    'game.noMoves': 'No moves yet.',
    'game.captured': 'Captured',
    'game.promoteTitle': 'Promote pawn to',
    'piece.q': 'Queen',
    'piece.r': 'Rook',
    'piece.b': 'Bishop',
    'piece.n': 'Knight',
    'game.overTitle': 'Game Over',
    'game.youWin': 'Victory!',
    'game.youLose': 'Defeat',
    'game.draw': 'Draw',
    'game.whiteWon': 'White wins',
    'game.blackWon': 'Black wins',
    'game.checkmate': 'Checkmate',
    'game.stalemate': 'Stalemate',
    'game.insufficient': 'Insufficient material',
    'game.threefold': 'Threefold repetition',
    'game.fiftyMove': '50-move rule',
    'game.resigned': 'Resigned',
    'game.rematch': 'Rematch',
    'game.mainMenu': 'Main Menu',
    'game.leaveTitle': 'Leave match?',
    'game.leaveDesc': 'Your current game is saved automatically and can be resumed from the menu.',
    'game.leaveConfirm': 'Leave & Save',
    'game.stay': 'Stay',
    'game.resignTitle': 'Resign match?',
    'game.resignDesc': 'You will forfeit this game and clear the saved match.',
    'game.resignConfirm': 'Resign',
    'game.restartTitle': 'Restart match?',
    'game.restartDesc': 'This clears the current match and starts a fresh game with the same settings.',
    'game.restartConfirm': 'Restart',

    // Placeholder Learn screen
    'learn.title': 'Learn & Tactics',
    'learn.placeholderTitle': 'Lessons Coming in Step 3',
    'learn.placeholderDesc':
      'Interactive chess fundamentals and tactical puzzles will appear here in the next milestone.',

    // About & Settings panel
    'about.title': 'About & Settings',
    'about.preferences': 'Preferences',
    'about.language': 'Language',
    'about.languageHint': 'Arabic (RTL) or English (LTR)',
    'about.languageValue': 'English',
    'about.boardTheme': 'Board Theme',
    'about.boardThemeHint': 'Visual style for the chessboard',
    'theme.obsidianGold': 'Obsidian Gold',
    'theme.classicWalnut': 'Classic Walnut',
    'theme.slateBlue': 'Slate Blue',
    'about.sound': 'Sound Effects',
    'about.soundHint': 'Synthesized Web Audio feedback',
    'about.haptics': 'Haptics',
    'about.hapticsHint': 'Subtle vibration on touch devices',
    'about.storage': 'Local Storage',
    'about.encryptedBadge': 'Encrypted (AES-GCM-256)',
    'about.plainBadge': 'Plain Mode',
    'about.encryptedNote':
      'Local settings and saved data are encrypted with a non-extractable device key in IndexedDB to deter casual inspection and tampering. This does not protect against code inspection or device compromise.',
    'about.plainNote':
      'Web Crypto or IndexedDB is unavailable in this browser context. Data is stored in plain mode (not encrypted).',
    'about.memoryNote':
      'Persistent storage is unavailable. Settings are kept in memory for this session only.',
    'about.dataSection': 'Data Management',
    'about.reset': 'Reset All Data',
    'about.resetHint': 'Clears saved preferences and returns defaults',
    'about.resetConfirmTitle': 'Reset all data?',
    'about.resetConfirmDesc':
      'This will erase all locally stored settings and saved state. This action cannot be undone.',
    'about.resetConfirmAction': 'Reset Data',
    'about.authorLabel': 'Author',
    'about.authorValue': 'Zein Ali (زين علي)',
  },
  ar: {
    // App & branding
    'app.title': 'الشطرنج الملكي',
    'app.subtitle': 'رفيق اللعب والتكتيك بدون إنترنت',
    'app.credit': 'تم التطوير بواسطة زين علي',
    'app.version': 'الإصدار {version}',
    'app.loading': 'جارٍ تجهيز الرقعة…',
    'app.skipHint': 'اضغط في أي مكان للتخطي',

    // Navigation & common actions
    'nav.back': 'رجوع',
    'nav.close': 'إغلاق',
    'nav.cancel': 'إلغاء',
    'nav.confirm': 'تأكيد',
    'nav.menu': 'القائمة الرئيسية',
    'nav.settings': 'حول والإعدادات',
    'action.langSwitch': 'EN',
    'action.langSwitchAria': 'Switch language to English',
    'action.soundOnAria': 'الصوت مفعّل. اضغط للكتم',
    'action.soundOffAria': 'الصوت مكتوم. اضغط للتفعيل',
    'action.settingsAria': 'فتح حول والإعدادات',
    'action.on': 'مفعّل',
    'action.off': 'معطّل',

    // Main menu
    'menu.playAi': 'العب ضد الذكاء الاصطناعي',
    'menu.playAiDesc': '5 مستويات صعوبة • بدون إنترنت',
    'menu.learn': 'تعلّم وتكتيكات',
    'menu.learnDesc': 'دروس وألغاز شطرنج',
    'menu.online': 'لعب عبر الإنترنت',
    'menu.onlineDesc': 'العب مع الأصدقاء في أي مكان',
    'menu.local': 'نقطة اتصال / واي فاي محلي',
    'menu.localDesc': 'مباريات محلية مباشرة',
    'menu.comingSoon': 'قريباً',
    'menu.resume': 'استئناف المباراة',
    'menu.resumeDesc': '{level} • {moves} نقلة',

    // Play vs AI setup sheet
    'setup.title': 'العب ضد الذكاء الاصطناعي',
    'setup.levelLabel': 'مستوى الصعوبة',
    'setup.sideLabel': 'اختر لونك',
    'setup.start': 'ابدأ المباراة',
    'level.beginner': 'مبتدئ',
    'level.beginnerSub': 'ELO ~600',
    'level.casual': 'هاوٍ',
    'level.casualSub': 'ELO ~1000',
    'level.intermediate': 'متوسط',
    'level.intermediateSub': 'ELO ~1400',
    'level.advanced': 'متقدم',
    'level.advancedSub': 'ELO ~1800',
    'level.master': 'أستاذ',
    'level.masterSub': 'ELO ~2200',
    'side.white': 'الأبيض',
    'side.black': 'الأسود',
    'side.random': 'عشوائي',

    // Game screen
    'game.title': 'مباراة الشطرنج',
    'game.placeholderTitle': 'الرقعة قادمة في الخطوة 2',
    'game.placeholderDesc':
      'سيتم ربط رقعة الشطرنج التفاعلية ومحرك القواعد chess.js والذكاء الاصطناعي المحلي هنا.',
    'game.selectedLevel': 'المستوى: {level}',
    'game.selectedSide': 'اللون: {side}',
    'game.backToMenu': 'العودة إلى القائمة',
    'game.boardLabel': 'رقعة الشطرنج',
    'game.you': 'أنت',
    'game.ai': 'الذكاء ({level})',
    'game.yourTurn': 'دورك للعب',
    'game.aiThinking': 'الذكاء الاصطناعي يفكر…',
    'game.check': 'كش!',
    'game.whiteTurn': 'دور الأبيض',
    'game.blackTurn': 'دور الأسود',
    'game.undo': 'تراجع',
    'game.restart': 'إعادة',
    'game.resign': 'انسحاب',
    'game.history': 'السجل',
    'game.historyTitle': 'سجل النقلات',
    'game.noMoves': 'لا توجد نقلات بعد.',
    'game.captured': 'القطع المأسورة',
    'game.promoteTitle': 'ترقية البيدق إلى',
    'piece.q': 'وزير',
    'piece.r': 'رخ',
    'piece.b': 'فيل',
    'piece.n': 'حصان',
    'game.overTitle': 'انتهت المباراة',
    'game.youWin': 'فوز رائع!',
    'game.youLose': 'خسارة',
    'game.draw': 'تعادل',
    'game.whiteWon': 'فاز الأبيض',
    'game.blackWon': 'فاز الأسود',
    'game.checkmate': 'كش ملك',
    'game.stalemate': 'خنق (تعادل)',
    'game.insufficient': 'قطع غير كافية للفوز',
    'game.threefold': 'تكرار الوضعية ثلاث مرات',
    'game.fiftyMove': 'قاعدة 50 نقلة',
    'game.resigned': 'انسحاب',
    'game.rematch': 'مباراة جديدة',
    'game.mainMenu': 'القائمة الرئيسية',
    'game.leaveTitle': 'مغادرة المباراة؟',
    'game.leaveDesc': 'تُحفظ مباراتك الحالية تلقائياً ويمكنك استئنافها من القائمة الرئيسية.',
    'game.leaveConfirm': 'مغادرة وحفظ',
    'game.stay': 'البقاء',
    'game.resignTitle': 'الانسحاب من المباراة؟',
    'game.resignDesc': 'سيتم إنهاء المباراة بالانسحاب ومسح المباراة المحفوظة.',
    'game.resignConfirm': 'انسحاب',
    'game.restartTitle': 'إعادة بدء المباراة؟',
    'game.restartDesc': 'سيتم مسح المباراة الحالية وبدء مباراة جديدة بنفس الإعدادات.',
    'game.restartConfirm': 'إعادة',

    // Placeholder Learn screen
    'learn.title': 'تعلّم وتكتيكات',
    'learn.placeholderTitle': 'الدروس قادمة في الخطوة 3',
    'learn.placeholderDesc':
      'ستظهر هنا أساسيات الشطرنج التفاعلية والألغاز التكتيكية في المرحلة التالية.',

    // About & Settings panel
    'about.title': 'حول والإعدادات',
    'about.preferences': 'التفضيلات',
    'about.language': 'اللغة',
    'about.languageHint': 'العربية (من اليمين لليسار) أو الإنجليزية',
    'about.languageValue': 'العربية',
    'about.boardTheme': 'مظهر الرقعة',
    'about.boardThemeHint': 'اختر ألوان رقعة الشطرنج',
    'theme.obsidianGold': 'أوبسيديان ذهبي',
    'theme.classicWalnut': 'جوزي كلاسيكي',
    'theme.slateBlue': 'أزرق أردوازي',
    'about.sound': 'المؤثرات الصوتية',
    'about.soundHint': 'أصوات مولّدة عبر Web Audio',
    'about.haptics': 'الاهتزاز اللمسي',
    'about.hapticsHint': 'اهتزاز خفيف على الأجهزة الداعمة',
    'about.storage': 'التخزين المحلي',
    'about.encryptedBadge': 'مشفّر (AES-GCM-256)',
    'about.plainBadge': 'الوضع العادي',
    'about.encryptedNote':
      'يتم تشفير الإعدادات والبيانات المحلية بمفتاح جهاز غير قابل للاستخراج في IndexedDB للحد من الفحص العارض والعبث. لا يوفر ذلك حماية ضد قراءة الشيفرة أو اختراق الجهاز.',
    'about.plainNote':
      'واجهة Web Crypto أو IndexedDB غير متوفرة في هذا المتصفح. تُحفظ البيانات بالوضع العادي دون تشفير.',
    'about.memoryNote':
      'التخزين الدائم غير متوفر. تُحفظ الإعدادات في الذاكرة لهذه الجلسة فقط.',
    'about.dataSection': 'إدارة البيانات',
    'about.reset': 'إعادة ضبط جميع البيانات',
    'about.resetHint': 'يمسح جميع التفضيلات المحفوظة ويعيد الإعدادات الافتراضية',
    'about.resetConfirmTitle': 'إعادة ضبط جميع البيانات؟',
    'about.resetConfirmDesc':
      'سيؤدي هذا إلى مسح جميع الإعدادات والحالة المحفوظة محلياً. لا يمكن التراجع عن هذا الإجراء.',
    'about.resetConfirmAction': 'إعادة الضبط',
    'about.authorLabel': 'المطوّر',
    'about.authorValue': 'زين علي (Zein Ali)',
  },
};

let currentLang = 'en';
const listeners = new Set();

function detectDefaultLanguage() {
  const nav = globalThis.navigator;
  if (!nav) return 'en';
  const candidates =
    Array.isArray(nav.languages) && nav.languages.length > 0
      ? nav.languages
      : [nav.language || ''];
  return candidates.some((code) => typeof code === 'string' && code.toLowerCase().startsWith('ar'))
    ? 'ar'
    : 'en';
}

function applyDocumentLanguage(lang) {
  const doc = globalThis.document;
  if (!doc || !doc.documentElement) return;
  doc.documentElement.lang = lang;
  doc.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  doc.title = `${dictionaries[lang]['app.title']} — ${
    lang === 'ar' ? dictionaries.en['app.title'] : dictionaries.ar['app.title']
  }`;
}

/**
 * Initialize language from secureStorage, falling back to browser locale
 * (Arabic if browser language starts with "ar", otherwise English).
 */
export function initLanguage() {
  const stored = secureStorage.get(LANG_KEY);
  const lang = stored === 'ar' || stored === 'en' ? stored : detectDefaultLanguage();
  currentLang = lang;
  applyDocumentLanguage(lang);
  return currentLang;
}

/**
 * Return the active language code ('en' | 'ar').
 */
export function getLanguage() {
  return currentLang;
}

/**
 * Set active language, persist to secureStorage, update document dir/lang,
 * and notify subscribers for instant re-render.
 * @param {'en' | 'ar'} lang
 */
export function setLanguage(lang) {
  const normalized = lang === 'ar' ? 'ar' : 'en';
  currentLang = normalized;
  applyDocumentLanguage(normalized);
  secureStorage.set(LANG_KEY, normalized);
  for (const listener of listeners) {
    listener(normalized);
  }
  return currentLang;
}

/**
 * Toggle between English and Arabic.
 */
export function toggleLanguage() {
  return setLanguage(currentLang === 'ar' ? 'en' : 'ar');
}

/**
 * Subscribe to language changes. Returns an unsubscribe function.
 * @param {(lang: 'en' | 'ar') => void} listener
 */
export function onLanguageChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Translate a dictionary key with optional `{placeholder}` interpolation.
 * @param {string} key
 * @param {Record<string, string | number>} [params]
 * @returns {string}
 */
export function t(key, params) {
  const dict = dictionaries[currentLang] || dictionaries.en;
  let value = dict[key] ?? dictionaries.en[key] ?? key;
  if (params && typeof params === 'object') {
    for (const [k, v] of Object.entries(params)) {
      value = value.replaceAll(`{${k}}`, String(v));
    }
  }
  return value;
}
