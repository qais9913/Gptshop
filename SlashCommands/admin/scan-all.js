const { SlashCommandBuilder } = require('@discordjs/builders');
const { MessageEmbed } = require('discord.js');

module.exports = {
  name: 'scan-all',
  description: 'فحص شامل لجميع السيرفرات (إباحي + سيلف + ميكر)',
  permissions: ['ADMINISTRATOR'],
  data: new SlashCommandBuilder()
    .setName('scan-all')
    .setDescription('فحص شامل لجميع السيرفرات يدوياً'),
  
  async run(client, interaction) {
    if (!interaction.member.permissions.has('ADMINISTRATOR')) {
      return interaction.reply({ 
        content: '❌ هذا الأمر للأدمن فقط!', 
        ephemeral: true 
      });
    }

    await interaction.deferReply({ ephemeral: true });

    try {
      const Server = require('../../schema/create-server');
      const UserAccount = require('../../schema/userAccountSchema');
      const Whitelist = require('../../schema/whitelistSchema');
      const SuspendedServer = require('../../schema/suspendedServerSchema');
      const ServerScanner = require('../../protection/serverScanner');
      const SelfMakerDetector = require('../../protection/selfMakerDetector');
      const config = require('../../config.json');
      
      // قراءة إعدادات الحماية
      const protectionSettings = config.protection || {
        enablePornScanning: true,
        enableSelfBotScanning: false,
        enableMakerScanning: false,
        pornScanningMandatory: true
      };

      const scanner = new ServerScanner(config);
      const selfMakerDetector = new SelfMakerDetector(config);
      
      const servers = await Server.find({ status: 'active' });

      if (servers.length === 0) {
        return interaction.editReply({ 
          content: '✅ لا توجد سيرفرات نشطة للفحص' 
        });
      }

      let scanDescription = `جاري فحص ${servers.length} سيرفر نشط...\n\n`;
      if (protectionSettings.pornScanningMandatory || protectionSettings.enablePornScanning) {
        scanDescription += '1️⃣ فحص المحتوى الإباحي (إجباري)\n';
      }
      if (protectionSettings.enableSelfBotScanning) {
        scanDescription += '2️⃣ فحص السيلف بوت\n';
      }
      if (protectionSettings.enableMakerScanning) {
        scanDescription += '3️⃣ فحص الميكر/نيوكر\n';
      }

      const embed = new MessageEmbed()
        .setTitle('🔍 جاري الفحص الشامل...')
        .setDescription(scanDescription)
        .setColor('BLUE')
        .setTimestamp();

      await interaction.editReply({ embeds: [embed] });

      let scannedCount = 0;
      let pornDeleted = 0;
      let selfSuspended = 0;
      let makerSuspended = 0;
      let whitelisted = 0;
      let skipped = 0;

      // تنظيف whitelist المنتهية
      await Whitelist.deleteMany({ expiresAt: { $lte: new Date(), $ne: null } });

      for (const server of servers) {
        try {
          scannedCount++;

          // 1️⃣ فحص محتوى إباحي (إجباري)
          if (protectionSettings.pornScanningMandatory || protectionSettings.enablePornScanning) {
            const pornResult = await scanner.scanServer(
              server.serverId,
              server.name,
              server.ownerId,
              UserAccount
            );

            if (pornResult.hasViolations) {
              pornDeleted++;
              
              const reportChannel = await client.channels.fetch(config.reportChannelId);
              if (reportChannel) {
                await this.sendReport(client, reportChannel, server, pornResult, 'porn');
              }

              await scanner.deleteServer(server.serverId);
              await Server.deleteOne({ serverId: server.serverId });
              continue;
            }
          }

          // 2️⃣ فحص سيلف/ميكر (اختياري)
          if (protectionSettings.enableSelfBotScanning || protectionSettings.enableMakerScanning) {
            const selfMakerResult = await selfMakerDetector.scanServer(
              server.serverId,
              server.name
            );

            if (selfMakerResult.hasViolations) {
              const violationType = selfMakerResult.violationType;

              // تخطي إذا كان النوع معطل
              if ((violationType === 'self' && !protectionSettings.enableSelfBotScanning) ||
                  (['maker', 'broadcast', 'member-selling', 'automation', 'token-stealer'].includes(violationType) && !protectionSettings.enableMakerScanning)) {
                skipped++;
                continue;
              }

              // التحقق من القائمة البيضاء
              const whitelist = await Whitelist.findOne({ serverId: server.serverId });
              
              const isWhitelisted = whitelist && 
                (whitelist.allowedTypes.includes('both') || 
                 whitelist.allowedTypes.includes(violationType));

              if (isWhitelisted) {
                whitelisted++;
                continue;
              }

              // إيقاف السيرفر
              await selfMakerDetector.suspendServer(server.serverId);
              server.status = 'suspended';
              await server.save();

              // حفظ في قائمة الموقوفين
              const existingSuspended = await SuspendedServer.findOne({ serverId: server.serverId });
              if (existingSuspended) {
                await SuspendedServer.deleteOne({ serverId: server.serverId });
              }

              const suspendedServer = new SuspendedServer({
                serverId: server.serverId,
                serverName: server.name,
                ownerId: server.ownerId,
                violationType: violationType,
                violations: selfMakerResult.violations
              });
              
              try {
                await suspendedServer.save();
              } catch (error) {
                if (error.code === 11000) {
                  await SuspendedServer.deleteOne({ serverId: server.serverId });
                  await suspendedServer.save();
                }
              }

              if (violationType === 'self') {
                selfSuspended++;
              } else {
                makerSuspended++;
              }

              const reportChannel = await client.channels.fetch(config.reportChannelId);
              if (reportChannel) {
                await this.sendReport(client, reportChannel, server, selfMakerResult, violationType);
              }
            }
          }

        } catch (error) {
          console.error(`خطأ في فحص السيرفر ${server.serverId}:`, error);
        }
      }

      // إرسال النتيجة النهائية
      const resultEmbed = new MessageEmbed()
        .setTitle('✅ اكتمل الفحص الشامل')
        .setDescription(`تم فحص ${scannedCount} سيرفر`)
        .addFields(
          { name: '✅ سيرفرات نظيفة', value: `${scannedCount - pornDeleted - selfSuspended - makerSuspended}`, inline: true },
          { name: '❌ محذوفة (إباحي)', value: `${pornDeleted}`, inline: true },
          { name: '⏸️ موقوفة (سيلف)', value: `${selfSuspended}`, inline: true },
          { name: '⏸️ موقوفة (ميكر)', value: `${makerSuspended}`, inline: true },
          { name: '🤍 في القائمة البيضاء', value: `${whitelisted}`, inline: true },
          { name: 'ℹ️ متخطاة (معطلة)', value: `${skipped}`, inline: true }
        )
        .setColor(pornDeleted > 0 || selfSuspended > 0 || makerSuspended > 0 ? 'RED' : 'GREEN')
        .setTimestamp();

      await interaction.followUp({ embeds: [resultEmbed], ephemeral: true });

    } catch (error) {
      console.error('خطأ في أمر scan-all:', error);
      await interaction.editReply({ 
        content: `❌ حدث خطأ: ${error.message}` 
      });
    }
  },

  async sendReport(client, reportChannel, server, result, violationType) {
    try {
      const UserAccount = require('../../schema/userAccountSchema');
      
      let user;
      let userEmail = 'غير متوفر';
      
      try {
        user = await client.users.fetch(server.ownerId);
        const userAccount = await UserAccount.findOne({ discordUserId: server.ownerId });
        if (userAccount) {
          userEmail = userAccount.email;
        }
      } catch (e) {
        console.error('خطأ في جلب معلومات المستخدم:', e);
      }

      let violationsText = '';
      const violations = result.violations || [];
      violations.forEach((v, index) => {
        if (index < 10) {
          const words = v.words || v.patterns || [];
          violationsText += `\n${index + 1}. **${v.type}**: \`${v.path || server.name}\`\n   ${words.slice(0, 3).join(', ')}`;
        }
      });

      if (violations.length > 10) {
        violationsText += `\n... و ${violations.length - 10} مخالفة أخرى`;
      }

      let embedTitle, embedColor, embedDescription;
      
      if (violationType === 'porn') {
        embedTitle = '🚨 محتوى إباحي (فحص يدوي)';
        embedColor = 'RED';
        embedDescription = 'تم حذف السيرفر تلقائياً';
      } else if (violationType === 'self') {
        embedTitle = '⚠️ سيلف بوت (فحص يدوي)';
        embedColor = 'ORANGE';
        embedDescription = 'تم إيقاف السيرفر مؤقتاً';
      } else {
        embedTitle = '⚠️ ميكر/نيوكر (فحص يدوي)';
        embedColor = 'ORANGE';
        embedDescription = 'تم إيقاف السيرفر مؤقتاً';
      }

      const reportEmbed = new MessageEmbed()
        .setTitle(embedTitle)
        .setDescription(embedDescription)
        .setColor(embedColor)
        .addFields(
          { name: '👤 المستخدم', value: user ? `${user.tag} ${user}` : 'غير معروف', inline: false },
          { name: '📧 الإيميل', value: `\`${userEmail}\``, inline: true },
          { name: '🖥️ اسم السيرفر', value: `\`${server.name}\``, inline: true },
          { name: '🆔 ID السيرفر', value: `\`${server.serverId}\``, inline: true },
          { name: '⚠️ عدد المخالفات', value: `${violations.length}`, inline: true },
          { name: '🔍 تفاصيل المخالفات', value: violationsText || 'لا توجد تفاصيل', inline: false }
        )
        .setTimestamp()
        .setFooter({ text: 'فحص يدوي شامل' });

      await reportChannel.send({
        content: user ? `${user}` : `<@${server.ownerId}>`,
        embeds: [reportEmbed]
      });

    } catch (error) {
      console.error('خطأ في إرسال التقرير:', error);
    }
  }
};
