const { SlashCommandBuilder } = require('@discordjs/builders');
const { MessageEmbed, MessageButton, MessageActionRow, MessageSelectMenu } = require('discord.js');
const SuspendedServer = require('../../schema/suspendedServerSchema');
const Server = require('../../schema/create-server');
const axios = require('axios');
const AdmZip = require('adm-zip');
const path = require('path');
const fs = require('fs');

module.exports = {
  name: 'restore-server',
  description: 'استعادة سيرفر موقوف مع حذف الملفات المخالفة',
  permissions: ['ADMINISTRATOR'],
  data: new SlashCommandBuilder()
    .setName('restore-server')
    .setDescription('استعادة سيرفر موقوف بسبب سيلف/ميكر')
    .addUserOption(option =>
      option.setName('user')
        .setDescription('منشن المستخدم')
        .setRequired(true)),

  async run(client, interaction) {
    if (!interaction.member.permissions.has('ADMINISTRATOR')) {
      return interaction.reply({ 
        content: '❌ هذا الأمر للأدمن فقط!', 
        ephemeral: true 
      });
    }

    await interaction.deferReply({ ephemeral: true });

    try {
      const user = interaction.options.getUser('user');

      // البحث عن السيرفرات الموقوفة للمستخدم
      const suspendedServers = await SuspendedServer.find({ ownerId: user.id });

      if (!suspendedServers || suspendedServers.length === 0) {
        return interaction.editReply({ 
          content: `❌ المستخدم ${user} ليس لديه سيرفرات موقوفة!` 
        });
      }

      // إنشاء Select Menu لاختيار السيرفر
      const selectOptions = suspendedServers.map((server) => {
        const canRestoreEmoji = server.canRestore ? '✅' : '❌';
        
        return {
          label: `${canRestoreEmoji} ${server.serverName}`,
          description: `ID: ${server.serverId} | ${server.violationType} | يمكن الاستعادة: ${server.canRestore ? 'نعم' : 'لا'}`,
          value: `${server.serverId}`,
        };
      });

      const embed = new MessageEmbed()
        .setTitle('🔄 استعادة سيرفر')
        .setDescription(`**المستخدم:** ${user}\n**عدد السيرفرات الموقوفة:** ${suspendedServers.length}\n\n📋 اختر السيرفر الذي تريد استعادته:`)
        .setColor('ORANGE')
        .setThumbnail(user.displayAvatarURL({ dynamic: true }))
        .setTimestamp();

      // إضافة معلومات السيرفرات في الـ Embed
      suspendedServers.forEach((server, index) => {
        const canRestoreEmoji = server.canRestore ? '✅' : '❌';
        
        embed.addFields({
          name: `${index + 1}. ${canRestoreEmoji} ${server.serverName}`,
          value: `**ID:** \`${server.serverId}\`\n**المخالفة:** ${server.violationType}\n**يمكن الاستعادة:** ${server.canRestore ? 'نعم ✅' : 'لا ❌'}`,
          inline: true
        });
      });

      const selectMenu = new MessageActionRow().addComponents(
        new MessageSelectMenu()
          .setCustomId('restore-server-select')
          .setPlaceholder('اختر السيرفر لاستعادته')
          .addOptions(selectOptions.slice(0, 25)) // Discord limit
      );

      return interaction.editReply({ 
        embeds: [embed], 
        components: [selectMenu] 
      });

    } catch (error) {
      console.error('خطأ في restore-server:', error);
      await interaction.editReply({ 
        content: `❌ حدث خطأ: ${error.message}` 
      });
    }
  },

  // معالجة اختيار السيرفر من Select Menu
  async handleSelect(client, interaction) {
    await interaction.deferUpdate();

    try {
      const serverId = parseInt(interaction.values[0]);
      const config = require('../../config.json');

      // التحقق من وجود السيرفر في قائمة الموقوفين
      const suspended = await SuspendedServer.findOne({ serverId });
      if (!suspended) {
        return interaction.followUp({ 
          content: '❌ هذا السيرفر ليس في قائمة السيرفرات الموقوفة!',
          ephemeral: true
        });
      }

      if (!suspended.canRestore) {
        return interaction.followUp({ 
          content: '❌ لا يمكن استعادة هذا السيرفر!',
          ephemeral: true
        });
      }

      await interaction.followUp({ 
        content: '⏳ جاري معالجة الطلب...\n1️⃣ قراءة ملفات السيرفر...',
        ephemeral: true
      });

      // إنشاء نسخة احتياطية من الملفات المخالفة
      const backupResult = await this.createBackup(serverId, suspended, config);
      
      if (!backupResult.success) {
        return interaction.editReply({ 
          content: `❌ فشل في إنشاء نسخة احتياطية: ${backupResult.error}` 
        });
      }

      await interaction.editReply({ 
        content: '⏳ جاري معالجة الطلب...\n2️⃣ إرسال النسخة الاحتياطية...'
      });

      // إرسال النسخة الاحتياطية في روم مخصص
      if (backupResult.backupPath) {
        await this.sendBackup(client, backupResult.backupPath, suspended, config);
      }

      await interaction.editReply({ 
        content: '⏳ جاري معالجة الطلب...\n3️⃣ حذف الملفات المخالفة...'
      });

      // حذف الملفات المخالفة
      const deleteResult = await this.deleteViolatingFiles(serverId, suspended, config);
      
      await interaction.editReply({ 
        content: '⏳ جاري معالجة الطلب...\n4️⃣ إلغاء إيقاف السيرفر...'
      });

      // إلغاء إيقاف السيرفر
      const pterodactyl = axios.create({
        baseURL: config.pterodactyl.url,
        headers: {
          'Authorization': `Bearer ${config.pterodactyl.apiKey}`,
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        }
      });

      await pterodactyl.post(`/api/application/servers/${serverId}/unsuspend`);

      // تحديث حالة السيرفر في قاعدة البيانات
      const server = await Server.findOne({ serverId });
      if (server) {
        server.status = 'active';
        await server.save();
      }

      // حذف من قائمة الموقوفين
      await SuspendedServer.deleteOne({ serverId });

      // حذف النسخة الاحتياطية من السيرفر
      if (backupResult.backupPath && fs.existsSync(backupResult.backupPath)) {
        fs.unlinkSync(backupResult.backupPath);
      }

      const embed = new MessageEmbed()
        .setTitle('✅ تمت الاستعادة بنجاح')
        .setDescription(`تم استعادة السيرفر وحذف الملفات المخالفة`)
        .setColor('GREEN')
        .addFields(
          { name: '🖥️ اسم السيرفر', value: `\`${suspended.serverName}\``, inline: true },
          { name: '🆔 ID', value: `\`${serverId}\``, inline: true },
          { name: '👤 المالك', value: `<@${suspended.ownerId}>`, inline: true },
          { name: '🗑️ ملفات محذوفة', value: `${deleteResult.deletedCount}`, inline: true },
          { name: '💾 نسخة احتياطية', value: backupResult.sent ? '✅ تم الإرسال' : '❌ فشلت', inline: true }
        )
        .setTimestamp();

      // إرسال إشعار للمستخدم
      try {
        const user = await client.users.fetch(suspended.ownerId);
        await user.send({
          embeds: [
            new MessageEmbed()
              .setTitle('✅ تم استعادة سيرفرك')
              .setDescription(`تم استعادة سيرفرك **"${suspended.serverName}"** من قبل الإدارة.\n\n⚠️ تم حذف الملفات المخالفة (${suspended.violationType}).`)
              .setColor('GREEN')
              .addFields(
                { name: '💾 نسخة احتياطية', value: 'تم إرسال نسخة احتياطية من الملفات المحذوفة للإدارة.', inline: false }
              )
              .setTimestamp()
          ]
        });
      } catch (e) {
        console.error('لا يمكن إرسال رسالة خاصة للمستخدم');
      }

      await interaction.editReply({ 
        embeds: [embed],
        content: '',
        components: []
      });

    } catch (error) {
      console.error('خطأ في restore-server:', error);
      await interaction.editReply({ 
        content: `❌ حدث خطأ: ${error.message}`,
        components: []
      });
    }
  },

  // إنشاء نسخة احتياطية من الملفات المخالفة
  async createBackup(serverId, suspended, config) {
    try {
      const zip = new AdmZip();
      const clientApiKey = config.pterodactyl.clientApiKey;
      
      if (!clientApiKey) {
        return { success: false, error: 'clientApiKey غير موجود' };
      }

      // جلب تفاصيل السيرفر
      const pterodactylApp = axios.create({
        baseURL: config.pterodactyl.url,
        headers: {
          'Authorization': `Bearer ${config.pterodactyl.apiKey}`,
          'Content-Type': 'application/json'
        }
      });

      const serverDetails = await pterodactylApp.get(`/api/application/servers/${serverId}`);
      const identifier = serverDetails.data.attributes.identifier;

      const clientApi = axios.create({
        baseURL: config.pterodactyl.url,
        headers: {
          'Authorization': `Bearer ${clientApiKey}`,
          'Content-Type': 'application/json'
        }
      });

      // تحميل الملفات المخالفة
      let addedFiles = 0;
      for (const violation of suspended.violations.slice(0, 50)) { // أول 50 ملف
        try {
          const filePath = violation.path || '/';
          const response = await clientApi.get(
            `/api/client/servers/${identifier}/files/contents`,
            { params: { file: filePath } }
          );
          
          zip.addFile(filePath.replace(/^\//, ''), Buffer.from(response.data));
          addedFiles++;
        } catch (e) {
          console.error(`خطأ في تحميل الملف ${violation.path}:`, e.message);
        }
      }

      if (addedFiles === 0) {
        return { success: true, backupPath: null, sent: false };
      }

      // حفظ الزيب
      const backupPath = `/tmp/backup_${serverId}_${Date.now()}.zip`;
      zip.writeZip(backupPath);

      return { success: true, backupPath, sent: false };

    } catch (error) {
      console.error('خطأ في createBackup:', error);
      return { success: false, error: error.message };
    }
  },

  // إرسال النسخة الاحتياطية
  async sendBackup(client, backupPath, suspended, config) {
    try {
      const backupChannelId = config.backupChannelId || '1458157076776751114';
      const backupChannel = await client.channels.fetch(backupChannelId);

      if (!backupChannel) {
        console.error('روم النسخ الاحتياطية غير موجود!');
        return false;
      }

      const fileSize = fs.statSync(backupPath).size;
      const fileSizeMB = (fileSize / (1024 * 1024)).toFixed(2);

      // التحقق من حجم الملف (حد ديسكورد 25MB)
      if (fileSize > 25 * 1024 * 1024) {
        await backupChannel.send({
          embeds: [
            new MessageEmbed()
              .setTitle('💾 نسخة احتياطية - حجم كبير')
              .setDescription(`نسخة احتياطية من السيرفر **${suspended.serverName}**\n❌ الحجم كبير جداً (${fileSizeMB}MB) - يرجى تحميلها يدوياً من السيرفر`)
              .setColor('RED')
              .addFields(
                { name: '🆔 ID', value: `\`${suspended.serverId}\``, inline: true },
                { name: '👤 المالك', value: `<@${suspended.ownerId}>`, inline: true }
              )
          ]
        });
        return false;
      }

      await backupChannel.send({
        content: `<@${suspended.ownerId}>`,
        embeds: [
          new MessageEmbed()
            .setTitle('💾 نسخة احتياطية من ملفات محذوفة')
            .setDescription(`نسخة احتياطية من الملفات المحذوفة من السيرفر`)
            .setColor('ORANGE')
            .addFields(
              { name: '🖥️ اسم السيرفر', value: `\`${suspended.serverName}\``, inline: true },
              { name: '🆔 ID', value: `\`${suspended.serverId}\``, inline: true },
              { name: '👤 المالك', value: `<@${suspended.ownerId}>`, inline: true },
              { name: '⚠️ نوع المخالفة', value: suspended.violationType, inline: true },
              { name: '💾 حجم الملف', value: `${fileSizeMB} MB`, inline: true }
            )
            .setTimestamp()
        ],
        files: [{
          attachment: backupPath,
          name: `backup_${suspended.serverName}_${Date.now()}.zip`
        }]
      });

      return true;
    } catch (error) {
      console.error('خطأ في sendBackup:', error);
      return false;
    }
  },

  // حذف الملفات المخالفة
  async deleteViolatingFiles(serverId, suspended, config) {
    try {
      const clientApiKey = config.pterodactyl.clientApiKey;
      if (!clientApiKey) {
        return { deletedCount: 0 };
      }

      const pterodactylApp = axios.create({
        baseURL: config.pterodactyl.url,
        headers: {
          'Authorization': `Bearer ${config.pterodactyl.apiKey}`,
          'Content-Type': 'application/json'
        }
      });

      const serverDetails = await pterodactylApp.get(`/api/application/servers/${serverId}`);
      const identifier = serverDetails.data.attributes.identifier;

      const clientApi = axios.create({
        baseURL: config.pterodactyl.url,
        headers: {
          'Authorization': `Bearer ${clientApiKey}`,
          'Content-Type': 'application/json'
        }
      });

      let deletedCount = 0;
      for (const violation of suspended.violations) {
        try {
          const filePath = violation.path || '/';
          await clientApi.post(
            `/api/client/servers/${identifier}/files/delete`,
            {
              root: '/',
              files: [filePath]
            }
          );
          deletedCount++;
        } catch (e) {
          console.error(`خطأ في حذف الملف ${violation.path}:`, e.message);
        }
      }

      return { deletedCount };
    } catch (error) {
      console.error('خطأ في deleteViolatingFiles:', error);
      return { deletedCount: 0 };
    }
  }
};