const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const express = require('express');
const {
  Client,
  Intents,
  MessageEmbed,
  MessageActionRow,
  MessageButton,
  Modal,
  TextInputComponent
} = require('discord.js');

const WebUser = require('./schema/webUserSchema');
const VerificationCode = require('./schema/verificationCodeSchema');
const PurchaseRequest = require('./schema/purchaseRequestSchema');
const ServerModel = require('./schema/serverSchema');

const {
  addDays,
  msToReadable,
  pteroCreateServer,
  pteroSuspendServer,
  pteroDeleteServer,
  ensureWebUser,
  createVerificationCode
} = require('./services/systemService');

const configPath = path.join(__dirname, 'config.json');
const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));

const app = express();

const client = new Client({
  intents: [
    Intents.FLAGS.GUILDS,
    Intents.FLAGS.GUILD_MESSAGES,
    Intents.FLAGS.DIRECT_MESSAGES,
    Intents.FLAGS.GUILD_MEMBERS,
    Intents.FLAGS.MESSAGE_CONTENT
  ],
  partials: ['CHANNEL']
});

mongoose.connect(config.mongoUri)
  .then(() => {
    console.log('[MongoDB] Connected');
  })
  .catch(err => {
    console.error('[MongoDB] Error:', err);
  });

async function sendDM(discordId, content) {
  try {
    const user = await client.users.fetch(discordId);
    if (!user) return false;
    await user.send(content);
    return true;
  } catch (error) {
    return false;
  }
}

async function handleExpiredServers() {
  const servers = await ServerModel.find({
    status: { $in: ['active', 'grace'] }
  });

  for (const srv of servers) {
    if (srv.status === 'active' && new Date(srv.expiresAt).getTime() <= Date.now()) {
      srv.status = 'grace';
      srv.suspendedAt = new Date();
      srv.renewGraceUntil = addDays(new Date(), 3);
      await srv.save();

      await pteroSuspendServer(config, srv);

      await sendDM(
        srv.ownerDiscordId,
        `انتهت مدة السيرفر **${srv.serverName}**.\nعندك مهلة 3 أيام للتجديد.\nبعد انتهاء المهلة سيتم حذف السيرفر نهائيًا.`
      );
    }

    if (srv.status === 'grace' && new Date(srv.renewGraceUntil).getTime() <= Date.now()) {
      await pteroDeleteServer(config, srv);
      srv.status = 'deleted';
      await srv.save();

      await sendDM(
        srv.ownerDiscordId,
        `تم حذف السيرفر **${srv.serverName}** نهائيًا بسبب عدم التجديد خلال المهلة.`
      );
    }
  }
}

async function sendRenewalReminders() {
  const servers = await ServerModel.find({ status: { $in: ['active', 'grace'] } });

  for (const srv of servers) {
    const remaining = new Date(srv.expiresAt).getTime() - Date.now();

    if (srv.status === 'active' && remaining > 0 && remaining <= 3 * 24 * 60 * 60 * 1000) {
      const last = srv.lastReminderAt ? new Date(srv.lastReminderAt).getTime() : 0;
      if (Date.now() - last >= 5 * 60 * 60 * 1000) {
        await sendDM(
          srv.ownerDiscordId,
          `تنبيه: السيرفر **${srv.serverName}** سينتهي قريبًا.\nالوقت المتبقي: ${msToReadable(remaining)}`
        );
        srv.lastReminderAt = new Date();
        await srv.save();
      }
    }

    if (srv.status === 'grace') {
      const graceRemaining = new Date(srv.renewGraceUntil).getTime() - Date.now();
      const last = srv.lastReminderAt ? new Date(srv.lastReminderAt).getTime() : 0;
      if (graceRemaining > 0 && Date.now() - last >= 5 * 60 * 60 * 1000) {
        await sendDM(
          srv.ownerDiscordId,
          `تنبيه: السيرفر **${srv.serverName}** داخل مهلة التجديد.\nالمتبقي قبل الحذف النهائي: ${msToReadable(graceRemaining)}`
        );
        srv.lastReminderAt = new Date();
        await srv.save();
      }
    }
  }
}

client.once('ready', async () => {
  console.log(`[Discord] Logged in as ${client.user.tag}`);

  setInterval(async () => {
    try {
      await handleExpiredServers();
      await sendRenewalReminders();
    } catch (error) {
      console.error('[Scheduler]', error.message);
    }
  }, 60 * 1000);

  const topupChannel = await client.channels.fetch(config.topupPanelChannelId).catch(() => null);
  if (topupChannel) {
    const embed = new MessageEmbed()
      .setTitle('شحن الكوينز')
      .setDescription('اضغط الزر بالأسفل ثم اكتب عدد الكوينز المطلوبة.')
      .setColor(config.embedColor || '#7EA1A7');

    const row = new MessageActionRow().addComponents(
      new MessageButton()
        .setCustomId('open_topup_modal')
        .setLabel('طلب شحن')
        .setStyle('PRIMARY')
    );

    await topupChannel.send({ embeds: [embed], components: [row] }).catch(() => {});
  }
});

client.on('interactionCreate', async (interaction) => {
  try {
    if (interaction.isButton()) {
      if (interaction.customId === 'open_topup_modal') {
        const modal = new Modal()
          .setCustomId('topup_modal_submit')
          .setTitle('طلب شحن كوينز');

        const amountInput = new TextInputComponent()
          .setCustomId('coins_amount')
          .setLabel('عدد الكوينز')
          .setPlaceholder('مثال: 1000')
          .setRequired(true)
          .setStyle('SHORT');

        const row = new MessageActionRow().addComponents(amountInput);
        modal.addComponents(row);

        return interaction.showModal(modal);
      }
    }

    if (interaction.isModalSubmit()) {
      if (interaction.customId === 'topup_modal_submit') {
        const amount = Number(interaction.fields.getTextInputValue('coins_amount'));

        if (!amount || amount <= 0) {
          return interaction.reply({ content: 'عدد الكوينز غير صحيح.', ephemeral: true });
        }

        const channel = await client.channels.fetch(config.topupRequestsChannelId).catch(() => null);
        if (!channel) {
          return interaction.reply({ content: 'روم الطلبات غير موجود.', ephemeral: true });
        }

        const price = Math.ceil(amount * Number(config.website.coinCreditMultiplier || 1));

        const request = await PurchaseRequest.create({
          discordId: String(interaction.user.id),
          requestType: 'topup',
          requestedCoins: amount,
          requiredCredit: price,
          status: 'pending',
          expiresAt: new Date(Date.now() + 5 * 60 * 1000)
        });

        const embed = new MessageEmbed()
          .setTitle('طلب شحن جديد')
          .setColor(config.embedColor || '#7EA1A7')
          .addField('العضو', `<@${interaction.user.id}>`, true)
          .addField('الكوينز', String(amount), true)
          .addField('المطلوب تحويله', String(price), true)
          .addField('رقم الطلب', String(request._id), false)
          .setFooter({ text: 'تنتهي صلاحية الطلب خلال 5 دقائق' });

        await channel.send({
          embeds: [embed],
          content: `#credit ${config.bankId} ${price}`
        });

        return interaction.reply({
          content: `تم إنشاء الطلب.\nحوّل الآن **${price}** كردت خلال 5 دقائق.`,
          ephemeral: true
        });
      }
    }
  } catch (error) {
    console.error('[interactionCreate]', error);
    if (!interaction.replied && !interaction.deferred) {
      await interaction.reply({ content: 'صار خطأ غير متوقع.', ephemeral: true }).catch(() => {});
    }
  }
});

client.on('messageCreate', async (message) => {
  try {
    if (message.author.bot && String(message.author.id) === String(config.probotId)) {
      const pendingRequests = await PurchaseRequest.find({
        status: 'pending',
        expiresAt: { $gt: new Date() }
      });

      for (const request of pendingRequests) {
        const mention = `<@!${config.bankId}>`;
        const directMention = `<@${config.bankId}>`;

        const hasAmount =
          message.content.includes(`$${request.requiredCredit}`) ||
          message.content.includes(`\`${request.requiredCredit}\``) ||
          message.content.includes(` ${request.requiredCredit} `);

        const hasBank =
          message.content.includes(mention) ||
          message.content.includes(directMention) ||
          message.content.includes(String(config.bankId));

        const hasUser =
          message.content.includes(`<@${request.discordId}>`) ||
          message.content.includes(`<@!${request.discordId}>`) ||
          message.content.includes(', has transferred') ||
          message.content.includes('قام بتحويل');

        if (hasAmount && hasBank && hasUser) {
          request.status = 'paid';
          request.paidAt = new Date();
          await request.save();

          const webUser = await WebUser.findOne({ discordId: request.discordId });
          if (webUser) {
            webUser.coins += Number(request.requestedCoins || 0);
            await webUser.save();

            await sendDM(
              request.discordId,
              `تم تأكيد تحويلك وإضافة **${request.requestedCoins}** كوينز إلى حسابك.`
            );
          }
        }
      }
    }
  } catch (error) {
    console.error('[messageCreate]', error);
  }
});

setInterval(async () => {
  try {
    const expiredPending = await PurchaseRequest.find({
      status: 'pending',
      expiresAt: { $lte: new Date() }
    });

    for (const req of expiredPending) {
      req.status = 'cancelled';
      await req.save();
      await sendDM(req.discordId, 'تم إلغاء طلبك لأن مدة 5 دقائق انتهت ولم يتم التحويل.');
    }

    await VerificationCode.deleteMany({ expiresAt: { $lte: new Date() } });
  } catch (error) {
    console.error('[cleanup]', error.message);
  }
}, 30 * 1000);

require('./server')({
  app,
  config,
  sendDM,
  ensureWebUser: (payload) => ensureWebUser(config, payload),
  createVerificationCode: (discordId, type, payload = {}) =>
    createVerificationCode(sendDM, discordId, type, payload),
  pteroCreateServer: (ownerId, plan, serverName, durationDays) =>
    pteroCreateServer(config, ownerId, plan, serverName, durationDays)
});

client.login(config.token);