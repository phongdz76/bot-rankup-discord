import { SlashCommandBuilder, EmbedBuilder, ApplicationIntegrationType, InteractionContextType, chatInputApplicationCommandMention } from 'discord.js';
import { config } from '../config/index.js';
import { getGuildConfig } from '../services/guildConfig.js';

export const data = new SlashCommandBuilder()
  .setName('help')
  .setDescription('Xem hướng dẫn sử dụng Hutao-Chan đơn giản và chi tiết từng mục')
  .setIntegrationTypes(ApplicationIntegrationType.GuildInstall, ApplicationIntegrationType.UserInstall)
  .setContexts(InteractionContextType.Guild, InteractionContextType.BotDM, InteractionContextType.PrivateChannel)
  .addStringOption(o => o
    .setName('muc')
    .setDescription('Chọn chủ đề muốn xem hướng dẫn chi tiết từng bước')
    .addChoices(
      { name: 'Cách kiếm XP, xem cấp & bảng xếp hạng', value: 'xp' },
      { name: 'Lấy Role Game & Reaction Roles', value: 'roles' },
      { name: 'Cài đặt server (Admin & Dashboard)', value: 'setup' },
      { name: 'Kiểm duyệt /mod & AutoMod (Admin)', value: 'mod' },
    ));

export async function execute(interaction) {
  await interaction.deferReply();
  const manager = interaction.client?.application?.commands;
  // Help remains useful even while Discord's command-list endpoint is rate limited.
  const commands = manager?.cache?.size ? manager.cache : interaction.client?.registeredCommands;
  const mention = name => {
    const command = commands?.find(command => command.name === name && command.type === 1);
    return command ? chatInputApplicationCommandMention(name, command.id) : `**/${name}**`;
  };

  const topic = interaction.options?.getString?.('muc') || 'overview';
  const settings = interaction.guildId ? await getGuildConfig(interaction.guildId) : null;
  const chat = settings?.xpSettings?.chat;
  const voice = settings?.xpSettings?.voice;
  const links = `↗ [Mở Dashboard Web](${config.baseUrl}/servers) • [Xem Cẩm Nang Đầy Đủ](${config.baseUrl}/docs)`;

  let title = '✿ Hutao-Chan • Hướng dẫn nhanh';
  let lines;

  if (topic === 'xp') {
    title = '✧ Hướng dẫn: Kiếm XP, Cấp độ & Xếp hạng';
    lines = [
      'Bạn chỉ cần hoạt động tự nhiên trong server, bot sẽ tự động cộng XP và trao role thưởng khi đủ cấp.',
      '',
      '**1. Cách nhận XP**',
      chat
        ? `• **Chat:** **${chat.min}–${chat.max} XP** mỗi tin nhắn hợp lệ (chờ **${chat.cooldownSeconds}s** giữa 2 lần nhận).`
        : '• **Chat:** Nhận XP ngẫu nhiên khi trò chuyện tại các kênh hợp lệ.',
      voice
        ? `• **Voice:** **${voice.rewardPerMinute} XP/phút** khi ngồi cùng ít nhất **${voice.minChannelMembers} người**, bật mic & tai nghe.`
        : '• **Voice:** Nhận XP mỗi phút khi đàm thoại cùng bạn bè.',
      settings
        ? `• **Chế độ role thưởng:** ${settings.levelMode === 'role_mapping' ? 'Giữ vai trò bậc cao nhất (lên bậc mới tự thay bậc cũ).' : 'Giữ tất cả vai trò thưởng đã mở khóa.'}`
        : '',
      '',
      '**2. Các lệnh kiểm tra (bấm trực tiếp vào lệnh màu xanh)**',
      `• ${mention('rank')} — Xem cấp, XP và thứ hạng của bạn. Thêm \`user:@tên\` để xem của người khác.`,
      `• ${mention('profile')} — Xem hồ sơ và tủ huy hiệu thành tựu cá nhân.`,
      `• ${mention('leaderboard')} — Xem Top 10. Chọn \`period: Tuần\` hoặc \`Tháng\` để xem đua top mùa.`,
      '',
      `✦ Quay lại danh sách tổng: gõ ${mention('help')}`,
      links,
    ];
  } else if (topic === 'roles') {
    title = '◈ Hướng dẫn: Nhận Role Game & Reaction Roles';
    lines = [
      'Có **2 cách siêu nhanh** để tự nhận hoặc gỡ vai trò trong server:',
      '',
      '**Cách 1 — Thả biểu cảm (Reaction Roles)**',
      '• Vào kênh chọn role của server (ví dụ `#role-game`).',
      '• **Bấm vào emoji** tương ứng để nhận role ngay lập tức.',
      '• **Bấm lại một lần nữa để bỏ emoji** nếu bạn muốn gỡ role đó.',
      '',
      '**Cách 2 — Dùng lệnh trực tiếp**',
      `• Gõ ${mention('games')} ở bất kỳ kênh chat nào.`,
      '• Mở menu thả xuống, tick những game bạn chơi (hoặc bỏ tick để gỡ) rồi đóng menu — bot tự cập nhật ngay!',
      '',
      `✦ Quay lại danh sách tổng: gõ ${mention('help')}`,
      links,
    ];
  } else if (topic === 'setup') {
    title = '⌘ Hướng dẫn Admin: Cài đặt Server nhanh';
    lines = [
      'Dành cho thành viên có quyền **Quản lý Server** hoặc **Quản trị viên**.',
      '',
      '**Cách 1 — Cài đặt trực quan trên Web Dashboard (Khuyên dùng)**',
      `• Vào **[Dashboard Web](${config.baseUrl}/servers)** → Đăng nhập Discord → Chọn server.`,
      '• Bật/tắt dễ dàng: **Chào đón & Join Roles**, **Role thưởng**, **Reaction Roles**, **Tin nhắn Embed**, **AutoMod**, **Nhật ký máy chủ**.',
      '',
      '**Cách 2 — Dùng nhanh ngay trong Discord**',
      `• ${mention('setup')} \`view\` — Xem toàn bộ cài đặt hiện tại.`,
      `• ${mention('setup')} \`welcome\` / \`goodbye\` — Bật lời chào hoặc tạm biệt.`,
      `• ${mention('setup')} \`addrole\` / \`removerole\` — Thêm hoặc xóa mốc role thưởng theo cấp.`,
      `• ${mention('setup')} \`channel\` — Chọn kênh thông báo lên cấp.`,
      '',
      '**Lưu ý quan trọng:** Vào *Cài đặt máy chủ → Vai trò* và kéo role của **Hutao-Chan** nằm **TRÊN** các role muốn bot tự trao.',
      '',
      `✦ Quay lại danh sách tổng: gõ ${mention('help')}`,
      links,
    ];
  } else if (topic === 'mod') {
    title = '⚑ Hướng dẫn Admin: Kiểm duyệt (/mod) & AutoMod';
    lines = [
      'Bộ lệnh kiểm duyệt giúp giữ server gọn gàng, mọi hành động đều tự lưu vào hồ sơ (Mod Cases) và Nhật ký máy chủ.',
      '',
      '**Các lệnh `/mod` thường dùng:**',
      `• ${mention('mod')} \`warn user:@tên reason:...\`: Cảnh cáo thành viên.`,
      `• ${mention('mod')} \`warnings user:@tên\` / \`clearwarns\`: Xem hoặc xóa cảnh cáo.`,
      `• ${mention('mod')} \`timeout user:@tên minutes:10 reason:...\`: Khóa nhắn/thoại tạm thời.`,
      `• ${mention('mod')} \`kick\` / \`ban\`: Đuổi hoặc cấm thành viên khỏi server.`,
      `• ${mention('mod')} \`purge amount:20\`: Xóa nhanh tối đa 100 tin nhắn gần nhất.`,
      `• ${mention('mod')} \`lock\` / \`unlock\`: Khóa hoặc mở khóa kênh chat hiện tại.`,
      `• ${mention('mod')} \`cases\`: Xem danh sách các hồ sơ xử lý gần đây.`,
      '',
      '**Bật AutoMod tự động:** Mở Dashboard → tab **Kiểm duyệt & AutoMod** để bật chống spam, chặn link mời Discord và lọc từ cấm.',
      '',
      `✦ Quay lại danh sách tổng: gõ ${mention('help')}`,
      links,
    ];
  } else {
    lines = [
      '**Cách dùng `/help` cực đơn giản:**',
      `• Bấm trực tiếp vào các lệnh màu xanh bên dưới để chạy ngay.`,
      `• Muốn xem hướng dẫn chi tiết từng bước? Gõ ${mention('help')} rồi chọn mục ở ô **\`muc\`** (\`xp\`, \`roles\`, \`setup\`, \`mod\`).`,
      '',
      '**✦ Lệnh cho mọi thành viên**',
      `${mention('rank')} — Xem cấp độ & thanh XP`,
      `${mention('profile')} — Xem huy hiệu & thành tựu`,
      `${mention('leaderboard')} — Xem bảng xếp hạng server`,
      `${mention('games')} — Tự chọn / gỡ role game`,
      `${mention('help')} — Mở hướng dẫn này`,
      '',
      '**⌘ Lệnh cho Quản trị viên**',
      `${mention('setup')} — Cài đặt chào mừng, XP, role thưởng`,
      `${mention('mod')} — Cảnh cáo, timeout, kick, ban, dọn tin, khóa kênh`,
      '',
      '**✧ Tốc độ nhận XP của server**',
      chat
        ? `• **Chat:** ${chat.min}–${chat.max} XP / tin (chờ ${chat.cooldownSeconds}s)  ·  **Voice:** ${voice ? `${voice.rewardPerMinute} XP/phút (≥${voice.minChannelMembers} người)` : '2 XP/phút'}`
        : '• Nhắn tin và trò chuyện phòng voice để tích lũy XP, lên cấp tự động.',
      '',
      links,
    ];
  }

  const embed = new EmbedBuilder()
    .setColor(config.theme.color)
    .setTitle(title)
    .setDescription(lines.filter(Boolean).join('\n'))
    .setFooter({ text: config.theme.footerText });

  await interaction.editReply({ embeds: [embed] });
}
