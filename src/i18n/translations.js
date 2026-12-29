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
    'theme.classicGreen': 'Classic Green',
    'theme.tournamentWood': 'Tournament Wood',
    'theme.oceanSlate': 'Ocean Slate',
    'theme.nightComfort': 'Night Comfort',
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

    // Learn & Tactics home & controls
    'learn.overallProgress': 'Overall Progress: {done}/{total}',
    'learn.tierProgress': '{done}/{total}',
    'learn.tier1Title': 'Tier 1 • Piece Movement',
    'learn.tier1Desc': 'Learn how each chess piece moves on the board.',
    'learn.tier2Title': 'Tier 2 • Special Rules',
    'learn.tier2Desc': 'Castling, en passant, and pawn promotion step by step.',
    'learn.tier3Title': 'Tier 3 • Tactics & Puzzles',
    'learn.tier3Desc': 'Forks, pins, skewers, and Mate in 1 challenges.',
    'learn.type.movement': 'Movement',
    'learn.type.special': 'Special Rule',
    'learn.type.fork': 'Fork',
    'learn.type.pin': 'Pin',
    'learn.type.skewer': 'Skewer',
    'learn.type.mate1': 'Mate in 1',
    'learn.hint': 'Hint',
    'learn.reset': 'Reset',
    'learn.next': 'Next',
    'learn.doneList': 'Back to Lessons',
    'learn.completed': 'Completed',
    'learn.stepLabel': 'Step {current} of {total}',
    'learn.whiteToMove': 'White to move',
    'learn.blackToMove': 'Black to move',
    'learn.tryAgain': 'Not quite — try another move.',
    'learn.stepCorrect': 'Great! Watch the reply and continue.',
    'learn.solved': 'Solved! Well done.',
    'learn.replying': 'Opponent responding…',

    // Tier 1: Piece Movement
    'lesson.t1Pawn.title': 'The Pawn',
    'lesson.t1Pawn.desc': 'Move forward one square, two on the first move, or capture diagonally.',
    'lesson.t1Pawn.hint': 'Tap the pawn on e2 and move to e3, e4 (double-step), or capture on d3.',
    'lesson.t1Pawn.explain': 'Pawns move forward 1 square, may advance 2 squares on their very first move, and capture diagonally.',

    'lesson.t1Rook.title': 'The Rook',
    'lesson.t1Rook.desc': 'Slides any number of squares horizontally or vertically.',
    'lesson.t1Rook.hint': 'Tap the rook on d4, then tap any highlighted square on the d-file or 4th rank.',
    'lesson.t1Rook.explain': 'The rook is a strong long-range piece that travels in straight lines along ranks and files.',

    'lesson.t1Bishop.title': 'The Bishop',
    'lesson.t1Bishop.desc': 'Glides any number of squares diagonally.',
    'lesson.t1Bishop.hint': 'Tap the bishop on d4, then move along either diagonal.',
    'lesson.t1Bishop.explain': 'Each bishop stays on squares of its starting color and controls long diagonal lines.',

    'lesson.t1Knight.title': 'The Knight',
    'lesson.t1Knight.desc': 'Moves in an L-shape (2+1) and can jump over pieces.',
    'lesson.t1Knight.hint': 'Tap the knight on d4, then choose any of the L-shaped target squares.',
    'lesson.t1Knight.explain': 'The knight is the only piece that leaps over other pieces, landing on the opposite square color.',

    'lesson.t1Queen.title': 'The Queen',
    'lesson.t1Queen.desc': 'Combines the power of the rook and bishop in every direction.',
    'lesson.t1Queen.hint': 'Tap the queen on d4 and move straight or diagonally.',
    'lesson.t1Queen.explain': 'The queen is the most powerful piece on the board, able to move along ranks, files, and diagonals.',

    'lesson.t1King.title': 'The King',
    'lesson.t1King.desc': 'Steps one square in any direction — keep it safe!',
    'lesson.t1King.hint': 'Tap the king on d4, then tap any adjacent square.',
    'lesson.t1King.explain': 'The king moves just one square at a time and may never step onto a square attacked by the opponent.',

    // Tier 2: Special Rules
    'lesson.t2CastleK.title': 'Castling Kingside',
    'lesson.t2CastleK.desc': 'Tuck the king to safety and activate the rook in one move (O-O).',
    'lesson.t2CastleK.step1': 'Step 1: Develop your light-squared bishop to c4 to clear the f1 square.',
    'lesson.t2CastleK.step2': 'Step 2: Now castle kingside by moving your king from e1 to g1!',
    'lesson.t2CastleK.hint': 'Clear the path between king and rook, then move the king two squares to g1.',
    'lesson.t2CastleK.explain': 'Castling kingside (O-O) moves the king two squares toward the h1 rook, which jumps over to f1.',

    'lesson.t2CastleQ.title': 'Castling Queenside',
    'lesson.t2CastleQ.desc': 'Long castling (O-O-O) shelters the king on c1 and brings the rook to d1.',
    'lesson.t2CastleQ.step1': 'Step 1: Move your queen from d1 to d2 to clear the back rank.',
    'lesson.t2CastleQ.step2': 'Step 2: Castle queenside by moving your king from e1 to c1!',
    'lesson.t2CastleQ.hint': 'First lift the queen to d2, then slide the king two squares to c1.',
    'lesson.t2CastleQ.explain': 'Castling queenside (O-O-O) shifts the king two squares toward the a1 rook, which leaps to d1.',

    'lesson.t2EnPassant.title': 'En Passant',
    'lesson.t2EnPassant.desc': 'A special diagonal pawn capture right after an enemy double-step.',
    'lesson.t2EnPassant.step1': 'Step 1: Advance your pawn from e4 to e5 so it stands ready on the 5th rank.',
    'lesson.t2EnPassant.step2': 'Step 2: Black jumped d7–d5! Capture en passant by moving e5 to d6.',
    'lesson.t2EnPassant.hint': 'Capture diagonally onto the empty d6 square passed over by the black pawn.',
    'lesson.t2EnPassant.explain': 'En passant must be played immediately after the opponent advances a pawn two squares beside yours.',

    'lesson.t2Promotion.title': 'Pawn Promotion',
    'lesson.t2Promotion.desc': 'Reach the final rank to promote a pawn into a Queen, Rook, Bishop, or Knight.',
    'lesson.t2Promotion.step1': 'Step 1: Push your passed pawn from e6 to e7.',
    'lesson.t2Promotion.step2': 'Step 2: Push to e8 and promote to a Queen!',
    'lesson.t2Promotion.hint': 'Advance the e-pawn to the 8th rank and choose Queen.',
    'lesson.t2Promotion.explain': 'When a pawn reaches the last rank, it transforms immediately — usually into a Queen for maximum power.',

    // Tier 3: Tactics & Puzzles — Forks
    'lesson.t3Fork1.title': 'Royal Knight Fork',
    'lesson.t3Fork1.desc': 'Attack the king and rook at the same time.',
    'lesson.t3Fork1.hint': 'Jump the knight to c7 with check to win the rook on a8.',
    'lesson.t3Fork1.explain': 'Nc7+ checks the king and attacks the undefended rook on a8 — after the king moves, Nxa8 wins the rook.',

    'lesson.t3Fork2.title': 'Queen & King Fork',
    'lesson.t3Fork2.desc': 'Spot the knight leap that wins Black’s queen.',
    'lesson.t3Fork2.hint': 'Check the king on g8 from f6 while attacking the queen on d7.',
    'lesson.t3Fork2.explain': 'Nf6+ is a devastating royal fork hitting both the king on g8 and the queen on d7.',

    'lesson.t3Fork3.title': 'Black Knight Fork',
    'lesson.t3Fork3.desc': 'Play as Black and fork White’s king and queen.',
    'lesson.t3Fork3.hint': 'Jump your knight from d3 to e1 with check.',
    'lesson.t3Fork3.explain': 'Ne1+ checks the king on g2 and attacks the queen on c2, winning the queen next move.',

    // Tier 3: Tactics & Puzzles — Pins
    'lesson.t3Pin1.title': 'File Pin on the Queen',
    'lesson.t3Pin1.desc': 'Pin the black queen to the king along the e-file.',
    'lesson.t3Pin1.hint': 'Slide your rook to e2, protected by your king.',
    'lesson.t3Pin1.explain': 'Re2 pins the queen directly to the king on e8. Even if Black trades Qxe2+, Kxe2 wins the queen.',

    'lesson.t3Pin2.title': 'Diagonal Rook Pin',
    'lesson.t3Pin2.desc': 'Use the bishop to freeze the black rook against its king.',
    'lesson.t3Pin2.hint': 'Move your bishop from d3 to c4.',
    'lesson.t3Pin2.explain': 'Bc4 pins the f7 rook straight to the g8 king. Because the rook cannot move diagonally, Bxf7 wins it.',

    'lesson.t3Pin3.title': 'Absolute Diagonal Pin',
    'lesson.t3Pin3.desc': 'Trap the rook on the long a1–h8 diagonal.',
    'lesson.t3Pin3.hint': 'Place your bishop on d4 to line up with f6 and h8.',
    'lesson.t3Pin3.explain': 'Bd4 creates an absolute pin against the king on h8, letting White capture the rook with Bxf6+.',

    // Tier 3: Tactics & Puzzles — Skewers
    'lesson.t3Skewer1.title': 'Back-Rank Rook Skewer',
    'lesson.t3Skewer1.desc': 'Check the king to expose the queen behind it.',
    'lesson.t3Skewer1.hint': 'Deliver check on the 8th rank with your rook on h8.',
    'lesson.t3Skewer1.explain': 'Rh8+ forces the king to step aside, leaving the queen on a8 hanging to Rxa8.',

    'lesson.t3Skewer2.title': 'Bishop Long Skewer',
    'lesson.t3Skewer2.desc': 'Check the king through the diagonal and win the rook.',
    'lesson.t3Skewer2.hint': 'Move your bishop to d4 with check.',
    'lesson.t3Skewer2.explain': 'Bd4+ skewers the black king on f6 and rook on h8. Once the king moves, Bxh8 wins the rook.',

    'lesson.t3Skewer3.title': 'Queen Rank Skewer',
    'lesson.t3Skewer3.desc': 'Play as Black and skewer White’s king and rook.',
    'lesson.t3Skewer3.hint': 'Check White’s king along the 5th rank from a5.',
    'lesson.t3Skewer3.explain': 'Qa5+ drives the king away from the 5th rank, allowing Black to capture Qxh5.',

    // Tier 3: Tactics & Puzzles — Mate in 1
    'lesson.t3Mate1.title': 'Back-Rank Mate',
    'lesson.t3Mate1.desc': 'Deliver checkmate in one move.',
    'lesson.t3Mate1.hint': 'Invade the 8th rank with your rook.',
    'lesson.t3Mate1.explain': 'Re8# is back-rank checkmate — Black’s own pawns trap the king on g8.',

    'lesson.t3Mate2.title': 'Scholar’s Mate',
    'lesson.t3Mate2.desc': 'Strike the weak f7 square for mate in one.',
    'lesson.t3Mate2.hint': 'Attack f7 with your queen, backed up by the bishop on c4.',
    'lesson.t3Mate2.explain': 'Qxf7# is checkmate because the c4 bishop protects the queen and the king has no escape squares.',

    'lesson.t3Mate3.title': 'Smothered Mate',
    'lesson.t3Mate3.desc': 'Use your knight to trap the king in the corner.',
    'lesson.t3Mate3.hint': 'Leap the knight from h6 to f7.',
    'lesson.t3Mate3.explain': 'Nf7# is a classic smothered mate — the black rook and pawns block every escape square.',

    // Main Menu Multiplayer & Multiplayer Hub
    'menu.multiplayer': 'Multiplayer',
    'menu.multiplayerDesc': 'Play with a friend',
    'mp.title': 'Multiplayer',
    'mp.wireless': 'Wireless / Hotspot',
    'mp.wirelessDesc': 'Offline play via phone Hotspot or local Wi-Fi — no internet needed',
    'mp.online': 'Online Multiplayer',
    'mp.onlineDesc': 'Play against friends anywhere over the internet',
    'mp.apkOnlyNotice':
      'Wireless / Hotspot hosting and scanning require the installed Android APK. You can preview the screens here.',
    'mp.hostChoice': 'Host Room (Play as White)',
    'mp.hostChoiceDesc': 'Turn on your Hotspot, create a room, and move first.',
    'mp.joinChoice': 'Join Room (Play as Black)',
    'mp.joinChoiceDesc': 'Scan nearby rooms or enter the host IP and PIN.',
    'mp.openHotspot': 'Open Hotspot Settings',
    'mp.hostTip':
      'Turn on your Mobile Hotspot (or connect both phones to the same Wi-Fi), then tap Create Room.',
    'mp.createRoom': 'Create Room',
    'mp.roomPin': 'Room PIN',
    'mp.localIp': 'Host IP',
    'mp.waitingOpponent': 'Waiting for opponent…',
    'mp.waitingHint': 'Share this IP and 4-digit PIN with your friend.',
    'mp.cancel': 'Cancel',
    'mp.scanning': 'Scanning nearby rooms…',
    'mp.rescan': 'Scan Again',
    'mp.noRoomsYet': 'No rooms found yet. Make sure both phones are on the same Hotspot/Wi-Fi.',
    'mp.discoveredRooms': 'Nearby Rooms',
    'mp.join': 'Join',
    'mp.manualIpToggle': 'Manual IP Connection',
    'mp.hostIpLabel': 'Host IP Address',
    'mp.pinLabel': '4-Digit Room PIN',
    'mp.connect': 'Connect',
    'mp.connecting': 'Connecting…',
    'mp.errorWrongPin': 'Wrong Room PIN. Check the 4 digits on the host phone.',
    'mp.errorRoomFull': 'This room is already full.',
    'mp.errorInvalidPin': 'Enter a valid 4-digit numeric PIN.',
    'mp.errorInvalidIp': 'Enter a valid host IP address.',
    'mp.errorConnectFailed': 'Could not reach host. Verify both phones share the same Hotspot/Wi-Fi.',
    'mp.errorApkRequired': 'Wireless Hotspot requires the installed Android APK.',
    'mp.hostLabel': 'Host',
    'mp.guestLabel': 'Guest',
    'mp.sourceGateway': 'Hotspot Gateway',
    'mp.sourceUdp': 'Local Beacon',

    // LAN Gameplay
    'lan.badgeHost': 'Host • White',
    'lan.badgeGuest': 'Guest • Black',
    'lan.opponent': 'Opponent',
    'lan.yourTurnWhite': 'Your turn (White)',
    'lan.yourTurnBlack': 'Your turn (Black)',
    'lan.waitingOpponentMove': 'Waiting for opponent…',
    'lan.encrypted': 'Encrypted',
    'lan.drawOffer': 'Draw',
    'lan.drawOfferTitle': 'Offer a draw?',
    'lan.drawOfferDesc': 'Send a draw offer to your opponent.',
    'lan.drawOfferSend': 'Send Offer',
    'lan.drawIncomingTitle': 'Draw offer received',
    'lan.drawIncomingDesc': 'Your opponent offers a draw. Do you accept?',
    'lan.drawAccept': 'Accept Draw',
    'lan.drawDecline': 'Decline',
    'lan.drawDeclined': 'Draw offer declined.',
    'lan.drawAgreed': 'Draw agreed',
    'lan.opponentResigned': 'Opponent resigned',
    'lan.leaveTitle': 'Leave wireless match?',
    'lan.leaveDesc': 'Leaving will disconnect you from your opponent and end the match.',
    'lan.leaveConfirm': 'Leave Match',
    'lan.disconnectedTitle': 'Opponent Disconnected',
    'lan.disconnectedDesc': 'The wireless connection was lost or your opponent left the match.',
    'lan.rematchWait': 'Waiting for opponent to accept rematch…',
    'lan.rematchIncomingTitle': 'Rematch requested',
    'lan.rematchIncomingDesc': 'Your opponent wants a rematch (Host stays White).',
    'lan.rematchAccept': 'Accept Rematch',
    'lan.rematchDecline': 'Decline',
    'lan.desyncError': 'Position out of sync. Please return to the menu and start a new match.',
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
    'theme.classicGreen': 'أخضر كلاسيكي',
    'theme.tournamentWood': 'خشب البطولات',
    'theme.oceanSlate': 'أزرق محيطي',
    'theme.nightComfort': 'راحة ليلية',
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

    // Learn & Tactics home & controls
    'learn.overallProgress': 'التقدّم الإجمالي: {done}/{total}',
    'learn.tierProgress': '{done}/{total}',
    'learn.tier1Title': 'المستوى 1 • حركة القطع',
    'learn.tier1Desc': 'تعلّم كيف تتحرك كل قطعة شطرنج على الرقعة.',
    'learn.tier2Title': 'المستوى 2 • القواعد الخاصة',
    'learn.tier2Desc': 'التبييت والأخذ بالتجاوز وترقية البيدق خطوة بخطوة.',
    'learn.tier3Title': 'المستوى 3 • التكتيكات والألغاز',
    'learn.tier3Desc': 'الشوكة والتثبيت والسيخ وكش ملك بنقلة واحدة.',
    'learn.type.movement': 'حركة',
    'learn.type.special': 'قاعدة خاصة',
    'learn.type.fork': 'شوكة',
    'learn.type.pin': 'تثبيت',
    'learn.type.skewer': 'سيخ',
    'learn.type.mate1': 'كش ملك في نقلة',
    'learn.hint': 'تلميح',
    'learn.reset': 'إعادة',
    'learn.next': 'التالي',
    'learn.doneList': 'العودة للدروس',
    'learn.completed': 'مكتمل',
    'learn.stepLabel': 'الخطوة {current} من {total}',
    'learn.whiteToMove': 'دور الأبيض',
    'learn.blackToMove': 'دور الأسود',
    'learn.tryAgain': 'ليست النقلة المطلوبة — جرّب نقلة أخرى.',
    'learn.stepCorrect': 'أحسنت! تابع رد الخصم ثم أكمل.',
    'learn.solved': 'تم الحل! عمل رائع.',
    'learn.replying': 'رد الخصم…',

    // Tier 1: Piece Movement
    'lesson.t1Pawn.title': 'البيدق',
    'lesson.t1Pawn.desc': 'يتقدم مربعاً واحداً أو مربعين في نقلته الأولى ويأسر قطرياً.',
    'lesson.t1Pawn.hint': 'اضغط على البيدق في e2 وتحرك إلى e3 أو e4 (خطوتان) أو التقط على d3.',
    'lesson.t1Pawn.explain': 'يتقدم البيدق مربعاً واحداً، ويمكنه التقدم مربعين في نقلته الأولى، كما يأسر بشكل قطري.',

    'lesson.t1Rook.title': 'الرخ (القلعة)',
    'lesson.t1Rook.desc': 'يتحرك أي عدد من المربعات أفقياً أو عمودياً.',
    'lesson.t1Rook.hint': 'اضغط على الرخ في d4 ثم اختر أي مربع مضاء على العمود d أو الصف 4.',
    'lesson.t1Rook.explain': 'الرخ قطعة بعيدة المدى تتحرك في خطوط مستقيمة عبر الصفوف والأعمدة.',

    'lesson.t1Bishop.title': 'الفيل',
    'lesson.t1Bishop.desc': 'يتحرك أي عدد من المربعات بشكل قطري.',
    'lesson.t1Bishop.hint': 'اضغط على الفيل في d4 ثم تحرك على أحد القطرين.',
    'lesson.t1Bishop.explain': 'يبقى كل فيل على مربعات لونه الأصلي ويسيطر على أقطار طويلة.',

    'lesson.t1Knight.title': 'الحصان',
    'lesson.t1Knight.desc': 'يتحرك على شكل حرف L (2+1) ويمكنه القفز فوق القطع.',
    'lesson.t1Knight.hint': 'اضغط على الحصان في d4 ثم اختر أحد مربعات القفزة على شكل L.',
    'lesson.t1Knight.explain': 'الحصان هو القطعة الوحيدة القادرة على القفز فوق القطع الأخرى، وينتقل دائماً إلى مربع مخالف اللون.',

    'lesson.t1Queen.title': 'الوزير',
    'lesson.t1Queen.desc': 'يجمع قوة الرخ والفيل في جميع الاتجاهات.',
    'lesson.t1Queen.hint': 'اضغط على الوزير في d4 وتحرك مستقيماً أو قطرياً.',
    'lesson.t1Queen.explain': 'الوزير أقوى قطعة على الرقعة، إذ يتحرك عبر الصفوف والأعمدة والأقطار.',

    'lesson.t1King.title': 'الملك',
    'lesson.t1King.desc': 'يتحرك مربعاً واحداً في أي اتجاه — حافظ على سلامته!',
    'lesson.t1King.hint': 'اضغط على الملك في d4 ثم اضغط على أي مربع مجاور.',
    'lesson.t1King.explain': 'يتحرك الملك مربعاً واحداً فقط ولا يمكنه أبداً دخول مربع مهاجَم من الخصم.',

    // Tier 2: Special Rules
    'lesson.t2CastleK.title': 'التبييت القصير',
    'lesson.t2CastleK.desc': 'أمّن الملك وفعّل الرخ بنقلة واحدة (O-O).',
    'lesson.t2CastleK.step1': 'الخطوة 1: انشر الفيل إلى c4 لإخلاء المربع f1.',
    'lesson.t2CastleK.step2': 'الخطوة 2: نفّذ التبييت القصير بنقل الملك من e1 إلى g1!',
    'lesson.t2CastleK.hint': 'أخلِ المسار بين الملك والرخ ثم انقل الملك مربعين إلى g1.',
    'lesson.t2CastleK.explain': 'التبييت القصير (O-O) ينقل الملك مربعين نحو رخ h1 الذي يقفز إلى f1.',

    'lesson.t2CastleQ.title': 'التبييت الطويل',
    'lesson.t2CastleQ.desc': 'التبييت الطويل (O-O-O) يحمي الملك في c1 وينقل الرخ إلى d1.',
    'lesson.t2CastleQ.step1': 'الخطوة 1: حرّك الوزير من d1 إلى d2 لإخلاء الصف الأول.',
    'lesson.t2CastleQ.step2': 'الخطوة 2: نفّذ التبييت الطويل بنقل الملك من e1 إلى c1!',
    'lesson.t2CastleQ.hint': 'ارفع الوزير أولاً إلى d2 ثم حرّك الملك مربعين إلى c1.',
    'lesson.t2CastleQ.explain': 'التبييت الطويل (O-O-O) ينقل الملك مربعين نحو رخ a1 الذي يقفز إلى d1.',

    'lesson.t2EnPassant.title': 'الأخذ بالتجاوز',
    'lesson.t2EnPassant.desc': 'أسر قطري خاص للبيدق مباشرة بعد تقدّم بيدق الخصم مربعين.',
    'lesson.t2EnPassant.step1': 'الخطوة 1: قدّم بيدقك من e4 إلى e5 ليستعد على الصف الخامس.',
    'lesson.t2EnPassant.step2': 'الخطوة 2: قفز بيدق الأسود d7–d5! أسره بالتجاوز بنقل e5 إلى d6.',
    'lesson.t2EnPassant.hint': 'التقط قطرياً إلى المربع الفارغ d6 الذي تجاوزه بيدق الأسود.',
    'lesson.t2EnPassant.explain': 'يجب لعب الأخذ بالتجاوز فوراً بعد تقدّم بيدق الخصم مربعين بمحاذاة بيدقك.',

    'lesson.t2Promotion.title': 'ترقية البيدق',
    'lesson.t2Promotion.desc': 'ابلغ الصف الأخير لترقية البيدق إلى وزير أو رخ أو فيل أو حصان.',
    'lesson.t2Promotion.step1': 'الخطوة 1: ادفع البيدق من e6 إلى e7.',
    'lesson.t2Promotion.step2': 'الخطوة 2: ادفعه إلى e8 ورقِّه إلى وزير!',
    'lesson.t2Promotion.hint': 'قدّم البيدق e إلى الصف الثامن واختر الوزير.',
    'lesson.t2Promotion.explain': 'عند بلوغ البيدق الصف الأخير يترقى فوراً — وغالباً يُختار الوزير لأقصى قوة.',

    // Tier 3: Tactics & Puzzles — Forks
    'lesson.t3Fork1.title': 'شوكة الحصان الملكية',
    'lesson.t3Fork1.desc': 'هاجم الملك والرخ في نفس النقلة.',
    'lesson.t3Fork1.hint': 'اقفز بالحصان إلى c7 مع كش لتكسب الرخ في a8.',
    'lesson.t3Fork1.explain': 'النقلة Nc7+ تعطي كش للملك وتهاجم الرخ غير المحمي في a8 — بعد حركة الملك تكسب Nxa8.',

    'lesson.t3Fork2.title': 'شوكة الملك والوزير',
    'lesson.t3Fork2.desc': 'اكتشف قفزة الحصان التي تكسب وزير الأسود.',
    'lesson.t3Fork2.hint': 'أعطِ كش للملك في g8 من المربع f6 مع مهاجمة الوزير في d7.',
    'lesson.t3Fork2.explain': 'النقلة Nf6+ شوكة ملكية حاسمة تصيب الملك في g8 والوزير في d7 معاً.',

    'lesson.t3Fork3.title': 'شوكة الحصان للأسود',
    'lesson.t3Fork3.desc': 'العب بالأسود ونفّذ شوكة ضد ملك ووزير الأبيض.',
    'lesson.t3Fork3.hint': 'اقفز بحصانك من d3 إلى e1 مع كش.',
    'lesson.t3Fork3.explain': 'النقلة Ne1+ تعطي كش للملك في g2 وتهاجم الوزير في c2 لتكسبه في النقلة التالية.',

    // Tier 3: Tactics & Puzzles — Pins
    'lesson.t3Pin1.title': 'تثبيت الوزير على العمود',
    'lesson.t3Pin1.desc': 'ثبّت وزير الأسود أمام ملكه على العمود e.',
    'lesson.t3Pin1.hint': 'حرّك الرخ إلى e2 وهو محمي بملكك.',
    'lesson.t3Pin1.explain': 'النقلة Re2 تثبّت الوزير مباشرة أمام الملك في e8. حتى لو أخذ Qxe2+ فـ Kxe2 تكسب الوزير.',

    'lesson.t3Pin2.title': 'تثبيت الرخ قطرياً',
    'lesson.t3Pin2.desc': 'استخدم الفيل لتجميد رخ الأسود أمام ملكه.',
    'lesson.t3Pin2.hint': 'حرّك الفيل من d3 إلى c4.',
    'lesson.t3Pin2.explain': 'النقلة Bc4 تثبّت الرخ في f7 أمام الملك في g8، وبما أن الرخ لا يتحرك قطرياً فالنقلة Bxf7 تكسبه.',

    'lesson.t3Pin3.title': 'تثبيت مطلق على القطر',
    'lesson.t3Pin3.desc': 'حاصر الرخ على القطر الطويل a1–h8.',
    'lesson.t3Pin3.hint': 'ضع الفيل في d4 ليصطف مع f6 وh8.',
    'lesson.t3Pin3.explain': 'النقلة Bd4 تصنع تثبيتاً مطلقاً أمام الملك في h8 مما يتيح أسر الرخ بـ Bxf6+.',

    // Tier 3: Tactics & Puzzles — Skewers
    'lesson.t3Skewer1.title': 'سيخ الرخ على الصف الخلفي',
    'lesson.t3Skewer1.desc': 'أعطِ كش للملك لتكشف الوزير خلفه.',
    'lesson.t3Skewer1.hint': 'وجّه كش على الصف الثامن بالرخ في h8.',
    'lesson.t3Skewer1.explain': 'النقلة Rh8+ تجبر الملك على التنحي وتترك الوزير في a8 عرضة لـ Rxa8.',

    'lesson.t3Skewer2.title': 'سيخ الفيل الطويل',
    'lesson.t3Skewer2.desc': 'أعطِ كش للملك عبر القطر واكسب الرخ خلفه.',
    'lesson.t3Skewer2.hint': 'حرّك الفيل إلى d4 مع كش.',
    'lesson.t3Skewer2.explain': 'النقلة Bd4+ تصنع سيخاً على الملك في f6 والرخ في h8، وبعد ابتعاد الملك تكسب Bxh8.',

    'lesson.t3Skewer3.title': 'سيخ الوزير على الصف',
    'lesson.t3Skewer3.desc': 'العب بالأسود واصنع سيخاً ضد ملك ورخ الأبيض.',
    'lesson.t3Skewer3.hint': 'أعطِ كش لملك الأبيض على الصف الخامس من a5.',
    'lesson.t3Skewer3.explain': 'النقلة Qa5+ تبعد الملك عن الصف الخامس وتسمح للأسود بأسر الرخ عبر Qxh5.',

    // Tier 3: Tactics & Puzzles — Mate in 1
    'lesson.t3Mate1.title': 'كش ملك الصف الخلفي',
    'lesson.t3Mate1.desc': 'وجّه كش ملك في نقلة واحدة.',
    'lesson.t3Mate1.hint': 'اخترق الصف الثامن بالرخ.',
    'lesson.t3Mate1.explain': 'النقلة Re8# هي كش ملك على الصف الخلفي لأن بيادق الأسود تحاصر ملكه في g8.',

    'lesson.t3Mate2.title': 'كش ملك نابليون',
    'lesson.t3Mate2.desc': 'اضرب نقطة الضعف f7 لكش ملك فوري.',
    'lesson.t3Mate2.hint': 'هاجم f7 بوزيرك بدعم من الفيل في c4.',
    'lesson.t3Mate2.explain': 'النقلة Qxf7# كش ملك لأن الفيل في c4 يحمي الوزير ولا يملك الملك أي مخرج.',

    'lesson.t3Mate3.title': 'كش ملك المخنوق',
    'lesson.t3Mate3.desc': 'استخدم الحصان لحبس الملك في الزاوية.',
    'lesson.t3Mate3.hint': 'اقفز بالحصان من h6 إلى f7.',
    'lesson.t3Mate3.explain': 'النقلة Nf7# كش ملك مخنوق كلاسيكي لأن رخ وبيادق الأسود تغلق جميع منافذ الهروب.',

    // Main Menu Multiplayer & Multiplayer Hub
    'menu.multiplayer': 'اللعب الجماعي',
    'menu.multiplayerDesc': 'العب مع صديق',
    'mp.title': 'اللعب الجماعي',
    'mp.wireless': 'لاسلكي / نقطة اتصال',
    'mp.wirelessDesc': 'لعب بدون إنترنت عبر نقطة اتصال الهاتف أو واي فاي محلي',
    'mp.online': 'اللعب عبر الإنترنت',
    'mp.onlineDesc': 'العب مع الأصدقاء في أي مكان عبر الإنترنت',
    'mp.apkOnlyNotice':
      'يتطلب إنشاء أو البحث عن غرفة لاسلكية تثبيت تطبيق أندرويد (APK). يمكنك معاينة الشاشات هنا.',
    'mp.hostChoice': 'إنشاء غرفة (أنت الأبيض وتبدأ أولاً)',
    'mp.hostChoiceDesc': 'شغّل نقطة الاتصال، أنشئ غرفة، وابدأ بالنقلة الأولى.',
    'mp.joinChoice': 'الانضمام لغرفة (أنت الأسود)',
    'mp.joinChoiceDesc': 'ابحث عن الغرف القريبة أو أدخل عنوان IP ورمز الغرفة.',
    'mp.openHotspot': 'فتح إعدادات نقطة الاتصال',
    'mp.hostTip':
      'شغّل نقطة الاتصال في هاتفك (أو صِل الهاتفين بنفس شبكة الواي فاي)، ثم اضغط على إنشاء غرفة.',
    'mp.createRoom': 'إنشاء غرفة',
    'mp.roomPin': 'رمز الغرفة (PIN)',
    'mp.localIp': 'عنوان المضيف (IP)',
    'mp.waitingOpponent': 'بانتظار انضمام الخصم…',
    'mp.waitingHint': 'شارك عنوان IP ورمز الغرفة المكون من 4 أرقام مع صديقك.',
    'mp.cancel': 'إلغاء',
    'mp.scanning': 'جارٍ البحث عن الغرف القريبة…',
    'mp.rescan': 'بحث مجدداً',
    'mp.noRoomsYet': 'لم يتم العثور على غرف بعد. تأكد من اتصال الهاتفين بنفس نقطة الاتصال أو الواي فاي.',
    'mp.discoveredRooms': 'الغرف القريبة',
    'mp.join': 'انضمام',
    'mp.manualIpToggle': 'اتصال يدوي عبر عنوان IP',
    'mp.hostIpLabel': 'عنوان IP للمضيف',
    'mp.pinLabel': 'رمز الغرفة (4 أرقام)',
    'mp.connect': 'اتصال',
    'mp.connecting': 'جارٍ الاتصال…',
    'mp.errorWrongPin': 'رمز الغرفة غير صحيح. تحقق من الأرقام الأربعة على هاتف المضيف.',
    'mp.errorRoomFull': 'هذه الغرفة ممتلئة بالفعل.',
    'mp.errorInvalidPin': 'أدخل رمزاً رقمياً صحيحاً مكوناً من 4 أرقام.',
    'mp.errorInvalidIp': 'أدخل عنوان IP صحيحاً للمضيف.',
    'mp.errorConnectFailed': 'تعذر الوصول للمضيف. تأكد من اتصال الهاتفين بنفس الشبكة.',
    'mp.errorApkRequired': 'اللعب اللاسلكي يتطلب تطبيق أندرويد المثبت (APK).',
    'mp.hostLabel': 'المضيف',
    'mp.guestLabel': 'الضيف',
    'mp.sourceGateway': 'بوابة نقطة الاتصال',
    'mp.sourceUdp': 'إشارة محلية',

    // LAN Gameplay
    'lan.badgeHost': 'المضيف • الأبيض',
    'lan.badgeGuest': 'الضيف • الأسود',
    'lan.opponent': 'الخصم',
    'lan.yourTurnWhite': 'دورك (الأبيض)',
    'lan.yourTurnBlack': 'دورك (الأسود)',
    'lan.waitingOpponentMove': 'بانتظار نقلة الخصم…',
    'lan.encrypted': 'مشفّر',
    'lan.drawOffer': 'تعادل',
    'lan.drawOfferTitle': 'عرض التعادل؟',
    'lan.drawOfferDesc': 'إرسال عرض تعادل إلى خصمك.',
    'lan.drawOfferSend': 'إرسال العرض',
    'lan.drawIncomingTitle': 'وصلك عرض تعادل',
    'lan.drawIncomingDesc': 'خصمك يعرض التعادل. هل توافق؟',
    'lan.drawAccept': 'قبول التعادل',
    'lan.drawDecline': 'رفض',
    'lan.drawDeclined': 'تم رفض عرض التعادل.',
    'lan.drawAgreed': 'تعادل بالاتفاق',
    'lan.opponentResigned': 'انسحب الخصم',
    'lan.leaveTitle': 'مغادرة المباراة اللاسلكية؟',
    'lan.leaveDesc': 'ستؤدي المغادرة إلى قطع الاتصال وإنهاء المباراة مع خصمك.',
    'lan.leaveConfirm': 'مغادرة المباراة',
    'lan.disconnectedTitle': 'انقطع اتصال الخصم',
    'lan.disconnectedDesc': 'فُقد الاتصال اللاسلكي أو غادر خصمك المباراة.',
    'lan.rematchWait': 'بانتظار موافقة الخصم على الإعادة…',
    'lan.rematchIncomingTitle': 'طلب مباراة جديدة',
    'lan.rematchIncomingDesc': 'خصمك يطلب إعادة المباراة (المضيف يبقى بالأبيض).',
    'lan.rematchAccept': 'قبول الإعادة',
    'lan.rematchDecline': 'رفض',
    'lan.desyncError': 'حدث عدم تزامن في الرقعة. يرجى العودة إلى القائمة وبدء مباراة جديدة.',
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
