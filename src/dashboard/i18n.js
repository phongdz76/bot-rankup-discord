export const SUPPORTED_LANGS = ['vi', 'en'];
export const LANG_COOKIE = 'hutao_lang';

export function parseCookieHeader(header = '') {
  const cookies = {};
  if (!header || typeof header !== 'string') return cookies;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try { cookies[key] = decodeURIComponent(val); } catch { cookies[key] = val; }
  }
  return cookies;
}

export function normalizeLang(value) {
  const code = String(value || '').toLowerCase().trim();
  return SUPPORTED_LANGS.includes(code) ? code : 'vi';
}

export function safeReturnPath(raw) {
  if (typeof raw !== 'string') return '/';
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) return '/';
  return trimmed.slice(0, 300);
}

export function resolveRequestLang(req) {
  const cookies = parseCookieHeader(req.headers?.cookie || '');
  return normalizeLang(cookies[LANG_COOKIE]);
}

const dictionaries = {
  vi: {
    'meta.description': 'Hutao-Chan — bot cấp độ, role thưởng, reaction roles, kiểm duyệt và chào mừng dành cho cộng đồng Discord của bạn.',
    'skip.main': 'Đến nội dung chính',
    'brand.sub': 'phong love hutao chan',
    'nav.label': 'Điều hướng chính',
    'nav.langLabel': 'Chọn ngôn ngữ trang web',
    'nav.docs': 'Hướng dẫn',
    'nav.servers': 'Máy chủ của tôi',
    'nav.logout': 'Đăng xuất',
    'nav.login': 'Đăng nhập Discord',
    'footer.tagline': 'Một cộng đồng sống động, từng cuộc trò chuyện.',
    'footer.help': 'Cần trợ giúp?',

    'title.landing': 'Mỗi cuộc trò chuyện, một dấu ấn',
    'title.docs': 'Hướng dẫn sử dụng',
    'title.servers': 'Máy chủ của tôi',
    'title.settings': 'Cài đặt · {guild}',

    'landing.eyebrow': 'Người bạn của cộng đồng Discord',
    'landing.h1.a': 'Mỗi cuộc trò chuyện,',
    'landing.h1.b': 'một',
    'landing.h1.em': 'dấu ấn',
    'landing.desc': 'Biến những phút giây bên nhau thành hành trình đáng nhớ. Tích lũy kinh nghiệm, mở khóa danh hiệu, tự chọn role bằng reaction và quản trị máy chủ toàn diện cùng Hutao-Chan.',
    'landing.invite': 'Mời bot vào máy chủ',
    'landing.manage': 'Quản lý máy chủ',
    'landing.note1': '✦ Hỗ trợ song ngữ Việt / Anh',
    'landing.note2': '✦ Cài đặt riêng cho từng máy chủ',
    'landing.demo.aria': 'Minh họa rank card Hutao-Chan',
    'landing.demo.label': 'phong love hutao chan',
    'landing.demo.name': 'Một người bạn mới',
    'landing.demo.role': 'Thành viên tích cực',
    'landing.demo.level': 'Cấp',
    'landing.demo.xpLabel': 'Hành trình của bạn',
    'landing.demo.xpVal': '5.200 / 14.550 XP',
    'landing.demo.msgs': 'Tin nhắn',
    'landing.demo.voiceVal': '48 giờ',
    'landing.demo.voice': 'Giờ trò chuyện',
    'landing.demo.rank': 'Hạng máy chủ',
    'landing.demo.badgeTitle': 'Thêm một cột mốc!',
    'landing.demo.badgeSub': 'Mỗi đóng góp đều được ghi nhận.',
    'landing.demo.caption': 'THẺ CẤP ĐỘ MINH HỌA',
    'landing.feat.eyebrow': 'Dễ dùng cho mọi cộng đồng',
    'landing.feat.title': 'Để cộng đồng luôn có chuyện để kể',
    'landing.feat.explore': 'Khám phá hướng dẫn ↗',
    'landing.feat1.title': 'Cùng nhau lên cấp',
    'landing.feat1.desc': 'Trò chuyện để nhận điểm, lên cấp và mở khóa vai trò thưởng theo những mốc bạn chọn.',
    'landing.feat1.tag': 'LÊN CẤP & NHẬN THƯỞNG',
    'landing.feat2.title': 'Chào đón & Reaction Roles',
    'landing.feat2.desc': 'Chào mừng thành viên mới, cấp Join Role tự động và tạo bảng thả emoji nhận role y hệt Sapphire.',
    'landing.feat2.tag': 'CHÀO MỪNG & VAI TRÒ',
    'landing.feat3.title': 'Kiểm duyệt & Quản trị trọn bộ',
    'landing.feat3.desc': 'AutoMod chống spam/link mời, lệnh /mod, Embed Builder và nhật ký máy chủ ngay trên Dashboard.',
    'landing.feat3.tag': 'QUẢN TRỊ TOÀN DIỆN',
    'landing.start.eyebrow': 'Hẹn gặp nhau trong máy chủ nhé~',
    'landing.start.title': 'Một khởi đầu nhỏ, nhiều kết nối hơn',
    'landing.start.cta': 'Bắt đầu trong 3 bước →',

    'servers.eyebrow': 'Máy chủ của tôi',
    'servers.title': 'Chọn máy chủ của bạn',
    'servers.lead': 'Xin chào {user}! Đây là các máy chủ bạn có quyền quản lý.',
    'servers.rateLimitTitle': 'Discord đang giới hạn tải danh sách máy chủ',
    'servers.outageTitle': 'Kết nối Discord tạm gián đoạn',
    'servers.sessionKept': 'Phiên đăng nhập của bạn vẫn được giữ.',
    'servers.cachedMsg': 'Danh sách bên dưới là bản đã tải trước đó; quyền quản lý luôn được kiểm tra lại khi mở máy chủ.',
    'servers.uncachedMsg': 'Chưa thể lấy danh sách từ Discord; đây không phải thông báo bạn mất quyền quản lý.',
    'servers.retryNote': 'Có thể thử tải lại từ <strong>{time}</strong> (giờ Việt Nam). Đây là mốc thử lại sớm nhất, không bảo đảm Discord đã gỡ giới hạn.',
    'servers.waitRetry': 'Chờ để thử lại',
    'servers.supportCode': 'Mã hỗ trợ:',
    'servers.botReconnecting': 'Bot đang kết nối lại với Discord. Bạn có thể xem danh sách đã lưu; quản lý cài đặt sẽ khả dụng khi kết nối được khôi phục.',
    'servers.botPresent': 'Đã có Hutao-Chan',
    'servers.botWaiting': 'Đang chờ kết nối',
    'servers.botMissing': 'Chưa có bot',
    'servers.members': '{count} thành viên',
    'servers.readyConnect': 'Sẵn sàng kết nối cộng đồng',
    'servers.manageBtn': 'Quản lý máy chủ',
    'servers.checkBtn': 'Kiểm tra máy chủ',
    'servers.inviteBtn': 'Mời bot vào máy chủ ↗',
    'servers.emptyTitle': 'Chưa tìm thấy máy chủ để quản lý',
    'servers.emptyDesc': 'Bạn cần quyền Quản lý máy chủ hoặc Quản trị viên. Sau khi được cấp quyền, hãy tải lại trang.',

    'error.home': 'Về trang chủ',
    'error.retry': 'Thử lại →',
    'error.myServers': 'Máy chủ của tôi →',
    'error.relogin': 'Đăng nhập lại ↗',
    'error.help': 'Xem hướng dẫn trợ giúp ↗',

    'settings.back': 'Máy chủ của tôi',
    'settings.eyebrow': 'Cài đặt máy chủ',
    'settings.lead': 'Chọn tính năng bạn muốn dùng, điều chỉnh theo ý thích rồi bấm <strong>Lưu thay đổi</strong>.',
    'settings.loading': 'Đang tải cấu hình server…',
    'settings.sidebarAria': 'Các mục cấu hình',
    'settings.sidebarTitle': 'MỤC CẤU HÌNH',
    'settings.tab.welcome': 'Chào đón & Tạm biệt',
    'settings.tab.level': 'Cấp độ & Điểm',
    'settings.tab.roles': 'Phần thưởng vai trò',
    'settings.tab.achievements': 'Thành tựu & Huy hiệu',
    'settings.tab.games': 'Role game',
    'settings.tab.reactionRoles': 'Reaction Roles',
    'settings.tab.messages': 'Tin nhắn & Embed',
    'settings.tab.automod': 'Kiểm duyệt & AutoMod',
    'settings.tab.logging': 'Nhật ký máy chủ',
    'settings.tab.channels': 'Kênh thông báo',
    'settings.tab.leaderboard': 'Bảng xếp hạng',
    'settings.tab.advanced': 'Tùy chọn khác',
    'settings.tab.docs': 'Hướng dẫn sử dụng',
    'settings.guideBtn': 'Hướng dẫn cài đặt',
    'settings.guideUseBtn': 'Hướng dẫn sử dụng',
    'settings.closeGuide': 'Đóng hướng dẫn',
    'settings.unsavedAria': 'Thay đổi chưa lưu',
    'settings.unsavedText': 'Có thay đổi chưa lưu.',
    'settings.discard': 'Hoàn tác',
    'settings.save': 'Lưu thay đổi',
  },
  en: {
    'meta.description': 'Hutao-Chan — leveling, role rewards, reaction roles, moderation, logging and welcome bot for your Discord community.',
    'skip.main': 'Skip to main content',
    'brand.sub': 'phong love hutao chan',
    'nav.label': 'Main navigation',
    'nav.langLabel': 'Select website language',
    'nav.docs': 'Guide',
    'nav.servers': 'My Servers',
    'nav.logout': 'Log out',
    'nav.login': 'Login with Discord',
    'footer.tagline': 'A lively community, one conversation at a time.',
    'footer.help': 'Need help?',

    'title.landing': 'Every conversation leaves a mark',
    'title.docs': 'User Guide',
    'title.servers': 'My Servers',
    'title.settings': 'Settings · {guild}',

    'landing.eyebrow': 'Your Discord community companion',
    'landing.h1.a': 'Every conversation,',
    'landing.h1.b': 'leaves a',
    'landing.h1.em': 'mark',
    'landing.desc': 'Turn everyday moments into a memorable journey. Earn XP, unlock rank roles, set up reaction roles, and manage your server cleanly with Hutao-Chan.',
    'landing.invite': 'Invite bot to server',
    'landing.manage': 'Manage servers',
    'landing.note1': '✦ Vietnamese & English interface',
    'landing.note2': '✦ Independent setup per server',
    'landing.demo.aria': 'Hutao-Chan rank card illustration',
    'landing.demo.label': 'phong love hutao chan',
    'landing.demo.name': 'A new friend',
    'landing.demo.role': 'Active Member',
    'landing.demo.level': 'Lv.',
    'landing.demo.xpLabel': 'Your progress',
    'landing.demo.xpVal': '5,200 / 14,550 XP',
    'landing.demo.msgs': 'Messages',
    'landing.demo.voiceVal': '48 hrs',
    'landing.demo.voice': 'Voice time',
    'landing.demo.rank': 'Server rank',
    'landing.demo.badgeTitle': 'New milestone!',
    'landing.demo.badgeSub': 'Every contribution is recognized.',
    'landing.demo.caption': 'SAMPLE RANK CARD',
    'landing.feat.eyebrow': 'Built for every community',
    'landing.feat.title': 'Keep your community thriving',
    'landing.feat.explore': 'Explore the guide ↗',
    'landing.feat1.title': 'Level up together',
    'landing.feat1.desc': 'Chat and join voice channels to earn XP, climb levels, and unlock role rewards automatically.',
    'landing.feat1.tag': 'LEVELING & REWARDS',
    'landing.feat2.title': 'Welcome & Reaction Roles',
    'landing.feat2.desc': 'Greet newcomers, assign Join Roles automatically, and build emoji Reaction Role panels like Sapphire.',
    'landing.feat2.tag': 'WELCOME & ROLES',
    'landing.feat3.title': 'Moderation & Full Control',
    'landing.feat3.desc': 'AutoMod anti-spam/invite filter, /mod commands, Embed Builder, and full Server Logging on the web.',
    'landing.feat3.tag': 'ALL-IN-ONE MANAGEMENT',
    'landing.start.eyebrow': 'See you inside your server~',
    'landing.start.title': 'A small start, stronger connections',
    'landing.start.cta': 'Get started in 3 steps →',

    'servers.eyebrow': 'My Servers',
    'servers.title': 'Choose your server',
    'servers.lead': 'Hello {user}! Here are the servers where you have management permissions.',
    'servers.rateLimitTitle': 'Discord is temporarily rate-limiting server list loading',
    'servers.outageTitle': 'Discord connection temporarily interrupted',
    'servers.sessionKept': 'Your login session is still active.',
    'servers.cachedMsg': 'The list below is cached from an earlier load; permissions are always re-verified when opening a server.',
    'servers.uncachedMsg': 'Could not fetch servers from Discord; this does not mean you lost management permissions.',
    'servers.retryNote': 'You can try reloading after <strong>{time}</strong> (UTC+7). This is the earliest retry time, not a guarantee Discord lifted the limit.',
    'servers.waitRetry': 'Wait to retry',
    'servers.supportCode': 'Support code:',
    'servers.botReconnecting': 'Bot is reconnecting to Discord. You can view saved servers; editing will resume once reconnected.',
    'servers.botPresent': 'Hutao-Chan active',
    'servers.botWaiting': 'Waiting for connection',
    'servers.botMissing': 'Not invited yet',
    'servers.members': '{count} members',
    'servers.readyConnect': 'Ready to connect community',
    'servers.manageBtn': 'Manage server',
    'servers.checkBtn': 'Inspect server',
    'servers.inviteBtn': 'Invite bot to server ↗',
    'servers.emptyTitle': 'No manageable servers found',
    'servers.emptyDesc': 'You need Manage Server or Administrator permission. Reload this page once granted.',

    'error.home': 'Back to home',
    'error.retry': 'Try again →',
    'error.myServers': 'My Servers →',
    'error.relogin': 'Log in again ↗',
    'error.help': 'Open help guide ↗',

    'settings.back': 'My Servers',
    'settings.eyebrow': 'Server Settings',
    'settings.lead': 'Pick the modules you want, customize them to fit your community, then click <strong>Save changes</strong>.',
    'settings.loading': 'Loading server configuration…',
    'settings.sidebarAria': 'Configuration sections',
    'settings.sidebarTitle': 'CONFIGURATION',
    'settings.tab.welcome': 'Welcome & Goodbye',
    'settings.tab.level': 'Levels & XP',
    'settings.tab.roles': 'Role Rewards',
    'settings.tab.achievements': 'Achievements & Badges',
    'settings.tab.games': 'Game Roles',
    'settings.tab.reactionRoles': 'Reaction Roles',
    'settings.tab.messages': 'Messages & Embeds',
    'settings.tab.automod': 'Moderation & AutoMod',
    'settings.tab.logging': 'Server Logging',
    'settings.tab.channels': 'Announcement Channels',
    'settings.tab.leaderboard': 'Leaderboard',
    'settings.tab.advanced': 'Advanced',
    'settings.tab.docs': 'User Guide',
    'settings.guideBtn': 'Setup guide',
    'settings.guideUseBtn': 'How to use',
    'settings.closeGuide': 'Close guide',
    'settings.unsavedAria': 'Unsaved changes',
    'settings.unsavedText': 'You have unsaved changes.',
    'settings.discard': 'Discard',
    'settings.save': 'Save changes',
  },
};

export function translate(lang, key, vars = null) {
  const dict = dictionaries[normalizeLang(lang)] || dictionaries.vi;
  let text = dict[key] ?? dictionaries.vi[key] ?? key;
  if (vars) {
    text = text.replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : `{${k}}`));
  }
  return text;
}

export function i18nMiddleware(req, res, next) {
  const lang = resolveRequestLang(req);
  res.locals.lang = lang;
  res.locals.t = (key, vars) => translate(lang, key, vars);
  // Chỉ giữ pathname (không gắn query string hay /auth/*) để tránh phản xạ mã OAuth ra HTML.
  const rawPath = req.path && !req.path.startsWith('/auth/') ? req.path : '/';
  res.locals.currentPath = safeReturnPath(rawPath);
  next();
}
