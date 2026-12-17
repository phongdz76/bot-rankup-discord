import {
  SlashCommandBuilder,
  EmbedBuilder,
  PermissionFlagsBits,
  ApplicationIntegrationType,
  InteractionContextType,
  MessageFlags,
  ChannelType,
} from 'discord.js';
import { config } from '../config/index.js';
import { createModCase, listModCases, getUserWarnings, clearUserWarnings } from '../services/moderation.js';

export const data = new SlashCommandBuilder()
  .setName('mod')
  .setDescription('Bộ công cụ kiểm duyệt máy chủ (cảnh cáo, timeout, kick, ban, dọn tin, khóa kênh)')
  .setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
  .setContexts(InteractionContextType.Guild)
  .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
  .addSubcommand(sub => sub.setName('warn').setDescription('Cảnh cáo thành viên và lưu hồ sơ')
    .addUserOption(o => o.setName('user').setDescription('Thành viên cần cảnh cáo').setRequired(true))
    .addStringOption(o => o.setName('reason').setDescription('Lý do cảnh cáo').setRequired(true).setMaxLength(400)))
  .addSubcommand(sub => sub.setName('warnings').setDescription('Xem danh sách cảnh cáo đang hoạt động của thành viên')
    .addUserOption(o => o.setName('user').setDescription('Thành viên cần xem').setRequired(true)))
  .addSubcommand(sub => sub.setName('clearwarns').setDescription('Xóa toàn bộ cảnh cáo đang hoạt động của thành viên')
    .addUserOption(o => o.setName('user').setDescription('Thành viên cần xóa cảnh cáo').setRequired(true)))
  .addSubcommand(sub => sub.setName('timeout').setDescription('Tạm khóa nhắn tin/nói chuyện của thành viên')
    .addUserOption(o => o.setName('user').setDescription('Thành viên cần timeout').setRequired(true))
    .addIntegerOption(o => o.setName('minutes').setDescription('Số phút (1–40320)').setRequired(true).setMinValue(1).setMaxValue(40320))
    .addStringOption(o => o.setName('reason').setDescription('Lý do').setMaxLength(400)))
  .addSubcommand(sub => sub.setName('kick').setDescription('Đuổi thành viên khỏi máy chủ')
    .addUserOption(o => o.setName('user').setDescription('Thành viên cần đuổi').setRequired(true))
    .addStringOption(o => o.setName('reason').setDescription('Lý do').setMaxLength(400)))
  .addSubcommand(sub => sub.setName('ban').setDescription('Cấm thành viên khỏi máy chủ')
    .addUserOption(o => o.setName('user').setDescription('Thành viên cần cấm').setRequired(true))
    .addStringOption(o => o.setName('reason').setDescription('Lý do').setMaxLength(400))
    .addIntegerOption(o => o.setName('delete_days').setDescription('Xóa tin nhắn trong X ngày gần nhất (0–7)').setMinValue(0).setMaxValue(7)))
  .addSubcommand(sub => sub.setName('purge').setDescription('Xóa nhanh nhiều tin nhắn gần nhất trong kênh hiện tại')
    .addIntegerOption(o => o.setName('amount').setDescription('Số tin nhắn cần xóa (1–100)').setRequired(true).setMinValue(1).setMaxValue(100))
    .addUserOption(o => o.setName('user').setDescription('Chỉ xóa tin của thành viên này (tùy chọn)')))
  .addSubcommand(sub => sub.setName('lock').setDescription('Khóa kênh không cho @everyone gửi tin nhắn')
    .addChannelOption(o => o.setName('channel').setDescription('Kênh cần khóa (mặc định kênh hiện tại)').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement))
    .addStringOption(o => o.setName('reason').setDescription('Lý do khóa kênh').setMaxLength(300)))
  .addSubcommand(sub => sub.setName('unlock').setDescription('Mở khóa kênh cho @everyone gửi tin nhắn trở lại')
    .addChannelOption(o => o.setName('channel').setDescription('Kênh cần mở khóa (mặc định kênh hiện tại)').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)))
  .addSubcommand(sub => sub.setName('cases').setDescription('Xem lịch sử hồ sơ kiểm duyệt gần đây')
    .addUserOption(o => o.setName('user').setDescription('Lọc theo thành viên (tùy chọn)')));

function canModerateTarget(guild, moderator, botMember, targetMember) {
  if (!targetMember) return { ok: true };
  if (targetMember.id === guild.ownerId) return { ok: false, error: 'Không thể áp dụng biện pháp kiểm duyệt lên Chủ máy chủ.' };
  if (targetMember.id === moderator.id) return { ok: false, error: 'Bạn không thể tự thực hiện lệnh này lên chính mình.' };
  if (targetMember.id === botMember.id) return { ok: false, error: 'Không thể thực hiện lệnh này lên chính bot.' };
  const isOwner = moderator.id === guild.ownerId;
  if (!isOwner && moderator.roles.highest.position <= targetMember.roles.highest.position) {
    return { ok: false, error: 'Vai trò của bạn phải cao hơn đối tượng để thực hiện thao tác này.' };
  }
  if (botMember.roles.highest.position <= targetMember.roles.highest.position) {
    return { ok: false, error: 'Vai trò của Hutao-Chan phải nằm trên đối tượng để thực hiện thao tác này.' };
  }
  return { ok: true };
}

export async function execute(interaction) {
  if (!interaction.inGuild()) {
    return interaction.reply({ content: 'Chỉ dùng lệnh này trong máy chủ.', flags: MessageFlags.Ephemeral });
  }
  const sub = interaction.options.getSubcommand();
  const guild = interaction.guild;
  const moderator = interaction.member;
  const botMember = await guild.members.fetchMe();

  const replyErr = msg => interaction.reply({ content: `✕ ${msg}`, flags: MessageFlags.Ephemeral });

  if (sub === 'warnings') {
    if (!moderator.permissions.has(PermissionFlagsBits.ModerateMembers)) return replyErr('Bạn cần quyền Kiểm duyệt thành viên.');
    const user = interaction.options.getUser('user', true);
    const warnings = await getUserWarnings(guild.id, user.id);
    const embed = new EmbedBuilder()
      .setColor(config.theme.color)
      .setTitle(`⚑ Cảnh cáo của ${user.username}`)
      .setDescription(warnings.length
        ? warnings.map(c => `**#${c.caseNumber}** · \`${c.action}\` · ${c.reason} *(bởi <@${c.moderatorId}>)*`).join('\n')
        : 'Thành viên này hiện không có cảnh cáo nào.')
      .setFooter({ text: config.theme.footerText });
    return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
  }

  if (sub === 'clearwarns') {
    if (!moderator.permissions.has(PermissionFlagsBits.ModerateMembers)) return replyErr('Bạn cần quyền Kiểm duyệt thành viên.');
    const user = interaction.options.getUser('user', true);
    const count = await clearUserWarnings(guild.id, user.id);
    return interaction.reply({ content: `✦ Đã xóa **${count}** cảnh cáo đang hoạt động của <@${user.id}>.`, flags: MessageFlags.Ephemeral });
  }

  if (sub === 'cases') {
    if (!moderator.permissions.has(PermissionFlagsBits.ModerateMembers)) return replyErr('Bạn cần quyền Kiểm duyệt thành viên.');
    const user = interaction.options.getUser('user');
    const cases = await listModCases(guild.id, { targetId: user?.id || null, limit: 15 });
    const embed = new EmbedBuilder()
      .setColor(config.theme.color)
      .setTitle(user ? `⚑ Hồ sơ kiểm duyệt · ${user.username}` : '⚑ Hồ sơ kiểm duyệt gần đây')
      .setDescription(cases.length
        ? cases.map(c => `**#${c.caseNumber}** · \`${c.action}\` · <@${c.targetId}> — ${c.reason}`).join('\n')
        : 'Chưa có hồ sơ kiểm duyệt nào.')
      .setFooter({ text: config.theme.footerText });
    return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
  }

  if (sub === 'warn') {
    if (!moderator.permissions.has(PermissionFlagsBits.ModerateMembers)) return replyErr('Bạn cần quyền Kiểm duyệt thành viên.');
    const user = interaction.options.getUser('user', true);
    const reason = interaction.options.getString('reason', true);
    const targetMember = await guild.members.fetch(user.id).catch(() => null);
    const check = canModerateTarget(guild, moderator, botMember, targetMember);
    if (!check.ok) return replyErr(check.error);
    const modCase = await createModCase({
      guild, action: 'warn', targetId: user.id, targetTag: user.tag || user.username,
      moderatorId: interaction.user.id, moderatorTag: interaction.user.tag || interaction.user.username, reason,
    });
    const total = (await getUserWarnings(guild.id, user.id)).length;
    return interaction.reply({
      content: `⚑ Đã cảnh cáo <@${user.id}> (Hồ sơ **#${modCase.caseNumber}**, tổng **${total}** cảnh cáo).\nLý do: ${reason}`,
      allowedMentions: { parse: [] },
    });
  }

  if (sub === 'timeout') {
    if (!moderator.permissions.has(PermissionFlagsBits.ModerateMembers)) return replyErr('Bạn cần quyền Kiểm duyệt thành viên.');
    if (!botMember.permissions.has(PermissionFlagsBits.ModerateMembers)) return replyErr('Bot thiếu quyền Kiểm duyệt thành viên (Moderate Members).');
    const user = interaction.options.getUser('user', true);
    const minutes = interaction.options.getInteger('minutes', true);
    const reason = interaction.options.getString('reason') || 'Không ghi lý do';
    const targetMember = await guild.members.fetch(user.id).catch(() => null);
    if (!targetMember) return replyErr('Không tìm thấy thành viên trong máy chủ.');
    const check = canModerateTarget(guild, moderator, botMember, targetMember);
    if (!check.ok) return replyErr(check.error);
    await targetMember.timeout(minutes * 60_000, `[${interaction.user.tag}] ${reason}`);
    const modCase = await createModCase({
      guild, action: 'timeout', targetId: user.id, targetTag: user.tag || user.username,
      moderatorId: interaction.user.id, moderatorTag: interaction.user.tag || interaction.user.username, reason, durationMinutes: minutes,
    });
    return interaction.reply({
      content: `⚑ Đã timeout <@${user.id}> trong **${minutes} phút** (Hồ sơ **#${modCase.caseNumber}**).\nLý do: ${reason}`,
      allowedMentions: { parse: [] },
    });
  }

  if (sub === 'kick') {
    if (!moderator.permissions.has(PermissionFlagsBits.KickMembers)) return replyErr('Bạn cần quyền Đuổi thành viên (Kick Members).');
    if (!botMember.permissions.has(PermissionFlagsBits.KickMembers)) return replyErr('Bot thiếu quyền Đuổi thành viên (Kick Members).');
    const user = interaction.options.getUser('user', true);
    const reason = interaction.options.getString('reason') || 'Không ghi lý do';
    const targetMember = await guild.members.fetch(user.id).catch(() => null);
    if (!targetMember) return replyErr('Không tìm thấy thành viên trong máy chủ.');
    const check = canModerateTarget(guild, moderator, botMember, targetMember);
    if (!check.ok) return replyErr(check.error);
    await targetMember.kick(`[${interaction.user.tag}] ${reason}`);
    const modCase = await createModCase({
      guild, action: 'kick', targetId: user.id, targetTag: user.tag || user.username,
      moderatorId: interaction.user.id, moderatorTag: interaction.user.tag || interaction.user.username, reason,
    });
    return interaction.reply({
      content: `⚑ Đã đuổi **${user.username}** khỏi máy chủ (Hồ sơ **#${modCase.caseNumber}**).\nLý do: ${reason}`,
      allowedMentions: { parse: [] },
    });
  }

  if (sub === 'ban') {
    if (!moderator.permissions.has(PermissionFlagsBits.BanMembers)) return replyErr('Bạn cần quyền Cấm thành viên (Ban Members).');
    if (!botMember.permissions.has(PermissionFlagsBits.BanMembers)) return replyErr('Bot thiếu quyền Cấm thành viên (Ban Members).');
    const user = interaction.options.getUser('user', true);
    const reason = interaction.options.getString('reason') || 'Không ghi lý do';
    const deleteDays = interaction.options.getInteger('delete_days') || 0;
    const targetMember = await guild.members.fetch(user.id).catch(() => null);
    const check = canModerateTarget(guild, moderator, botMember, targetMember);
    if (!check.ok) return replyErr(check.error);
    await guild.members.ban(user.id, { deleteMessageSeconds: deleteDays * 86400, reason: `[${interaction.user.tag}] ${reason}` });
    const modCase = await createModCase({
      guild, action: 'ban', targetId: user.id, targetTag: user.tag || user.username,
      moderatorId: interaction.user.id, moderatorTag: interaction.user.tag || interaction.user.username, reason,
    });
    return interaction.reply({
      content: `⚑ Đã cấm **${user.username}** khỏi máy chủ (Hồ sơ **#${modCase.caseNumber}**).\nLý do: ${reason}`,
      allowedMentions: { parse: [] },
    });
  }

  if (sub === 'purge') {
    if (!moderator.permissions.has(PermissionFlagsBits.ManageMessages)) return replyErr('Bạn cần quyền Quản lý tin nhắn (Manage Messages).');
    if (!interaction.channel.permissionsFor(botMember)?.has(PermissionFlagsBits.ManageMessages)) {
      return replyErr('Bot thiếu quyền Quản lý tin nhắn trong kênh này.');
    }
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const amount = interaction.options.getInteger('amount', true);
    const filterUser = interaction.options.getUser('user');
    const fetched = await interaction.channel.messages.fetch({ limit: Math.min(amount * (filterUser ? 2 : 1), 100) });
    const targets = filterUser ? fetched.filter(m => m.author?.id === filterUser.id).first(amount) : [...fetched.values()].slice(0, amount);
    const deleted = await interaction.channel.bulkDelete(targets, true);
    await createModCase({
      guild, action: 'purge', targetId: filterUser?.id || interaction.channelId,
      targetTag: filterUser ? filterUser.username : `#${interaction.channel.name}`,
      moderatorId: interaction.user.id, moderatorTag: interaction.user.tag || interaction.user.username,
      reason: `Xóa ${deleted.size} tin nhắn trong #${interaction.channel.name}`,
    });
    return interaction.editReply({ content: `✦ Đã dọn **${deleted.size}** tin nhắn trong kênh này.` });
  }

  if (sub === 'lock' || sub === 'unlock') {
    if (!moderator.permissions.has(PermissionFlagsBits.ManageChannels)) return replyErr('Bạn cần quyền Quản lý kênh (Manage Channels).');
    const channel = interaction.options.getChannel('channel') || interaction.channel;
    if (!channel.permissionsFor(botMember)?.has(PermissionFlagsBits.ManageChannels)) {
      return replyErr(`Bot thiếu quyền Quản lý kênh trong #${channel.name}.`);
    }
    const locking = sub === 'lock';
    const reason = interaction.options.getString('reason') || (locking ? 'Khóa kênh tạm thời' : 'Mở khóa kênh');
    await channel.permissionOverwrites.edit(guild.roles.everyone, { SendMessages: locking ? false : null }, { reason });
    const modCase = await createModCase({
      guild, action: sub, targetId: channel.id, targetTag: `#${channel.name}`,
      moderatorId: interaction.user.id, moderatorTag: interaction.user.tag || interaction.user.username, reason,
    });
    return interaction.reply({
      content: locking
        ? `⚑ Đã khóa kênh <#${channel.id}> (Hồ sơ **#${modCase.caseNumber}**). Lý do: ${reason}`
        : `✦ Đã mở khóa kênh <#${channel.id}> (Hồ sơ **#${modCase.caseNumber}**).`,
    });
  }
}
