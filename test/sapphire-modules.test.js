import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { Collection, PermissionsBitField, PermissionFlagsBits, ChannelType } from 'discord.js';
import { getDefaultGuildConfig } from '../src/config/index.js';
import { GuildConfig } from '../src/models/GuildConfig.js';
import { ReactionRolePanel } from '../src/models/ReactionRolePanel.js';
import { CustomMessage } from '../src/models/CustomMessage.js';
import { ModCase } from '../src/models/ModCase.js';
import { saveGuildConfig, validateSettings } from '../src/services/guildConfig.js';
import {
  parseEmojiInput,
  saveReactionRolePanel,
  publishReactionRolePanel,
  handleReactionRoleChange,
} from '../src/services/reactionRoles.js';
import {
  saveCustomMessage,
  sendCustomMessage,
} from '../src/services/customMessages.js';
import {
  evaluateAutoModRules,
  handleAutoModMessage,
  resetSpamTracker,
} from '../src/services/automod.js';
import {
  logMessageDelete,
  logMessageUpdate,
  logMemberJoin,
  logMemberRoleUpdate,
  logVoiceStateUpdate,
} from '../src/services/logging.js';
import { assignJoinRoles, buildMemberMessagePayload, sendTestWelcomeMessage } from '../src/core/welcome.js';
import * as modCommand from '../src/commands/mod.js';
import * as helpCommand from '../src/commands/help.js';
import request from 'supertest';
import { createWebApp } from '../src/server.js';
import { safeReturnPath } from '../src/dashboard/i18n.js';

const guildId = '911111111111111111';
const channelId = '922222222222222222';
const logChannelId = '933333333333333333';
const role1Id = '944444444444444444';
const role2Id = '955555555555555555';
const adminRoleId = '966666666666666666';
const userId = '977777777777777777';
const modUserId = '988888888888888888';
const botUserId = '999999999999999999';

let mongo;
before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all([GuildConfig.init(), ReactionRolePanel.init(), CustomMessage.init(), ModCase.init()]);
});
after(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});
beforeEach(async () => {
  resetSpamTracker();
  await Promise.all([
    GuildConfig.deleteMany({}),
    ReactionRolePanel.deleteMany({}),
    CustomMessage.deleteMany({}),
    ModCase.deleteMany({}),
  ]);
});

function createMockGuild() {
  const sentMessages = new Map();
  let msgSeq = 100000000000000000n;
  const fullPerms = new PermissionsBitField([
    PermissionFlagsBits.ViewChannel,
    PermissionFlagsBits.SendMessages,
    PermissionFlagsBits.EmbedLinks,
    PermissionFlagsBits.AddReactions,
    PermissionFlagsBits.ReadMessageHistory,
    PermissionFlagsBits.ManageRoles,
    PermissionFlagsBits.ManageMessages,
    PermissionFlagsBits.ModerateMembers,
    PermissionFlagsBits.ManageChannels,
  ]);
  const safeRolePerms = new PermissionsBitField([PermissionFlagsBits.SendMessages]);
  const adminPerms = new PermissionsBitField([PermissionFlagsBits.Administrator]);

  const makeChannel = (id, name) => {
    const ch = {
      id,
      name,
      type: ChannelType.GuildText,
      isTextBased: () => true,
      permissionsFor: () => fullPerms,
      permissionOverwrites: {
        edits: [],
        edit: async (target, perms, opts) => { ch.permissionOverwrites.edits.push({ target, perms, opts }); },
      },
      messages: {
        fetch: async targetId => sentMessages.get(targetId) || null,
      },
      send: async payload => {
        msgSeq += 1n;
        const msgId = String(msgSeq);
        const reactions = [];
        const msg = {
          id: msgId,
          channelId: id,
          guild,
          author: { id: botUserId },
          payload,
          reactions,
          url: `https://discord.com/channels/${guildId}/${id}/${msgId}`,
          react: async emoji => { reactions.push(emoji); },
          edit: async newPayload => { msg.payload = newPayload; return msg; },
          delete: async () => { sentMessages.delete(msgId); },
        };
        sentMessages.set(msgId, msg);
        return msg;
      },
    };
    return ch;
  };

  const roles = new Collection([
    [role1Id, { id: role1Id, name: 'VAL', position: 5, editable: true, managed: false, permissions: safeRolePerms }],
    [role2Id, { id: role2Id, name: 'LOL', position: 4, editable: true, managed: false, permissions: safeRolePerms }],
    [adminRoleId, { id: adminRoleId, name: 'Admin', position: 20, editable: true, managed: false, permissions: adminPerms }],
  ]);

  const mainChannel = makeChannel(channelId, 'role-game');
  const logChannel = makeChannel(logChannelId, 'server-logs');
  const channels = new Collection([
    [channelId, mainChannel],
    [logChannelId, logChannel],
  ]);

  const memberRoles = new Collection();
  const member = {
    id: userId,
    displayName: 'TestMember',
    user: { id: userId, username: 'TestMember', tag: 'TestMember#0001', bot: false, displayAvatarURL: () => 'https://cdn.discordapp.com/embed/avatars/0.png', createdTimestamp: Date.now() - 86400000 * 30 },
    roles: {
      cache: memberRoles,
      highest: { position: 2 },
      add: async id => { const r = roles.get(id); if (r) memberRoles.set(id, r); },
      remove: async id => { memberRoles.delete(id); },
    },
    timeouts: [],
    timeout: async (ms, reason) => { member.timeouts.push({ ms, reason }); },
    moderatable: true,
  };

  const botMember = {
    id: botUserId,
    permissions: fullPerms,
    roles: { highest: { position: 15 }, cache: new Collection() },
    user: { id: botUserId, username: 'Hutao-Chan', displayAvatarURL: () => 'https://cdn.discordapp.com/embed/avatars/1.png' },
  };

  const guild = {
    id: guildId,
    name: 'Hội Thờ Gái Anime',
    ownerId: modUserId,
    memberCount: 42,
    client: { user: { id: botUserId, tag: 'Hutao-Chan#0000' } },
    channels: { cache: channels, fetch: async id => (id ? channels.get(id) : channels) },
    roles: { cache: roles, fetch: async id => (id ? roles.get(id) : roles), everyone: { id: guildId } },
    emojis: {
      cache: new Collection([
        ['1338204471020486716', { id: '1338204471020486716', name: 'FakeNitroEmoji', animated: false }],
      ]),
      fetch: async () => guild.emojis.cache,
    },
    members: {
      me: botMember,
      cache: new Collection([[userId, member]]),
      fetchMe: async () => botMember,
      fetch: async id => (!id ? guild.members.cache : id === userId ? member : id === botUserId ? botMember : null),
    },
  };
  member.guild = guild;
  return { guild, mainChannel, logChannel, member, sentMessages };
}

test('reaction roles parse custom/unicode emojis, publish embed with reactions, and toggle roles in multiple/single modes', async () => {
  const { guild, member, sentMessages } = createMockGuild();
  assert.deepEqual(parseEmojiInput('<:e:1338204471020486716>'), {
    emoji: '<:e:1338204471020486716>',
    emojiKey: '1338204471020486716',
    reactIdentifier: '1338204471020486716',
  });
  assert.equal(parseEmojiInput('🎮').emojiKey, '🎮');

  // Reject unsafe admin role in reaction roles
  await assert.rejects(() => saveReactionRolePanel(guild, {
    name: 'Unsafe',
    items: [{ emoji: '🎮', roleId: adminRoleId }],
  }), /quyền quản trị/);

  const saved = await saveReactionRolePanel(guild, {
    name: 'Pick Role Game',
    title: 'Pick Role Game',
    description: 'React để nhận vai trò',
    color: '#0099ff',
    mode: 'single',
    items: [
      { emoji: '<:e:1338204471020486716>', roleId: role1Id },
      { emoji: '🎮', roleId: role2Id },
    ],
  });

  const published = await publishReactionRolePanel(guild, saved._id, channelId);
  assert.equal(published.panel.channelId, channelId);
  assert(published.panel.messageId);
  const posted = sentMessages.get(published.panel.messageId);
  assert.deepEqual(posted.reactions, ['1338204471020486716', '🎮']);

  // React with first emoji -> gets role1 and updates live member count in embed
  await handleReactionRoleChange({ message: posted, emoji: { id: '1338204471020486716', name: 'e' } }, member.user, true);
  assert(member.roles.cache.has(role1Id));
  assert.match(posted.payload.embeds[0].data.fields[0].value, /\*\*1\*\* thành viên/);

  // React with second emoji in single mode -> gets role2 and removes role1
  await handleReactionRoleChange({ message: posted, emoji: { id: null, name: '🎮' } }, member.user, true);
  assert(member.roles.cache.has(role2Id));
  assert(!member.roles.cache.has(role1Id));

  // Unreact second emoji -> removes role2 and resets count to 0
  await handleReactionRoleChange({ message: posted, emoji: { id: null, name: '🎮' } }, member.user, false);
  assert(!member.roles.cache.has(role2Id));
  assert(!posted.payload.embeds[0].data.fields[0].value.includes('**1** thành viên'));
});

test('welcome/goodbye supports join roles, custom embed color/title/banner and test send', async () => {
  const { guild, member, sentMessages } = createMockGuild();
  const base = getDefaultGuildConfig(guildId);
  base.welcome = {
    enabled: true,
    channelId,
    useEmbed: true,
    title: 'Chào mừng {username}!',
    color: '#0099ff',
    imageUrl: 'https://cdn.discordapp.com/embed/avatars/0.png',
    message: 'Xin chào {user} tại **{server}** (#{memberCount})',
  };
  base.joinRoles = [role1Id];

  assert.throws(() => validateSettings({ ...base, welcome: { ...base.welcome, color: 'red' } }, guildId), /mã màu/);
  assert.throws(() => validateSettings({ ...base, welcome: { ...base.welcome, imageUrl: 'http://insecure.example/a.png' } }, guildId), /HTTPS/);

  const saved = await saveGuildConfig(guild, base, 0);
  assert.deepEqual(saved.joinRoles, [role1Id]);

  const assigned = await assignJoinRoles(member, saved);
  assert.deepEqual(assigned, [role1Id]);
  assert(member.roles.cache.has(role1Id));

  const payload = buildMemberMessagePayload(saved.welcome, member, 'welcome');
  assert.equal(payload.embeds[0].data.title, 'Chào mừng TestMember!');
  assert.equal(payload.embeds[0].data.image.url, 'https://cdn.discordapp.com/embed/avatars/0.png');

  const testResult = await sendTestWelcomeMessage(guild, 'welcome', userId);
  assert(testResult.url.includes(channelId));
  assert.equal(sentMessages.size, 1);
});

test('custom messages builder saves templates, sends new messages, and edits existing bot messages', async () => {
  const { guild, sentMessages } = createMockGuild();
  const tpl = await saveCustomMessage(guildId, {
    name: 'Nội quy server',
    content: 'Đọc kỹ trước khi chat!',
    useEmbed: true,
    embed: {
      title: 'Nội quy máy chủ',
      description: 'Tôn trọng mọi người.',
      color: '#b31e1e',
      fields: [{ name: 'Điều 1', value: 'Không spam', inline: false }],
    },
  });

  const sent = await sendCustomMessage(guild, tpl._id, channelId);
  assert(sent.messageId);
  assert.equal(sentMessages.get(sent.messageId).payload.embeds[0].data.title, 'Nội quy máy chủ');

  // Update template and edit the existing Discord message in place
  await saveCustomMessage(guildId, {
    name: 'Nội quy server',
    content: 'Đã cập nhật!',
    useEmbed: true,
    embed: { title: 'Nội quy v2', description: 'Vui vẻ hòa đồng.', color: '#0099ff', fields: [] },
  }, tpl._id);

  const edited = await sendCustomMessage(guild, tpl._id, channelId, sent.messageId);
  assert.equal(edited.messageId, sent.messageId);
  assert.equal(sentMessages.get(sent.messageId).payload.embeds[0].data.title, 'Nội quy v2');
});

test('automod catches invites, links, bad words, mass mentions, spam, and logs/timeouts offending members', async () => {
  const { guild, mainChannel, member, sentMessages } = createMockGuild();
  const base = getDefaultGuildConfig(guildId);
  base.autoMod = {
    enabled: true,
    blockInvites: true,
    blockLinks: true,
    allowedDomains: ['youtube.com'],
    badWords: ['tucam'],
    spamEnabled: true,
    spamMaxMessages: 3,
    spamWindowSeconds: 5,
    maxMentions: 3,
    action: 'timeout',
    timeoutMinutes: 10,
    ignoredChannels: [],
    ignoredRoles: [],
  };
  base.logging = {
    enabled: true,
    channelId: logChannelId,
    events: { messageDelete: true, messageEdit: true, memberJoin: true, memberLeave: true, memberRoleUpdate: true, voiceActivity: true, moderation: true },
    ignoredChannels: [],
  };
  await saveGuildConfig(guild, base, 0);

  assert.equal(evaluateAutoModRules({ content: 'Vào discord.gg/abc123 ngay' }, base.autoMod).rule, 'invite');
  assert.equal(evaluateAutoModRules({ content: 'Xem https://youtube.com/watch?v=1' }, base.autoMod), null);
  assert.equal(evaluateAutoModRules({ content: 'Vào https://evil.example/phish' }, base.autoMod).rule, 'link');
  assert.equal(evaluateAutoModRules({ content: 'Nói TUCAM nè' }, base.autoMod).rule, 'badword');
  assert.equal(evaluateAutoModRules({ content: 'ping', mentions: { users: new Map([['1', 1], ['2', 2]]), roles: new Map([['3', 3]]) } }, base.autoMod).rule, 'mentions');

  const spamMsg = { guildId, author: { id: userId }, content: 'hi' };
  assert.equal(evaluateAutoModRules(spamMsg, base.autoMod, 1000), null);
  assert.equal(evaluateAutoModRules(spamMsg, base.autoMod, 1500), null);
  assert.equal(evaluateAutoModRules(spamMsg, base.autoMod, 2000).rule, 'spam');

  let deleted = false;
  const blocked = await handleAutoModMessage({
    guild,
    guildId,
    channelId,
    channel: mainChannel,
    client: guild.client,
    author: member.user,
    member,
    content: 'Join discord.gg/spammer',
    deletable: true,
    delete: async () => { deleted = true; },
  });
  assert.equal(blocked, true);
  assert.equal(deleted, true);
  assert.equal(member.timeouts.length, 1);
  assert.equal(member.timeouts[0].ms, 10 * 60_000);
  const cases = await ModCase.find({ guildId }).lean();
  assert.equal(cases.length, 1);
  assert.equal(cases[0].action, 'automod');
  // Log channel should have received the moderation log embed
  const logMsgs = [...sentMessages.values()].filter(m => m.channelId === logChannelId);
  assert.equal(logMsgs.length, 1);
});

test('server logging records delete, edit, join, role update and voice events and respects ignored channels', async () => {
  const { guild, member, sentMessages } = createMockGuild();
  const base = getDefaultGuildConfig(guildId);
  base.logging = {
    enabled: true,
    channelId: logChannelId,
    events: { messageDelete: true, messageEdit: true, memberJoin: true, memberLeave: true, memberRoleUpdate: true, voiceActivity: true, moderation: true },
    ignoredChannels: [],
  };
  await saveGuildConfig(guild, base, 0);

  await logMessageDelete({ guild, channelId, author: member.user, content: 'Tin nhắn bị xóa' });
  await logMessageUpdate({ content: 'Bản cũ' }, { guild, channelId, author: member.user, content: 'Bản mới', url: 'https://discord.com/channels/1/2/3' });
  await logMemberJoin(member);
  await logMemberRoleUpdate(
    { roles: { cache: new Collection() } },
    { ...member, roles: { cache: new Collection([[role1Id, { id: role1Id }]]) } },
  );
  await logVoiceStateUpdate({ guild, member, channelId: null }, { guild, member, channelId });

  const logMsgs = [...sentMessages.values()].filter(m => m.channelId === logChannelId);
  assert.equal(logMsgs.length, 5);
});

test('/mod command creates warn cases, lists/clears warnings, and locks/unlocks channels', async () => {
  const { guild, mainChannel, member } = createMockGuild();
  const modPerms = new PermissionsBitField([
    PermissionFlagsBits.ModerateMembers,
    PermissionFlagsBits.ManageChannels,
  ]);
  const makeInteraction = (sub, opts = {}) => {
    const replies = [];
    return {
      replies,
      inGuild: () => true,
      guild,
      channel: mainChannel,
      channelId,
      user: { id: modUserId, tag: 'Owner#0001', username: 'Owner' },
      member: { id: modUserId, permissions: modPerms, roles: { highest: { position: 30 } } },
      options: {
        getSubcommand: () => sub,
        getUser: key => opts[key] || null,
        getString: key => opts[key] || null,
        getInteger: key => opts[key] ?? null,
        getChannel: key => opts[key] || null,
      },
      reply: async payload => { replies.push(payload); },
    };
  };

  const warnIx = makeInteraction('warn', { user: member.user, reason: 'Spam kênh chung' });
  await modCommand.execute(warnIx);
  assert.match(warnIx.replies[0].content, /Hồ sơ \*\*#1\*\*/);

  const listIx = makeInteraction('warnings', { user: member.user });
  await modCommand.execute(listIx);
  assert.match(listIx.replies[0].embeds[0].data.description, /Spam kênh chung/);

  const clearIx = makeInteraction('clearwarns', { user: member.user });
  await modCommand.execute(clearIx);
  assert.match(clearIx.replies[0].content, /Đã xóa \*\*1\*\* cảnh cáo/);

  const lockIx = makeInteraction('lock', { reason: 'Bảo trì kênh' });
  await modCommand.execute(lockIx);
  assert.equal(mainChannel.permissionOverwrites.edits[0].perms.SendMessages, false);
});

test('web language switcher toggles between VI and EN via cookie and prevents open redirects', async () => {
  assert.equal(safeReturnPath('/servers/123'), '/servers/123');
  assert.equal(safeReturnPath('https://evil.example'), '/');
  assert.equal(safeReturnPath('//evil.example'), '/');

  const app = createWebApp({
    client: { isReady: () => true },
    settings: {
      clientId: botUserId,
      mongoUri: '',
      botEnabled: false,
      production: false,
      dashboard: { clientSecret: '', callbackUrl: '', sessionSecret: '' },
    },
  });

  // Default is Vietnamese
  const viLanding = await request(app).get('/').expect(200);
  assert.match(viLanding.text, /<html lang="vi">/);
  assert.match(viLanding.text, /Mời bot vào máy chủ/);

  // Switch to English
  const switchEn = await request(app).get('/lang/en?returnTo=/docs').expect(302);
  assert.equal(switchEn.headers.location, '/docs');
  const enCookie = switchEn.headers['set-cookie'];
  assert(enCookie.some(c => c.startsWith('hutao_lang=en')));

  const enDocs = await request(app).get('/docs').set('Cookie', enCookie).expect(200);
  assert.match(enDocs.text, /<html lang="en">/);
  assert.match(enDocs.text, /Getting started with Hutao-Chan/);

  const enLanding = await request(app).get('/').set('Cookie', enCookie).expect(200);
  assert.match(enLanding.text, /Invite bot to server/);

  // Open redirect attempt falls back to /
  const evilRedirect = await request(app).get('/lang/vi?returnTo=//evil.example').expect(302);
  assert.equal(evilRedirect.headers.location, '/');
});

test('/help shows simple overview, supports topic guides, and uses phong love hutao chan footer', async () => {
  const runHelp = async muc => {
    let reply;
    await helpCommand.execute({
      deferReply: async () => {},
      editReply: async value => { reply = value; },
      options: { getString: key => (key === 'muc' ? muc : null) },
      client: { application: { commands: { cache: new Collection() } } },
    });
    return reply.embeds[0].data;
  };

  const overview = await runHelp(null);
  assert.equal(overview.footer.text, 'phong love hutao chan');
  assert.match(overview.description, /Cách dùng `\/help` cực đơn giản/);
  assert.match(overview.description, /\*\*\/rank\*\*/);
  assert.match(overview.description, /\*\*\/mod\*\*/);

  for (const [muc, expected] of [
    ['xp', /Cách nhận XP/],
    ['roles', /Thả biểu cảm/],
    ['setup', /Cài đặt trực quan trên Web Dashboard/],
    ['mod', /Các lệnh `\/mod` thường dùng/],
  ]) {
    const detail = await runHelp(muc);
    assert.equal(detail.footer.text, 'phong love hutao chan');
    assert.match(detail.description, expected);
  }
});
