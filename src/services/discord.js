import {
  Client,
  GatewayIntentBits,
  Partials,
  RateLimitError,
  Collection,
  Events,
  MessageFlags
} from 'discord.js';
import { config } from '../config/index.js';
import { getErrorDiagnostics } from '../utils/errors.js';
import { getRateLimitDiagnostics } from '../utils/rateLimit.js';
import { startReadyServices } from './startup.js';
import { attachDiscordHttpDiagnostics } from './discordHttp.js';
import { handleChatMessage } from '../core/chatXp.js';
import { startVoiceXpTracker, handleVoiceStateUpdate } from '../core/voiceXp.js';
import { handleMemberEvent } from '../core/welcome.js';
import { syncClientGuilds, syncGuildMembersFromRoles, handleMemberRoleUpdate, handleMemberLeave, handleRoleRename, invalidateRoleSync } from './roleSync.js';
import { handleReactionRoleChange, scheduleReactionRoleCountRefresh } from './reactionRoles.js';
import { handleAutoModMessage } from './automod.js';
import {
  logMessageDelete,
  logMessageUpdate,
  logMemberJoin,
  logMemberLeave,
  logMemberRoleUpdate,
  logVoiceStateUpdate,
} from './logging.js';
import * as rankCommand from '../commands/rank.js';
import * as leaderboardCommand from '../commands/leaderboard.js';
import * as helpCommand from '../commands/help.js';
import * as setupCommand from '../commands/setup.js';
import * as profileCommand from '../commands/profile.js';
import * as gamesCommand from '../commands/games.js';
import * as modCommand from '../commands/mod.js';
import { handleGameRoleInteraction } from './gameRoles.js';
import { registerCommandsOnce } from './commandRegistry.js';

export const client = new Client({
  // Callback hết hạn nhanh: không xếp lại vào hàng đợi khi đã nhận 429.
  // Native fetch lets the SDK clone response bodies for safe diagnostics.
  rest: { makeRequest: fetch, rejectOnRateLimit: ['/interactions/'] },
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessageReactions,
    GatewayIntentBits.GuildModeration,
  ],
  partials: [
    Partials.Message,
    Partials.Channel,
    Partials.Reaction,
    Partials.GuildMember,
  ],
});

client.httpDiagnostics = attachDiscordHttpDiagnostics(client.rest);
const httpSummary = setInterval(() => client.httpDiagnostics.flush(), 60000).unref();
client.once('diagnosticsStop', () => clearInterval(httpSummary));
client.on(Events.Error, error => console.error('[Discord] CLIENT_ERROR', JSON.stringify(getErrorDiagnostics(error))));
client.on(Events.ShardError, (error, shardId) => console.error('[Discord] SHARD_ERROR', JSON.stringify({ shardId, ...getErrorDiagnostics(error) })));
client.on(Events.ShardDisconnect, (event, shardId) => console.warn('[Discord] SHARD_DISCONNECTED', JSON.stringify({ shardId, closeCode: event.code })));
client.on(Events.ShardReconnecting, shardId => console.warn('[Discord] SHARD_RECONNECTING', JSON.stringify({ shardId })));

// Quản lý Slash Commands
client.commands = new Collection();
client.commands.set(rankCommand.data.name, rankCommand);
client.commands.set(leaderboardCommand.data.name, leaderboardCommand);
client.commands.set(helpCommand.data.name, helpCommand);
client.commands.set(setupCommand.data.name, setupCommand);
client.commands.set(profileCommand.data.name, profileCommand);
client.commands.set(gamesCommand.data.name, gamesCommand);
client.commands.set(modCommand.data.name, modCommand);

/**
 * Đăng ký Slash Commands với Discord API
 */
export async function registerSlashCommands(rest = client.rest, { force = false } = {}) {
  if (!config.token || !config.clientId) {
    console.warn('[Discord] [WARN] Thieu DISCORD_TOKEN hoac DISCORD_CLIENT_ID trong .env.');
    return null;
  }

  rest.setToken(config.token);
  const commandsBody = [...client.commands.values()].map(command => command.data.toJSON());

  try {
    const { commands: registered, cached } = await registerCommandsOnce(rest, config.clientId, commandsBody, { force });
    client.registeredCommands = new Collection(registered.map(command => [command.id, command]));
    console.log(cached ? '[Discord] COMMANDS_UNCHANGED: dùng danh sách lệnh đã đăng ký, không gọi lại Discord.'
      : '[Discord] [INFO] Da dang ky Slash Commands Global thanh cong.');
    return registered;
  } catch (error) {
    console.error('[Discord] [ERROR] Dang ky Slash Commands that bai:', JSON.stringify(getErrorDiagnostics(error)));
    return null;
  }
}

/**
 * Khởi tạo sự kiện và đăng nhập bot Discord
 */
export async function initDiscordClient() {
  if (!config.token) {
    console.warn('[Discord] [WARN] Chua co DISCORD_TOKEN trong file .env!');
    return false;
  }

  // Sự kiện khi Bot online thành công
  client.once(Events.ClientReady, (readyClient) => {
    console.log(`[Discord] [INFO] Bot da dang nhap thanh cong voi tag: ${readyClient.user.tag}`);
    void startReadyServices(readyClient, {
      startVoice: startVoiceXpTracker, registerCommands: registerSlashCommands, syncGuilds: syncClientGuilds,
    });
  });

  const safeEvent = handler => (...args) => Promise.resolve(handler(...args))
    .catch(error => console.error('[Discord event]', error.message));

  // Sự kiện nhận tin nhắn mới: AutoMod trước, không vi phạm mới cộng Chat XP
  client.on(Events.MessageCreate, safeEvent(async (message) => {
    const blocked = await handleAutoModMessage(message);
    if (blocked) return;
    await handleChatMessage(message);
  }));

  client.on(Events.MessageDelete, safeEvent(logMessageDelete));
  client.on(Events.MessageUpdate, safeEvent(logMessageUpdate));
  client.on(Events.MessageReactionAdd, safeEvent((reaction, user) => handleReactionRoleChange(reaction, user, true)));
  client.on(Events.MessageReactionRemove, safeEvent((reaction, user) => handleReactionRoleChange(reaction, user, false)));

  client.on(Events.GuildMemberAdd, safeEvent(async member => {
    await handleMemberEvent(member, 'welcome');
    await logMemberJoin(member);
  }));
  client.on(Events.GuildMemberRemove, safeEvent(async member => {
    await handleMemberLeave(member);
    await handleMemberEvent(member, 'goodbye');
    await logMemberLeave(member);
    const removedIds = [...(member.roles?.cache?.keys?.() || [])].filter(id => id !== member.guild?.id);
    if (removedIds.length) scheduleReactionRoleCountRefresh(member.guild, removedIds);
  }));
  client.on(Events.GuildMemberUpdate, safeEvent(async (oldMember, newMember) => {
    await handleMemberRoleUpdate(oldMember, newMember);
    await logMemberRoleUpdate(oldMember, newMember);
    if (oldMember && newMember?.guild) {
      const oldIds = new Set(oldMember.roles?.cache?.keys?.() || []);
      const newIds = new Set(newMember.roles?.cache?.keys?.() || []);
      const diff = [...new Set([...oldIds, ...newIds])].filter(id => id !== newMember.guild.id && oldIds.has(id) !== newIds.has(id));
      if (diff.length) scheduleReactionRoleCountRefresh(newMember.guild, diff);
    }
  }));
  client.on(Events.GuildMemberAvailable, safeEvent(member => handleMemberRoleUpdate(null, member)));
  client.on(Events.GuildRoleUpdate, safeEvent(handleRoleRename));
  client.on(Events.GuildCreate, safeEvent(syncGuildMembersFromRoles));
  client.on(Events.GuildDelete, guild => invalidateRoleSync(guild.id));
  client.on(Events.VoiceStateUpdate, safeEvent(async (oldState, newState) => {
    await handleVoiceStateUpdate(oldState, newState);
    await logVoiceStateUpdate(oldState, newState);
  }));

  // Sự kiện tương tác Slash Command
  client.on(Events.InteractionCreate, async (interaction) => {
    if (interaction.isStringSelectMenu() && interaction.customId.startsWith('games:')) {
      await handleGameRoleInteraction(interaction).catch(error => console.error('[GameRoles]', JSON.stringify(getErrorDiagnostics(error))));
      return;
    }
    if (!interaction.isChatInputCommand()) return;

    const command = client.commands.get(interaction.commandName);
    if (!command) {
      console.warn(`[Discord] [WARN] Khong tim thay handler cho lenh: /${interaction.commandName}`);
      await interaction.reply({ content: 'Lệnh không tồn tại hoặc chưa được cập nhật!', ephemeral: true }).catch(() => null);
      return;
    }

    try {
      console.log(`[Discord] [INFO] Dang thuc thi /${interaction.commandName} tu user ${interaction.user.tag} (${interaction.user.id})`);
      await command.execute(interaction);
    } catch (error) {
      if (error instanceof RateLimitError) {
        console.warn('[Discord] INTERACTION_RATE_LIMITED', JSON.stringify({
          command: interaction.commandName,
          ...getRateLimitDiagnostics({ retryAfterSeconds: error.retryAfter / 1000, scope: error.scope, global: error.global }),
        }));
        return;
      }
      console.error(`[Discord] [ERROR] Loi khi thuc thi lenh ${interaction.commandName}:`, error.message);
      // Token hết hạn hoặc một kết nối bot khác đã nhận lệnh: không gửi phản hồi lần nữa.
      if ([10062, 40060].includes(error.code)) return;
      const replyOptions = {
        content: 'Không thể thực hiện lệnh lúc này. Hãy thử lại sau.',
        flags: MessageFlags.Ephemeral
      };
      if (interaction.deferred && !interaction.replied) {
        await interaction.editReply({ content: replyOptions.content, embeds: [], components: [] }).catch(() => null);
      } else if (interaction.replied) {
        await interaction.followUp(replyOptions).catch(() => null);
      } else {
        await interaction.reply(replyOptions).catch(() => null);
      }
    }
  });

  console.log('[Discord] LOGIN_STARTED');
  const loginWarning = setTimeout(() => {
    if (!client.isReady()) console.warn('[Discord] LOGIN_PENDING', JSON.stringify({ elapsedSeconds: 30, gatewayStatus: client.ws.status }));
  }, 30000).unref();
  try {
    await client.login(config.token);
    return true;
  } catch (error) {
    console.error('[Discord] [ERROR] Dang nhap Discord that bai:', JSON.stringify(getErrorDiagnostics(error)));
    throw error;
  } finally {
    clearTimeout(loginWarning);
  }
}
