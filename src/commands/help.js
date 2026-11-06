import { SlashCommandBuilder, EmbedBuilder, ApplicationIntegrationType, InteractionContextType, chatInputApplicationCommandMention } from 'discord.js';
import { config } from '../config/index.js';
import { getGuildConfig } from '../services/guildConfig.js';

export const data = new SlashCommandBuilder().setName('help').setDescription('Hướng dẫn sử dụng Hutao-Chan')
  .setIntegrationTypes(ApplicationIntegrationType.GuildInstall, ApplicationIntegrationType.UserInstall)
  .setContexts(InteractionContextType.Guild, InteractionContextType.BotDM, InteractionContextType.PrivateChannel);

export async function execute(interaction) {
  await interaction.deferReply();
  const manager = interaction.client?.application?.commands;
  // Help remains useful even while Discord's command-list endpoint is rate limited.
  const commands = manager?.cache?.size ? manager.cache : interaction.client?.registeredCommands;
  const mention = name => {
    const command = commands?.find(command => command.name === name && command.type === 1);
    return command ? chatInputApplicationCommandMention(name, command.id) : `**/${name}**`;
  };
  const settings = interaction.guildId ? await getGuildConfig(interaction.guildId) : null;
  const chat = settings?.xpSettings.chat;
  const voice = settings?.xpSettings.voice;
  const chatDesc = chat
    ? `• **Nhắn tin trò chuyện:** Nhận ngẫu nhiên **${chat.min}–${chat.max} XP** mỗi tin nhắn (giãn cách ${chat.cooldownSeconds}s để giữ không gian vui vẻ).`
    : '• **Nhắn tin:** Tích lũy điểm kinh nghiệm sau mỗi cuộc trò chuyện cùng bạn bè.';
  const voiceDesc = voice
    ? `• **Đàm thoại phòng Voice:** Tự động nhận **${voice.rewardPerMinute} XP mỗi phút** khi trò chuyện cùng từ ${voice.minChannelMembers} người bạn (hãy bật mic & tai nghe nha~).`
    : '• **Phòng Voice:** Tự động nhận XP khi tham gia đàm thoại cùng bạn bè.';
  const modeDesc = settings
    ? `• **Phần thưởng danh hiệu:** ${settings.levelMode === 'role_mapping' ? 'Thăng cấp sẽ tự động nâng cấp bạn lên vai trò danh giá mới nhất!' : 'Càng lên cấp cao, bạn càng sưu tập được nhiều vai trò vinh dự tích lũy!'}`
    : '';

  const embed = new EmbedBuilder().setColor(config.theme.color).setTitle('✿ Hutao-Chan • Hướng dẫn cộng đồng')
    .setDescription([
      'Xin chào! Mình là **Hutao-Chan** — người bạn đồng hành ghi dấu từng khoảnh khắc và cột mốc đáng nhớ của bạn trong máy chủ này~',
      '',
      '✦ **KHÁM PHÁ BẢN THÂN & BẠN BÈ**',
      `${mention('rank')} \`[@người_dùng]\` — Khoe thẻ cấp độ cá nhân với thanh tiến độ XP rực rỡ và thứ hạng hiện tại.`,
      `${mention('profile')} \`[@người_dùng]\` — Mở tủ huy hiệu thành tựu, ngắm nhìn những cột mốc vinh quang bạn đã đạt được.`,
      `${mention('leaderboard')} — Xem Bảng Vàng Vinh Danh! Cạnh tranh thứ hạng theo tuần, theo tháng hoặc toàn thời gian.`,
      `${mention('games')} — Tự chọn các tựa game bạn yêu thích để nhận vai trò và tìm đồng đội cùng chơi.`,
      `${mention('help')} — Mở lại trang hướng dẫn thân thiện này bất cứ lúc nào.`,
      '',
      '⌘ **DÀNH CHO QUẢN TRỊ VIÊN**',
      `${mention('setup')} — Tùy chỉnh nhanh lời chào mừng, vai trò thưởng và các tính năng ngay trong Discord.`,
      '',
      '✧ **CÁCH TÍCH LŨY KINH NGHIỆM (XP)**',
      chatDesc,
      voiceDesc,
      modeDesc,
      '',
      `↗ [Mở Dashboard Quản Lý](${config.baseUrl}/servers) • [Xem Hướng Dẫn Chi Tiết](${config.baseUrl}/docs)`,
    ].filter(Boolean).join('\n')).setFooter({ text: config.theme.footerText });
  await interaction.editReply({ embeds: [embed] });
}
