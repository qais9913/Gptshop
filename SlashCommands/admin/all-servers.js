const Server = require('../../schema/create-server');
const Settings = require('../../schema/settingsSchema');
const { MessageEmbed, MessageActionRow, MessageSelectMenu, MessageButton } = require('discord.js');
const config = require('../../config.json');
const axios = require('axios');

const pterodactyl = axios.create({
  baseURL: config.pterodactyl.url,
  headers: {
    Authorization: `Bearer ${config.pterodactyl.apiKey}`,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
});

const scheduledStops = new Map();
const PAGE_SIZE = 10;
const MAX_SELECT_MENU = 25;
const HOST_PAGE_SIZE = 25;

function toServerId(value) {
  if (value === null || value === undefined) return '';
  return String(value).trim();
}

function getExpiryDate(server) {
  return server.expiresAt || server.expiryDate || null;
}

function getDaysLeft(server) {
  const expiry = getExpiryDate(server);
  if (!expiry) return null;
  const diff = new Date(expiry).getTime() - Date.now();
  return Math.max(0, Math.ceil(diff / (1000 * 60 * 60 * 24)));
}

function formatExpiry(server) {
  const expiry = getExpiryDate(server);
  if (!expiry) return 'غير محدد';

  const date = new Date(expiry);
  if (isNaN(date.getTime())) return 'غير محدد';

  return `<t:${Math.floor(date.getTime() / 1000)}:F>`;
}

function splitToEmbedFieldChunks(text, maxLen = 1024) {
  if (!text) return ['-'];
  if (text.length <= maxLen) return [text];

  const blocks = text.split(/\n\n/);
  const chunks = [];
  let current = '';

  for (const block of blocks) {
    const piece = (current ? `${current}\n\n` : '') + block;
    if (piece.length <= maxLen) {
      current = piece;
      continue;
    }

    if (current) chunks.push(current);

    if (block.length > maxLen) {
      for (let i = 0; i < block.length; i += maxLen) {
        chunks.push(block.slice(i, i + maxLen));
      }
      current = '';
    } else {
      current = block;
    }
  }

  if (current) chunks.push(current);
  return chunks.length ? chunks : ['-'];
}

function parseDurationToDate(input) {
  if (!input) return null;
  const value = String(input).trim();

  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const date = new Date(`${value}T00:00:00.000Z`);
    if (!isNaN(date.getTime())) return date;
  }

  if (/^\d+$/.test(value)) {
    const days = parseInt(value, 10);
    const date = new Date();
    date.setDate(date.getDate() + days);
    return date;
  }

  const match = value.match(/^(\d+)\s*([dhw])$/i);
  if (!match) return null;

  const amount = parseInt(match[1], 10);
  const unit = match[2].toLowerCase();
  const date = new Date();

  if (unit === 'h') date.setHours(date.getHours() + amount);
  if (unit === 'd') date.setDate(date.getDate() + amount);
  if (unit === 'w') date.setDate(date.getDate() + amount * 7);

  return date;
}

async function collectNextMessage(channel, userId, timeoutMs = 60000) {
  const collected = await channel.awaitMessages({
    filter: (m) => m.author.id === userId && !m.author.bot,
    max: 1,
    time: timeoutMs,
  });

  return collected.first() || null;
}

function buildServerListText(servers, page = 0) {
  const start = page * PAGE_SIZE;
  const pageServers = servers.slice(start, start + PAGE_SIZE);

  return pageServers.map((server, index) => {
    const daysLeft = getDaysLeft(server);
    const statusEmoji =
      server.status === 'active' ? '🟢' :
      server.status === 'suspended' ? '🔴' : '⛔';

    const planName = server.planName || server.planId || 'غير محددة';

    let serverInfo = `**${start + index + 1}. ${statusEmoji} ${server.name}**\n`;
    serverInfo += `• Server ID: \`${toServerId(server.serverId)}\`\n`;
    serverInfo += `• Owner ID: \`${server.ownerId}\`\n`;
    serverInfo += `• الأيام: ${daysLeft === null ? 'غير محدد' : daysLeft}\n`;
    serverInfo += `• الباقة: ${planName}`;

    return serverInfo;
  }).join('\n\n');
}

function buildServerSelectOptions(servers, page = 0) {
  const start = page * PAGE_SIZE;
  return servers.slice(start, start + PAGE_SIZE).slice(0, MAX_SELECT_MENU).map((server) => {
    const daysLeft = getDaysLeft(server);

    return {
      label: `${server.name}`.slice(0, 100),
      description: `ID: ${toServerId(server.serverId)} | ${daysLeft === null ? 'غير محدد' : `${daysLeft} يوم`}`.slice(0, 100),
      value: toServerId(server.serverId),
    };
  });
}

async function getAllHostingServers() {
  let page = 1;
  let totalPages = 1;
  const hostServers = [];

  do {
    const response = await pterodactyl.get(`/api/application/servers?page=${page}`);
    const data = response.data?.data || [];
    const pagination = response.data?.meta?.pagination;

    totalPages = pagination?.total_pages || 1;

    for (const item of data) {
      const attrs = item.attributes || {};
      const id = toServerId(attrs.id);
      if (!id) continue;

      hostServers.push({
        id,
        internalId: id,
        identifier: attrs.identifier ? String(attrs.identifier) : '',
        uuid: attrs.uuid ? String(attrs.uuid) : '',
        name: attrs.name || `Server ${id}`,
        description: attrs.description || '',
        userId: attrs.user ? String(attrs.user) : '',
        externalId: attrs.external_id ? String(attrs.external_id) : '',
        node: attrs.node ? String(attrs.node) : '',
        suspended: Boolean(attrs.suspended),
        limits: attrs.limits || {},
        featureLimits: attrs.feature_limits || {},
      });
    }

    page += 1;
  } while (page <= totalPages);

  return hostServers;
}

async function getHostingServersNotInBot() {
  const dbServers = await Server.find({}, 'serverId').lean();
  const existingIds = new Set(dbServers.map((s) => toServerId(s.serverId)).filter(Boolean));
  const hostServers = await getAllHostingServers();
  return hostServers.filter((server) => !existingIds.has(server.id));
}

async function findHostingServer(query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return null;
  const hostServers = await getAllHostingServers();

  return hostServers.find((server) => {
    const id = server.id.toLowerCase();
    const identifier = (server.identifier || '').toLowerCase();
    const name = (server.name || '').toLowerCase();
    const uuid = (server.uuid || '').toLowerCase();
    return id === q || identifier === q || uuid === q || name === q;
  }) || null;
}

async function searchHostingServers(query) {
  const q = String(query || '').trim().toLowerCase();
  const hostServers = await getAllHostingServers();
  const dbServers = await Server.find({}, 'serverId ownerId planName planId expiresAt expiryDate status').lean();
  const dbMap = new Map(dbServers.map((s) => [toServerId(s.serverId), s]));

  return hostServers.filter((server) => {
    const id = server.id.toLowerCase();
    const identifier = (server.identifier || '').toLowerCase();
    const name = (server.name || '').toLowerCase();
    const pteroUserId = (server.userId || '').toLowerCase();
    const ownerId = String(dbMap.get(server.id)?.ownerId || '').toLowerCase();

    return id.includes(q) || identifier.includes(q) || name.includes(q) || pteroUserId.includes(q) || ownerId.includes(q);
  }).map((server) => ({
    server,
    linked: dbMap.get(server.id) || null,
  }));
}

function buildHostPageComponents(hostServers, page = 0) {
  const totalPages = Math.max(1, Math.ceil(hostServers.length / HOST_PAGE_SIZE));
  const start = page * HOST_PAGE_SIZE;
  const pageServers = hostServers.slice(start, start + HOST_PAGE_SIZE);

  const options = pageServers.map((server) => ({
    label: `${server.name}`.slice(0, 100),
    description: `ID: ${server.id} | User: ${server.userId || 'غير معروف'}`.slice(0, 100),
    value: server.id,
  }));

  const rows = [];

  if (options.length) {
    rows.push(
      new MessageActionRow().addComponents(
        new MessageSelectMenu()
          .setCustomId(`all-servers-import-host-select-${page}`)
          .setPlaceholder('اختر سيرفر من الاستضافة لإضافته')
          .addOptions(options)
      )
    );
  }

  rows.push(
    new MessageActionRow().addComponents(
      new MessageButton()
        .setCustomId(`all-servers-host-prev-${page}`)
        .setLabel('السابق')
        .setEmoji('⬅️')
        .setStyle('SECONDARY')
        .setDisabled(page <= 0),
      new MessageButton()
        .setCustomId(`all-servers-host-next-${page}`)
        .setLabel('التالي')
        .setEmoji('➡️')
        .setStyle('SECONDARY')
        .setDisabled(page >= totalPages - 1),
      new MessageButton()
        .setCustomId(`all-servers-import-from-host-refresh-${page}`)
        .setLabel('تحديث')
        .setEmoji('🔄')
        .setStyle('PRIMARY')
    )
  );

  return { rows, totalPages, start, pageServers };
}

async function buildMainResponse(page = 0) {
  const servers = await Server.find({}).sort({ createdAt: -1 });

  if (!servers || servers.length === 0) {
    return {
      content: '❌ لا توجد سيرفرات في النظام!',
      embeds: [],
      components: [],
    };
  }

  const activeCount = servers.filter((s) => s.status === 'active').length;
  const suspendedCount = servers.filter((s) => s.status === 'suspended').length;
  const expiredCount = servers.filter((s) => s.status === 'expired').length;

  const totalPages = Math.max(1, Math.ceil(servers.length / PAGE_SIZE));

  const embed = new MessageEmbed()
    .setTitle('🖥️ جميع السيرفرات في النظام')
    .setDescription(
      `**العدد الإجمالي:** ${servers.length} سيرفر\n` +
      `**الصفحة الحالية:** ${page + 1}/${totalPages}\n\n` +
      `📊 **الإحصائيات:**`
    )
    .setColor('#1f8f5a')
    .setTimestamp();

  embed.addFields(
    { name: '🟢 نشطة', value: `${activeCount}`, inline: true },
    { name: '🔴 معطلة', value: `${suspendedCount}`, inline: true },
    { name: '⛔ منتهية', value: `${expiredCount}`, inline: true }
  );

  const serverList = buildServerListText(servers, page);
  const listChunks = splitToEmbedFieldChunks(serverList || 'لا توجد سيرفرات', 1024);
  const maxListFields = 25 - 3;
  const finalChunks = listChunks.slice(0, maxListFields);

  finalChunks.forEach((chunk, index) => {
    embed.addFields({
      name: finalChunks.length === 1 ? '📋 قائمة السيرفرات' : `📋 قائمة السيرفرات (${index + 1}/${finalChunks.length})`,
      value: chunk,
      inline: false,
    });
  });

  const selectMenu = new MessageActionRow().addComponents(
    new MessageSelectMenu()
      .setCustomId('all-servers-manage-select')
      .setPlaceholder('اختر سيرفر لإدارته')
      .addOptions(buildServerSelectOptions(servers, page))
  );

  const navRow = new MessageActionRow().addComponents(
    new MessageButton()
      .setCustomId(`all-servers-prev-${page}`)
      .setLabel('السابق')
      .setEmoji('⬅️')
      .setStyle('SECONDARY')
      .setDisabled(page <= 0),
    new MessageButton()
      .setCustomId(`all-servers-next-${page}`)
      .setLabel('التالي')
      .setEmoji('➡️')
      .setStyle('SECONDARY')
      .setDisabled(page >= totalPages - 1),
    new MessageButton()
      .setCustomId('all-servers-show-all')
      .setLabel('عرض كل السيرفرات')
      .setEmoji('📋')
      .setStyle('PRIMARY')
  );

  const buttonsRow1 = new MessageActionRow().addComponents(
    new MessageButton()
      .setCustomId('all-servers-stop-all')
      .setLabel('إيقاف الجميع')
      .setEmoji('⏸️')
      .setStyle('DANGER'),
    new MessageButton()
      .setCustomId('all-servers-schedule')
      .setLabel('جدولة إيقاف')
      .setEmoji('⏰')
      .setStyle('PRIMARY'),
    new MessageButton()
      .setCustomId('all-servers-refresh')
      .setLabel('تحديث')
      .setEmoji('🔄')
      .setStyle('SECONDARY')
  );

  const buttonsRow2 = new MessageActionRow().addComponents(
    new MessageButton()
      .setCustomId('all-servers-search')
      .setLabel('بحث')
      .setEmoji('🔎')
      .setStyle('PRIMARY'),
    new MessageButton()
      .setCustomId('all-servers-transfer')
      .setLabel('نقل سيرفر')
      .setEmoji('🔁')
      .setStyle('SUCCESS'),
    new MessageButton()
      .setCustomId('all-servers-import-manual')
      .setLabel('إضافة يدوي')
      .setEmoji('➕')
      .setStyle('SUCCESS'),
    new MessageButton()
      .setCustomId('all-servers-import-from-host')
      .setLabel('من الاستضافة')
      .setEmoji('📥')
      .setStyle('PRIMARY')
  );

  return {
    content: null,
    embeds: [embed],
    components: [selectMenu, navRow, buttonsRow1, buttonsRow2],
  };
}

module.exports = {
  name: 'all-servers',
  description: 'عرض جميع السيرفرات مع إمكانية إدارتها والبحث والنقل والإضافة اليدوية والاستيراد من الاستضافة',
  options: [],
  run: async (client, interaction) => {
    if (!interaction.member.permissions.has('ADMINISTRATOR')) {
      return interaction.reply({ content: '❌ تحتاج صلاحية الأدمن', ephemeral: true });
    }

    await interaction.deferReply({ ephemeral: true });

    try {
      const payload = await buildMainResponse(0);
      return interaction.editReply(payload);
    } catch (error) {
      console.error('Error in all-servers command:', error);
      return interaction.editReply({
        content: `❌ حدث خطأ: ${error.message}`,
        embeds: [],
        components: [],
      });
    }
  },
};

module.exports.handleButtons = async (client, interaction) => {
  const id = interaction.customId;

  if (id === 'all-servers-stop-all') {
    await handleStopAll(client, interaction);
  } else if (id === 'all-servers-schedule') {
    await handleScheduleStop(client, interaction);
  } else if (id === 'all-servers-refresh') {
    await handleRefresh(interaction);
  } else if (id === 'all-servers-search') {
    await handleSearch(client, interaction);
  } else if (id === 'all-servers-transfer') {
    await handleTransfer(client, interaction);
  } else if (id === 'all-servers-import-manual') {
    await handleImportManual(client, interaction);
  } else if (id === 'all-servers-import-from-host') {
    await handleImportFromHostList(interaction, 0);
  } else if (id === 'all-servers-show-all') {
    await handleShowAll(interaction);
  } else if (id.startsWith('all-servers-prev-')) {
    await handlePageChange(interaction, -1);
  } else if (id.startsWith('all-servers-next-')) {
    await handlePageChange(interaction, 1);
  } else if (id.startsWith('all-servers-host-prev-')) {
    await handleHostPageChange(interaction, -1);
  } else if (id.startsWith('all-servers-host-next-')) {
    await handleHostPageChange(interaction, 1);
  } else if (id.startsWith('all-servers-import-from-host-refresh-')) {
    await handleHostRefresh(interaction);
  } else if (id === 'all-servers-manage-select') {
    await handleManageServer(client, interaction);
  } else if (id.startsWith('all-servers-import-host-select-')) {
    await handleImportFromHostSave(interaction);
  } else if (id.startsWith('all-servers-delete-')) {
    await handleDeleteServer(client, interaction);
  } else if (id.startsWith('all-servers-suspend-')) {
    await handleSuspendServer(client, interaction);
  } else if (id.startsWith('all-servers-unsuspend-')) {
    await handleUnsuspendServer(client, interaction);
  } else if (id.startsWith('all-servers-confirm-delete-')) {
    await handleConfirmDelete(client, interaction);
  } else if (id === 'all-servers-cancel') {
    await interaction.update({ content: '❌ تم الإلغاء', embeds: [], components: [] });
  }
};

async function handlePageChange(interaction, change) {
  await interaction.deferUpdate();

  const parts = interaction.customId.split('-');
  const currentPage = parseInt(parts[parts.length - 1], 10) || 0;
  const newPage = Math.max(0, currentPage + change);

  const payload = await buildMainResponse(newPage);
  return interaction.editReply(payload);
}

async function handleHostPageChange(interaction, change) {
  await interaction.deferUpdate();
  const parts = interaction.customId.split('-');
  const currentPage = parseInt(parts[parts.length - 1], 10) || 0;
  const newPage = Math.max(0, currentPage + change);
  return handleImportFromHostList(interaction, newPage, true);
}

async function handleHostRefresh(interaction) {
  await interaction.deferUpdate();
  return handleImportFromHostList(interaction, 0, true);
}

async function handleShowAll(interaction) {
  await interaction.reply({ content: '📋 جاري عرض كل السيرفرات...', ephemeral: true });

  const servers = await Server.find({}).sort({ createdAt: -1 });
  if (!servers.length) {
    return interaction.followUp({ content: '❌ لا توجد سيرفرات.', ephemeral: true });
  }

  const blocks = servers.map((server, index) => {
    const daysLeft = getDaysLeft(server);
    const planName = server.planName || server.planId || 'غير محددة';
    return [
      `**${index + 1}. ${server.name}**`,
      `• Server ID: \`${toServerId(server.serverId)}\``,
      `• Owner ID: \`${server.ownerId}\``,
      `• الباقة: ${planName}`,
      `• الأيام المتبقية: ${daysLeft === null ? 'غير محدد' : daysLeft}`,
      `• الانتهاء: ${formatExpiry(server)}`
    ].join('\n');
  });

  const bigText = blocks.join('\n\n');
  const chunks = splitToEmbedFieldChunks(bigText, 4000);

  for (let i = 0; i < chunks.length; i++) {
    const embed = new MessageEmbed()
      .setTitle(`📋 كل السيرفرات (${i + 1}/${chunks.length})`)
      .setDescription(chunks[i])
      .setColor('#1f8f5a')
      .setTimestamp();

    await interaction.followUp({ embeds: [embed], ephemeral: true });
  }
}

async function handleRefresh(interaction) {
  await interaction.deferUpdate();
  const payload = await buildMainResponse(0);
  return interaction.editReply(payload);
}

async function handleSearch(client, interaction) {
  await interaction.reply({
    content:
      '🔎 **بحث في كل الاستضافة**\n' +
      'اكتب خلال 60 ثانية:\n' +
      '• ID السيرفر\n' +
      '• اسم السيرفر أو جزء منه\n' +
      '• ID مالك ديسكورد إذا كان مربوط\n' +
      '• Pterodactyl User ID',
    ephemeral: true,
  });

  const msg = await collectNextMessage(interaction.channel, interaction.user.id, 60000);
  if (!msg) {
    return interaction.followUp({ content: '❌ انتهى الوقت بدون إدخال.', ephemeral: true });
  }

  try {
    const results = await searchHostingServers(msg.content.trim());

    if (!results.length) {
      return interaction.followUp({
        content: `❌ ما لقيت أي سيرفر على الاستضافة مطابق لـ \`${msg.content.trim()}\``,
        ephemeral: true,
      });
    }

    const description = results.slice(0, 15).map(({ server, linked }, index) => {
      const planName = linked?.planName || linked?.planId || 'غير مربوط';
      const ownerId = linked?.ownerId || 'غير مربوط';
      const status = linked?.status ? ` | الحالة: ${linked.status}` : ' | غير مضاف للبوت';
      return [
        `**${index + 1}. ${server.name}**`,
        `• Server ID: \`${server.id}\``,
        `• Identifier: \`${server.identifier || '—'}\``,
        `• Pterodactyl User ID: \`${server.userId || '—'}\``,
        `• Owner ID: \`${ownerId}\``,
        `• الباقة: ${planName}${status}`,
      ].join('\n');
    }).join('\n\n');

    const embed = new MessageEmbed()
      .setTitle('🔎 نتائج البحث في الاستضافة')
      .setDescription(description.slice(0, 4000))
      .setColor('#1f8f5a')
      .setTimestamp();

    return interaction.followUp({ embeds: [embed], ephemeral: true });
  } catch (error) {
    console.error('Error in handleSearch:', error?.response?.data || error.message);
    return interaction.followUp({ content: `❌ فشل البحث في الاستضافة: ${error.message}`, ephemeral: true });
  }
}

async function handleTransfer(client, interaction) {
  await interaction.reply({
    content:
      '🔁 **نقل سيرفر من كل الاستضافة**\n' +
      'اكتب خلال 60 ثانية بهذا الشكل:\n' +
      '`SERVER_ID_OR_NAME NEW_OWNER_ID [PLAN_NAME] [DURATION]`\n\n' +
      'إذا السيرفر **موجود بالبوت**: يكفي\n' +
      '`15 123456789012345678`\n\n' +
      'إذا السيرفر **غير موجود بالبوت**: لازم تضيف الباقة والمدة حتى يتم استيراده ثم نقله\n' +
      '`15 123456789012345678 Premium 30`',
    ephemeral: true,
  });

  const msg = await collectNextMessage(interaction.channel, interaction.user.id, 60000);
  if (!msg) {
    return interaction.followUp({ content: '❌ انتهى الوقت بدون إدخال.', ephemeral: true });
  }

  const parts = msg.content.trim().split(/\s+/);
  if (parts.length < 2) {
    return interaction.followUp({ content: '❌ الصيغة غلط. لازم: `SERVER_ID_OR_NAME NEW_OWNER_ID [PLAN_NAME] [DURATION]`', ephemeral: true });
  }

  const newOwnerId = parts[1];
  const serverQuery = parts[0];

  if (!/^\d{6,20}$/.test(newOwnerId)) {
    return interaction.followUp({ content: '❌ NEW_OWNER_ID لازم يكون Discord ID صحيح.', ephemeral: true });
  }

  try {
    const hostServer = await findHostingServer(serverQuery);

    if (!hostServer) {
      return interaction.followUp({
        content: `❌ لم أجد السيرفر على الاستضافة: \`${serverQuery}\``,
        ephemeral: true,
      });
    }

    let serverDoc = await Server.findOne({ serverId: hostServer.id });
    const oldOwnerId = serverDoc?.ownerId || null;

    if (!serverDoc) {
      if (parts.length < 4) {
        return interaction.followUp({
          content:
            '❌ هذا السيرفر موجود على الاستضافة لكنه غير مضاف في البوت.\n' +
            'استخدم الصيغة الكاملة:\n' +
            '`SERVER_ID_OR_NAME NEW_OWNER_ID PLAN_NAME DURATION`',
          ephemeral: true,
        });
      }

      const durationRaw = parts[parts.length - 1];
      const planName = parts.slice(2, parts.length - 1).join(' ');
      const expiresAt = parseDurationToDate(durationRaw);

      if (!expiresAt) {
        return interaction.followUp({
          content: '❌ المدة غير مفهومة. مثال: `30` أو `7d` أو `2026-03-20`',
          ephemeral: true,
        });
      }

      serverDoc = await new Server({
        serverId: hostServer.id,
        name: hostServer.name,
        serverName: hostServer.name,
        ownerId: newOwnerId,
        pterodactylUserId: hostServer.userId || '0',
        expiresAt,
        expiryDate: expiresAt,
        status: hostServer.suspended ? 'suspended' : 'active',
        planName,
        planId: planName,
      }).save();

      return interaction.followUp({
        embeds: [
          new MessageEmbed()
            .setTitle('✅ تم استيراد ونقل السيرفر')
            .setDescription([
              `**السيرفر:** ${serverDoc.name}`,
              `**Server ID:** \`${hostServer.id}\``,
              `**المالك الجديد:** <@${newOwnerId}>`,
              `**الباقة:** ${planName}`,
              `**الانتهاء:** <t:${Math.floor(expiresAt.getTime() / 1000)}:F>`,
            ].join('\n'))
            .setColor('GREEN')
            .setTimestamp(),
        ],
        ephemeral: true,
      });
    }

    serverDoc.ownerId = newOwnerId;
    await serverDoc.save();

    const embed = new MessageEmbed()
      .setTitle('✅ تم نقل السيرفر')
      .setDescription([
        `**السيرفر:** ${serverDoc.name}`,
        `**Server ID:** \`${toServerId(serverDoc.serverId)}\``,
        `**من:** ${oldOwnerId ? `<@${oldOwnerId}>` : '`غير مربوط سابقًا`'}`,
        `**إلى:** <@${newOwnerId}>`,
      ].join('\n'))
      .setColor('GREEN')
      .setTimestamp();

    return interaction.followUp({ embeds: [embed], ephemeral: true });
  } catch (error) {
    console.error('Error in handleTransfer:', error?.response?.data || error.message);
    return interaction.followUp({ content: `❌ فشل النقل: ${error.message}`, ephemeral: true });
  }
}

async function handleImportManual(client, interaction) {
  await interaction.reply({
    content:
      '➕ **إضافة سيرفر يدوي للنظام**\n' +
      'اكتب خلال 60 ثانية بهذا الشكل:\n' +
      '`SERVER_ID OWNER_ID PTERO_USER_ID PLAN_NAME DURATION SERVER_NAME`\n\n' +
      'مثال:\n' +
      '`15 123456789012345678 44 Premium 30 MyServer`',
    ephemeral: true,
  });

  const msg = await collectNextMessage(interaction.channel, interaction.user.id, 60000);
  if (!msg) {
    return interaction.followUp({ content: '❌ انتهى الوقت بدون إدخال.', ephemeral: true });
  }

  const parts = msg.content.trim().split(/\s+/);
  if (parts.length < 6) {
    return interaction.followUp({
      content: '❌ الصيغة غلط. لازم: `SERVER_ID OWNER_ID PTERO_USER_ID PLAN_NAME DURATION SERVER_NAME`',
      ephemeral: true,
    });
  }

  const serverId = parts[0];
  const ownerId = parts[1];
  const pterodactylUserId = parts[2];
  const durationRaw = parts[parts.length - 2];
  const serverName = parts[parts.length - 1];
  const planName = parts.slice(3, parts.length - 2).join(' ');

  if (!/^\d{6,20}$/.test(ownerId)) {
    return interaction.followUp({ content: '❌ OWNER_ID لازم يكون Discord ID صحيح.', ephemeral: true });
  }

  const expiresAt = parseDurationToDate(durationRaw);
  if (!expiresAt) {
    return interaction.followUp({
      content: '❌ المدة غير مفهومة. مثال: `30` أو `7d` أو `2026-03-20`',
      ephemeral: true,
    });
  }

  const updateData = {
    serverId: toServerId(serverId),
    name: serverName,
    serverName,
    ownerId,
    pterodactylUserId: String(pterodactylUserId),
    expiresAt,
    expiryDate: expiresAt,
    status: 'active',
    planName,
    planId: planName,
  };

  const existing = await Server.findOne({ serverId: toServerId(serverId) });
  if (existing) {
    Object.assign(existing, updateData);
    await existing.save();
  } else {
    await new Server(updateData).save();
  }

  const embed = new MessageEmbed()
    .setTitle('✅ تم إدخال السيرفر اليدوي')
    .setDescription([
      `**السيرفر:** ${serverName}`,
      `**Server ID:** \`${toServerId(serverId)}\``,
      `**Owner:** <@${ownerId}>`,
      `**Pterodactyl User ID:** \`${pterodactylUserId}\``,
      `**الباقة:** ${planName}`,
      `**الانتهاء:** <t:${Math.floor(expiresAt.getTime() / 1000)}:F>`,
    ].join('\n'))
    .setColor('GREEN')
    .setTimestamp();

  return interaction.followUp({ embeds: [embed], ephemeral: true });
}

async function handleImportFromHostList(interaction, page = 0, fromUpdate = false) {
  try {
    const hostServers = await getHostingServersNotInBot();

    if (!hostServers.length) {
      const payload = {
        content: '✅ لا توجد سيرفرات على الاستضافة غير مضافة في البوت.',
        embeds: [],
        components: [],
      };
      if (fromUpdate) return interaction.editReply(payload);
      return interaction.followUp({ ...payload, ephemeral: true });
    }

    const { rows, totalPages, start, pageServers } = buildHostPageComponents(hostServers, page);

    const lines = pageServers.map((server, index) => (
      `**${start + index + 1}. ${server.name}**\n` +
      `• Server ID: \`${server.id}\`\n` +
      `• Pterodactyl User ID: \`${server.userId || '—'}\`\n` +
      `• Identifier: \`${server.identifier || '—'}\``
    ));

    const embed = new MessageEmbed()
      .setTitle('📥 استيراد من الاستضافة')
      .setDescription(
        `وجدت **${hostServers.length}** سيرفر على الاستضافة غير مضاف في البوت.\n` +
        `الصفحة **${page + 1}/${totalPages}**\n\n` +
        `${lines.join('\n\n')}\n\n` +
        'اختر السيرفر من القائمة ثم اكتب: `OWNER_ID PLAN_NAME DURATION`'
      )
      .setColor('#1f8f5a')
      .setTimestamp();

    if (fromUpdate) {
      return interaction.editReply({ embeds: [embed], components: rows });
    }

    return interaction.followUp({ embeds: [embed], components: rows, ephemeral: true });
  } catch (error) {
    console.error('Error in handleImportFromHostList:', error?.response?.data || error.message);
    const message = `❌ فشل جلب السيرفرات من الاستضافة: ${error.message}`;
    if (fromUpdate) return interaction.editReply({ content: message, embeds: [], components: [] });
    return interaction.followUp({ content: message, ephemeral: true });
  }
}

async function handleImportFromHostSave(interaction) {
  const selectedServerId = toServerId(interaction.values[0]);

  await interaction.reply({
    content:
      '📥 **إكمال الاستيراد من الاستضافة**\n' +
      `تم اختيار السيرفر ID: \`${selectedServerId}\`\n` +
      'اكتب خلال 60 ثانية بهذا الشكل:\n' +
      '`OWNER_ID PLAN_NAME DURATION`\n\n' +
      'مثال:\n' +
      '`123456789012345678 Premium 30`',
    ephemeral: true,
  });

  const msg = await collectNextMessage(interaction.channel, interaction.user.id, 60000);
  if (!msg) {
    return interaction.followUp({ content: '❌ انتهى الوقت بدون إدخال.', ephemeral: true });
  }

  const parts = msg.content.trim().split(/\s+/);
  if (parts.length < 3) {
    return interaction.followUp({
      content: '❌ الصيغة غلط. لازم: `OWNER_ID PLAN_NAME DURATION`',
      ephemeral: true,
    });
  }

  const ownerId = parts[0];
  const durationRaw = parts[parts.length - 1];
  const planName = parts.slice(1, parts.length - 1).join(' ');

  if (!/^\d{6,20}$/.test(ownerId)) {
    return interaction.followUp({ content: '❌ OWNER_ID لازم يكون Discord ID صحيح.', ephemeral: true });
  }

  const expiresAt = parseDurationToDate(durationRaw);
  if (!expiresAt) {
    return interaction.followUp({
      content: '❌ المدة غير مفهومة. مثال: `30` أو `7d` أو `2026-03-20`',
      ephemeral: true,
    });
  }

  try {
    const hostServer = await findHostingServer(selectedServerId);
    if (!hostServer) {
      return interaction.followUp({ content: '❌ السيرفر لم يعد موجودًا على الاستضافة.', ephemeral: true });
    }

    const doc = {
      serverId: selectedServerId,
      name: hostServer.name || `Server-${selectedServerId}`,
      serverName: hostServer.name || `Server-${selectedServerId}`,
      ownerId,
      pterodactylUserId: hostServer.userId ? String(hostServer.userId) : '0',
      expiresAt,
      expiryDate: expiresAt,
      status: hostServer.suspended ? 'suspended' : 'active',
      planName,
      planId: planName,
    };

    const existing = await Server.findOne({ serverId: selectedServerId });
    if (existing) {
      Object.assign(existing, doc);
      await existing.save();
    } else {
      await new Server(doc).save();
    }

    const embed = new MessageEmbed()
      .setTitle('✅ تم الاستيراد من الاستضافة')
      .setDescription([
        `**السيرفر:** ${doc.name}`,
        `**Server ID:** \`${selectedServerId}\``,
        `**Owner:** <@${ownerId}>`,
        `**Pterodactyl User ID:** \`${doc.pterodactylUserId}\``,
        `**الباقة:** ${planName}`,
        `**الانتهاء:** <t:${Math.floor(expiresAt.getTime() / 1000)}:F>`,
      ].join('\n'))
      .setColor('GREEN')
      .setTimestamp();

    return interaction.followUp({ embeds: [embed], ephemeral: true });
  } catch (error) {
    console.error('Error in handleImportFromHostSave:', error?.response?.data || error.message);
    return interaction.followUp({ content: `❌ فشل استيراد السيرفر من الاستضافة: ${error.message}`, ephemeral: true });
  }
}

// ====== الوظائف القديمة ======

async function handleStopAll(client, interaction) {
  await interaction.deferUpdate();

  try {
    const servers = await Server.find({ status: 'active' });

    if (servers.length === 0) {
      return interaction.followUp({
        content: '❌ لا توجد سيرفرات نشطة لإيقافها!',
        ephemeral: true,
      });
    }

    let stoppedCount = 0;
    const errors = [];

    for (const server of servers) {
      try {
        await pterodactyl.post(`/api/application/servers/${toServerId(server.serverId)}/suspend`);
        server.status = 'suspended';
        await server.save();
        stoppedCount++;
      } catch (error) {
        console.error(`Error stopping server ${server.serverId}:`, error?.response?.data || error.message);
        errors.push(server.name);
      }
    }

    const resultEmbed = new MessageEmbed()
      .setTitle('✅ تم تنفيذ الإيقاف')
      .addFields(
        { name: '✅ تم الإيقاف', value: `${stoppedCount}`, inline: true },
        { name: '❌ فشل', value: `${errors.length}`, inline: true }
      )
      .setColor('GREEN')
      .setTimestamp();

    return interaction.followUp({ embeds: [resultEmbed], ephemeral: true });
  } catch (error) {
    console.error('Error in handleStopAll:', error);
    return interaction.followUp({ content: `❌ حدث خطأ: ${error.message}`, ephemeral: true });
  }
}

async function handleScheduleStop(client, interaction) {
  await interaction.deferUpdate();

  const selectOptions = [
    { label: '5 دقائق', value: '5' },
    { label: '15 دقيقة', value: '15' },
    { label: '30 دقيقة', value: '30' },
    { label: '1 ساعة', value: '60' },
    { label: '2 ساعة', value: '120' },
    { label: '6 ساعات', value: '360' },
    { label: '12 ساعة', value: '720' },
    { label: '24 ساعة', value: '1440' },
  ];

  const selectMenu = new MessageActionRow().addComponents(
    new MessageSelectMenu()
      .setCustomId('schedule-time-select')
      .setPlaceholder('اختر المدة قبل الإيقاف')
      .addOptions(selectOptions)
  );

  const embed = new MessageEmbed()
    .setTitle('⏰ جدولة إيقاف السيرفرات')
    .setDescription('اختر المدة الزمنية التي ترغب في إيقاف جميع السيرفرات بعدها:')
    .setColor('GOLD');

  return interaction.followUp({ embeds: [embed], components: [selectMenu], ephemeral: true });
}

module.exports.handleScheduleSelect = async (client, interaction) => {
  if (interaction.customId !== 'schedule-time-select') return;

  await interaction.deferUpdate();

  const minutes = parseInt(interaction.values[0], 10);
  const scheduleTime = Date.now() + minutes * 60 * 1000;

  const timeoutId = setTimeout(async () => {
    try {
      const servers = await Server.find({ status: 'active' });

      for (const server of servers) {
        try {
          await pterodactyl.post(`/api/application/servers/${toServerId(server.serverId)}/suspend`);
          server.status = 'suspended';
          await server.save();
        } catch (error) {
          console.error(`Error in scheduled stop for ${server.serverId}:`, error?.response?.data || error.message);
        }
      }

      scheduledStops.delete(interaction.guild.id);
    } catch (error) {
      console.error('Scheduled stop error:', error);
    }
  }, minutes * 60 * 1000);

  scheduledStops.set(interaction.guild.id, {
    timeoutId,
    executeAt: scheduleTime,
    setBy: interaction.user.id,
  });

  const embed = new MessageEmbed()
    .setTitle('✅ تم جدولة الإيقاف')
    .setDescription(`سيتم إيقاف جميع السيرفرات بعد **${minutes} دقيقة**.`)
    .addFields({
      name: 'وقت التنفيذ المتوقع',
      value: `<t:${Math.floor(scheduleTime / 1000)}:F>`,
      inline: false,
    })
    .setColor('GOLD')
    .setTimestamp();

  return interaction.editReply({ embeds: [embed], components: [] });
};

async function handleManageServer(client, interaction) {
  await interaction.deferUpdate();

  const serverId = toServerId(interaction.values[0]);
  const server = await Server.findOne({ serverId });

  if (!server) {
    return interaction.followUp({ content: '❌ السيرفر غير موجود!', ephemeral: true });
  }

  const daysLeft = getDaysLeft(server);
  const statusEmoji =
    server.status === 'active' ? '🟢 نشط' :
    server.status === 'suspended' ? '🔴 معطل' : '⛔ منتهي';

  const planName = server.planName || server.planId || 'غير محددة';

  const embed = new MessageEmbed()
    .setTitle(`🔧 إدارة السيرفر: ${server.name}`)
    .addFields(
      { name: '🆔 ID', value: `\`${toServerId(server.serverId)}\``, inline: true },
      { name: '👤 المالك', value: `<@${server.ownerId}>`, inline: true },
      { name: '📊 الحالة', value: statusEmoji, inline: true },
      { name: '📦 الباقة', value: planName, inline: true },
      { name: '⏳ الأيام المتبقية', value: daysLeft === null ? 'غير محدد' : `${daysLeft} يوم`, inline: true },
      { name: '📅 الانتهاء', value: formatExpiry(server), inline: false },
    )
    .setColor(server.status === 'active' ? 'GREEN' : 'RED')
    .setTimestamp();

  const buttonsRow = new MessageActionRow();

  if (server.status === 'active') {
    buttonsRow.addComponents(
      new MessageButton()
        .setCustomId(`all-servers-suspend-${serverId}`)
        .setLabel('إيقاف السيرفر')
        .setEmoji('⏸️')
        .setStyle('DANGER')
    );
  } else {
    buttonsRow.addComponents(
      new MessageButton()
        .setCustomId(`all-servers-unsuspend-${serverId}`)
        .setLabel('تفعيل السيرفر')
        .setEmoji('▶️')
        .setStyle('SUCCESS')
    );
  }

  buttonsRow.addComponents(
    new MessageButton()
      .setCustomId(`all-servers-delete-${serverId}`)
      .setLabel('حذف السيرفر')
      .setEmoji('🗑️')
      .setStyle('DANGER')
  );

  return interaction.followUp({ embeds: [embed], components: [buttonsRow], ephemeral: true });
}

async function handleSuspendServer(client, interaction) {
  await interaction.deferUpdate();

  const serverId = toServerId(interaction.customId.replace('all-servers-suspend-', ''));
  const server = await Server.findOne({ serverId });

  if (!server) {
    return interaction.followUp({ content: '❌ السيرفر غير موجود!', ephemeral: true });
  }

  try {
    await pterodactyl.post(`/api/application/servers/${serverId}/suspend`);
    server.status = 'suspended';
    await server.save();

    return interaction.editReply({
      content: `✅ تم إيقاف السيرفر **${server.name}** بنجاح!`,
      embeds: [],
      components: [],
    });
  } catch (error) {
    console.error('Error suspending server:', error?.response?.data || error.message);
    return interaction.followUp({ content: `❌ حدث خطأ: ${error.message}`, ephemeral: true });
  }
}

async function handleUnsuspendServer(client, interaction) {
  await interaction.deferUpdate();

  const serverId = toServerId(interaction.customId.replace('all-servers-unsuspend-', ''));
  const server = await Server.findOne({ serverId });

  if (!server) {
    return interaction.followUp({ content: '❌ السيرفر غير موجود!', ephemeral: true });
  }

  try {
    await pterodactyl.post(`/api/application/servers/${serverId}/unsuspend`);
    server.status = 'active';
    await server.save();

    return interaction.editReply({
      content: `✅ تم تفعيل السيرفر **${server.name}** بنجاح!`,
      embeds: [],
      components: [],
    });
  } catch (error) {
    console.error('Error unsuspending server:', error?.response?.data || error.message);
    return interaction.followUp({ content: `❌ حدث خطأ: ${error.message}`, ephemeral: true });
  }
}

async function handleDeleteServer(client, interaction) {
  await interaction.deferUpdate();

  const serverId = toServerId(interaction.customId.replace('all-servers-delete-', ''));
  const server = await Server.findOne({ serverId });

  if (!server) {
    return interaction.followUp({ content: '❌ السيرفر غير موجود!', ephemeral: true });
  }

  const embed = new MessageEmbed()
    .setTitle('⚠️ تأكيد الحذف')
    .setDescription(`هل أنت متأكد من حذف السيرفر:\n**${server.name}** (ID: ${serverId})\n\n⚠️ هذا الإجراء نهائي ولا يمكن التراجع عنه!`)
    .setColor('RED');

  const buttonsRow = new MessageActionRow().addComponents(
    new MessageButton()
      .setCustomId(`all-servers-confirm-delete-${serverId}`)
      .setLabel('تأكيد الحذف')
      .setStyle('DANGER'),
    new MessageButton()
      .setCustomId('all-servers-cancel')
      .setLabel('إلغاء')
      .setStyle('SECONDARY')
  );

  return interaction.editReply({ embeds: [embed], components: [buttonsRow] });
}

async function handleConfirmDelete(client, interaction) {
  await interaction.deferUpdate();

  const serverId = toServerId(interaction.customId.replace('all-servers-confirm-delete-', ''));
  const server = await Server.findOne({ serverId });

  if (!server) {
    return interaction.editReply({ content: '❌ السيرفر غير موجود!', embeds: [], components: [] });
  }

  try {
    await pterodactyl.delete(`/api/application/servers/${serverId}`);
    await Server.deleteOne({ serverId });

    return interaction.editReply({
      content: `✅ تم حذف السيرفر **${server.name}** بنجاح!`,
      embeds: [],
      components: [],
    });
  } catch (error) {
    console.error('Error deleting server:', error?.response?.data || error.message);
    return interaction.editReply({ content: `❌ حدث خطأ: ${error.message}`, embeds: [], components: [] });
  }
}
