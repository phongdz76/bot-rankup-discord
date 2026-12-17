import 'dotenv/config';
import mongoose from 'mongoose';
import { GuildConfig } from '../src/models/GuildConfig.js';
import { ReactionRolePanel } from '../src/models/ReactionRolePanel.js';
import { CustomMessage } from '../src/models/CustomMessage.js';

const GUILD_ID = process.env.GUILD_ID || '1246876653095747634';

const GAME_ROLES = [
  { emoji: '<:e:1338204471020486716>', emojiKey: '1338204471020486716', roleId: '1338197901305708605', label: 'VAL' },
  { emoji: '<:e:1338203849588084796>', emojiKey: '1338203849588084796', roleId: '1338203014472798298', label: 'Minecraft' },
  { emoji: '<:e:1338202609005363320>', emojiKey: '1338202609005363320', roleId: '1338198995540906034', label: 'Strinova' },
  { emoji: '<:e:1338205834223816754>', emojiKey: '1338205834223816754', roleId: '1338203546440564809', label: 'CS2' },
  { emoji: '<:e:1338206538766225499>', emojiKey: '1338206538766225499', roleId: '1338203131145883658', label: 'Genshin' },
  { emoji: '<:e:1338207586138329158>', emojiKey: '1338207586138329158', roleId: '1337817981240999948', label: 'TFT' },
  { emoji: '<:e:1338206602431303771>', emojiKey: '1338206602431303771', roleId: '1338206592763695227', label: 'Honkai Impat 3' },
  { emoji: '<:e:1338207485957378202>', emojiKey: '1338207485957378202', roleId: '1337817772746477588', label: 'LOL' },
  { emoji: '<:e:1338206128986787882>', emojiKey: '1338206128986787882', roleId: '1338209039603073175', label: 'CounterSide' },
];

async function run() {
  if (!process.env.MONGODB_URI) throw new Error('Thiếu MONGODB_URI trong .env');
  await mongoose.connect(process.env.MONGODB_URI);

  const existing = await GuildConfig.findOne({ guildId: GUILD_ID }).lean();
  const validExcludedRoles = [
    ...(existing?.excludedRoles || []),
    '1565995595255255151', // Bot
  ].filter(id => id !== '1291486556569341962'); // Loại bỏ role cũ không còn tồn tại nếu có

  const updatedConfig = await GuildConfig.findOneAndUpdate(
    { guildId: GUILD_ID },
    {
      $set: {
        levelMode: 'role_mapping',
        levelUpChannelId: '1564332594219196587',
        roleRewards: existing?.roleRewards?.length ? existing.roleRewards : [
          { level: 0, roleId: '1291500538088914955', roleName: 'Đáy xã hội' },
          { level: 5, roleId: '1291487128932454441', roleName: 'Người do thái' },
          { level: 15, roleId: '1337817051695153152', roleName: 'Nigger Boy' },
          { level: 30, roleId: '1291489238545596499', roleName: 'Người nhà nước' },
        ],
        roleBaselines: existing?.roleBaselines?.length ? existing.roleBaselines : [
          { level: 30, roleId: '1291487393811136562' },
        ],
        welcome: {
          enabled: true,
          channelId: '1246995592815579216',
          useEmbed: true,
          title: 'Chào mừng đến với {server}!',
          color: '#b31e1e',
          imageUrl: '',
          message: existing?.welcome?.message || '🎊 Chào mừng {user} đã gia nhập **{server}**! Bạn là thành viên thứ **#{memberCount}**. Hãy bắt đầu trò chuyện để tích lũy kinh nghiệm nhé~',
        },
        goodbye: {
          enabled: true,
          channelId: '1246995592815579216',
          useEmbed: true,
          title: 'Tạm biệt thành viên',
          color: '#b31e1e',
          imageUrl: '',
          message: existing?.goodbye?.message || '👋 **{username}** đã rời khỏi **{server}**. Tạm biệt và hẹn gặp lại~',
        },
        joinRoles: ['1291500538088914955'],
        excludedChannels: [...new Set([
          ...(existing?.excludedChannels || []),
          '1292540441958547509', // Nhà Tù
        ])],
        excludedRoles: [...new Set(validExcludedRoles)],
        gameRoles: {
          enabled: true,
          mode: 'multiple',
          roles: GAME_ROLES.map(item => ({ roleId: item.roleId, label: item.label })),
        },
        autoMod: {
          enabled: true,
          blockInvites: true,
          blockLinks: false,
          allowedDomains: ['youtube.com', 'youtu.be', 'tenor.com', 'facebook.com', 'tiktok.com'],
          badWords: [],
          spamEnabled: true,
          spamMaxMessages: 6,
          spamWindowSeconds: 5,
          maxMentions: 6,
          action: 'delete',
          timeoutMinutes: 5,
          ignoredChannels: ['1247010614342062162'], // #🤖bot-command
          ignoredRoles: ['1291487393811136562', '1565995595255255151'], // Đức quốc xã, Bot
        },
        logging: {
          enabled: false,
          channelId: null,
          events: {
            messageDelete: true,
            messageEdit: true,
            memberJoin: true,
            memberLeave: true,
            memberRoleUpdate: true,
            voiceActivity: true,
            moderation: true,
          },
          ignoredChannels: [],
        },
      },
      $inc: { revision: 1 },
    },
    { upsert: true, new: true },
  ).lean();

  // Tạo/cập nhật bảng Reaction Roles giống y hệt bảng Pick Role Game của Sapphire tại #🎮role-game
  const rrPanel = await ReactionRolePanel.findOneAndUpdate(
    { guildId: GUILD_ID, name: 'Pick Role Game' },
    {
      $set: {
        guildId: GUILD_ID,
        name: 'Pick Role Game',
        channelId: '1338195159074083067',
        // Liên kết tạm với tin nhắn hiện có của Sapphire để không gián đoạn; khi bấm "Đăng / Cập nhật lên Discord" sẽ tự gửi bảng mới do Hutao-Chan làm chủ.
        messageId: '1338208528892039321',
        title: 'Pick Role Game',
        description: 'Hãy chọn role game chúng m đang chơi đi mấy thằng mọi\nCác role game: (React để lấy và bỏ react để gỡ role)',
        fieldTitle: 'React to this message to assign yourself roles',
        color: '#0099ff',
        mode: 'multiple',
        items: GAME_ROLES.map(item => ({
          emoji: item.emoji,
          emojiKey: item.emojiKey,
          roleId: item.roleId,
          label: '',
        })),
      },
    },
    { upsert: true, new: true },
  ).lean();

  // Tạo mẫu tin nhắn hướng dẫn sẵn cho #🤖cách-sử-dụng-bot
  const guideTemplate = await CustomMessage.findOneAndUpdate(
    { guildId: GUILD_ID, name: 'Hướng dẫn sử dụng Bot Hutao-Chan' },
    {
      $set: {
        guildId: GUILD_ID,
        name: 'Hướng dẫn sử dụng Bot Hutao-Chan',
        content: '',
        useEmbed: true,
        embed: {
          title: '✿ Hướng dẫn sử dụng Bot Hutao-Chan',
          description: 'Chào mừng bạn đến với **Hội Thờ Gái Anime**! Dưới đây là các tính năng chính bạn có thể sử dụng ngay trong server:',
          color: '#b31e1e',
          imageUrl: '',
          thumbnailUrl: '',
          footerText: 'phong love hutao chan',
          fields: [
            { name: '✦ Xem cấp độ & Hồ sơ', value: 'Dùng `/rank` để xem cấp độ hiện tại, `/profile` để xem huy hiệu thành tựu và `/leaderboard` để xem bảng xếp hạng.', inline: false },
            { name: '◈ Nhận Role Game', value: 'Vào kênh <#1338195159074083067> thả biểu cảm để nhận/gỡ vai trò game hoặc dùng lệnh `/games`.', inline: false },
            { name: '✧ Cách lên cấp', value: 'Trò chuyện bình thường nhận 10–15 XP (giãn cách 30s) và vào phòng thoại cùng từ 2 người trở lên nhận 2 XP/phút.', inline: false },
          ],
        },
        lastChannelId: '1246998257570418780',
      },
    },
    { upsert: true, new: true },
  ).lean();

  console.log('SETUP_DONE', JSON.stringify({
    guildId: GUILD_ID,
    revision: updatedConfig.revision,
    welcomeChannel: updatedConfig.welcome.channelId,
    joinRoles: updatedConfig.joinRoles,
    gameRolesCount: updatedConfig.gameRoles.roles.length,
    reactionRolePanelId: rrPanel._id,
    reactionRoleItems: rrPanel.items.length,
    customMessageId: guideTemplate._id,
  }, null, 2));

  await mongoose.disconnect();
}

run().catch(error => {
  console.error('SETUP_FAILED:', error);
  process.exit(1);
});
