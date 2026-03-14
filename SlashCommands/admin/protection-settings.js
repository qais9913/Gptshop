const { SlashCommandBuilder } = require('@discordjs/builders');
const { MessageEmbed } = require('discord.js');
const fs = require('fs');
const path = require('path');

module.exports = {
  name: 'protection-settings',
  description: 'التحكم في إعدادات نظام الحماية',
  permissions: ['ADMINISTRATOR'],
  data: new SlashCommandBuilder()
    .setName('protection-settings')
    .setDescription('التحكم في إعدادات نظام الحماية')
    .addSubcommand(subcommand =>
      subcommand
        .setName('view')
        .setDescription('عرض الإعدادات الحالية')
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('toggle-self')
        .setDescription('تفعيل/تعطيل فحص السيلف بوت')
        .addBooleanOption(option =>
          option.setName('enabled')
            .setDescription('تفعيل أو تعطيل')
            .setRequired(true))
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('toggle-maker')
        .setDescription('تفعيل/تعطيل فحص الميكر/نيوكر')
        .addBooleanOption(option =>
          option.setName('enabled')
            .setDescription('تفعيل أو تعطيل')
            .setRequired(true))
    ),

  async run(client, interaction) {
    if (!interaction.member.permissions.has('ADMINISTRATOR')) {
      return interaction.reply({ 
        content: '❌ هذا الأمر للأدمن فقط!', 
        ephemeral: true 
      });
    }

    const subcommand = interaction.options.getSubcommand();

    try {
      if (subcommand === 'view') {
        await this.handleView(client, interaction);
      } else if (subcommand === 'toggle-self') {
        await this.handleToggleSelf(client, interaction);
      } else if (subcommand === 'toggle-maker') {
        await this.handleToggleMaker(client, interaction);
      }
    } catch (error) {
      console.error('خطأ في أمر protection-settings:', error);
      const replyMethod = interaction.deferred ? 'editReply' : 'reply';
      await interaction[replyMethod]({ 
        content: `❌ حدث خطأ: ${error.message}`,
        ephemeral: true 
      });
    }
  },

  async handleView(client, interaction) {
    await interaction.deferReply({ ephemeral: true });

    const configPath = path.join(process.cwd(), 'config.json');
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    
    const protection = config.protection || {
      enablePornScanning: true,
      enableSelfBotScanning: false,
      enableMakerScanning: false,
      pornScanningMandatory: true
    };

    const embed = new MessageEmbed()
      .setTitle('⚙️ إعدادات نظام الحماية')
      .setDescription('الإعدادات الحالية لنظام الفحص الآلي')
      .setColor('BLUE')
      .addFields(
        { 
          name: '🔞 فحص المحتوى الإباحي', 
          value: `${protection.enablePornScanning ? '✅ مفعّل' : '❌ معطل'}\n⚠️ **إجباري** - لا يمكن تعطيله`, 
          inline: false 
        },
        { 
          name: '🤖 فحص السيلف بوت', 
          value: protection.enableSelfBotScanning ? '✅ مفعّل' : '❌ معطل', 
          inline: true 
        },
        { 
          name: '💣 فحص الميكر/نيوكر', 
          value: protection.enableMakerScanning ? '✅ مفعّل' : '❌ معطل', 
          inline: true 
        },
        {
          name: 'ℹ️ ملاحظات',
          value: '• فحص المحتوى الإباحي **إجباري** لا يمكن تعطيله\n' +
                 '• فحص السيلف والميكر **اختياري** يمكن التحكم به\n' +
                 '• استخدم الأوامر أدناه لتغيير الإعدادات',
          inline: false
        }
      )
      .setTimestamp()
      .setFooter({ text: 'نظام الحماية المتقدم' });

    await interaction.editReply({ embeds: [embed] });
  },

  async handleToggleSelf(client, interaction) {
    await interaction.deferReply({ ephemeral: true });

    const enabled = interaction.options.getBoolean('enabled');
    
    // تحديث config.json
    const configPath = path.join(process.cwd(), 'config.json');
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    
    if (!config.protection) {
      config.protection = {
        enablePornScanning: true,
        enableSelfBotScanning: false,
        enableMakerScanning: false,
        pornScanningMandatory: true
      };
    }
    
    config.protection.enableSelfBotScanning = enabled;
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2));

    const embed = new MessageEmbed()
      .setTitle(enabled ? '✅ تم التفعيل' : '❌ تم التعطيل')
      .setDescription(`تم ${enabled ? 'تفعيل' : 'تعطيل'} فحص السيلف بوت`)
      .setColor(enabled ? 'GREEN' : 'ORANGE')
      .addFields(
        { name: '🤖 فحص السيلف بوت', value: enabled ? '✅ مفعّل الآن' : '❌ معطل الآن', inline: false },
        { name: 'ℹ️ ملاحظة', value: enabled ? 'سيتم فحص السيرفرات للكشف عن سيلف بوت في الفحص القادم' : 'لن يتم فحص السيلف بوت بعد الآن', inline: false }
      )
      .setTimestamp();

    // إرسال لوج
    try {
      const reportChannel = await client.channels.fetch(config.reportChannelId);
      if (reportChannel) {
        const logEmbed = new MessageEmbed()
          .setTitle('⚙️ تغيير في إعدادات الحماية')
          .setDescription(`قام <@${interaction.user.id}> بـ ${enabled ? 'تفعيل' : 'تعطيل'} فحص السيلف بوت`)
          .setColor(enabled ? 'GREEN' : 'ORANGE')
          .setTimestamp();
        await reportChannel.send({ embeds: [logEmbed] });
      }
    } catch (e) {
      console.error('خطأ في إرسال اللوج:', e);
    }

    await interaction.editReply({ embeds: [embed] });
  },

  async handleToggleMaker(client, interaction) {
    await interaction.deferReply({ ephemeral: true });

    const enabled = interaction.options.getBoolean('enabled');
    
    // تحديث config.json
    const configPath = path.join(process.cwd(), 'config.json');
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    
    if (!config.protection) {
      config.protection = {
        enablePornScanning: true,
        enableSelfBotScanning: false,
        enableMakerScanning: false,
        pornScanningMandatory: true
      };
    }
    
    config.protection.enableMakerScanning = enabled;
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2));

    const embed = new MessageEmbed()
      .setTitle(enabled ? '✅ تم التفعيل' : '❌ تم التعطيل')
      .setDescription(`تم ${enabled ? 'تفعيل' : 'تعطيل'} فحص الميكر/نيوكر`)
      .setColor(enabled ? 'GREEN' : 'ORANGE')
      .addFields(
        { name: '💣 فحص الميكر/نيوكر', value: enabled ? '✅ مفعّل الآن' : '❌ معطل الآن', inline: false },
        { name: 'ℹ️ ملاحظة', value: enabled ? 'سيتم فحص السيرفرات للكشف عن أدوات الميكر/نيوكر في الفحص القادم' : 'لن يتم فحص الميكر/نيوكر بعد الآن', inline: false }
      )
      .setTimestamp();

    // إرسال لوج
    try {
      const reportChannel = await client.channels.fetch(config.reportChannelId);
      if (reportChannel) {
        const logEmbed = new MessageEmbed()
          .setTitle('⚙️ تغيير في إعدادات الحماية')
          .setDescription(`قام <@${interaction.user.id}> بـ ${enabled ? 'تفعيل' : 'تعطيل'} فحص الميكر/نيوكر`)
          .setColor(enabled ? 'GREEN' : 'ORANGE')
          .setTimestamp();
        await reportChannel.send({ embeds: [logEmbed] });
      }
    } catch (e) {
      console.error('خطأ في إرسال اللوج:', e);
    }

    await interaction.editReply({ embeds: [embed] });
  }
};
