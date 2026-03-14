const { SlashCommandBuilder } = require('@discordjs/builders');
const { MessageEmbed, MessageActionRow, MessageSelectMenu } = require('discord.js');
const Whitelist = require('../../schema/whitelistSchema');
const Server = require('../../schema/create-server');

module.exports = {
  name: 'whitelist',
  description: 'إدارة قائمة السماح للسيرفرات برفع سيلف/ميكر',
  permissions: ['ADMINISTRATOR'],
  data: new SlashCommandBuilder()
    .setName('whitelist')
    .setDescription('إدارة قائمة السماح للسيرفرات')
    .addSubcommand(subcommand =>
      subcommand
        .setName('add')
        .setDescription('إضافة سيرفر للقائمة البيضاء')
        .addUserOption(option =>
          option.setName('user')
            .setDescription('منشن المستخدم')
            .setRequired(true))
        .addStringOption(option =>
          option.setName('type')
            .setDescription('نوع السماح')
            .setRequired(true)
            .addChoices(
              { name: 'سيلف فقط', value: 'self' },
              { name: 'ميكر فقط', value: 'maker' },
              { name: 'سيلف و ميكر', value: 'both' }
            ))
        .addIntegerOption(option =>
          option.setName('duration')
            .setDescription('مدة السماح بالأيام (اتركه فارغاً للسماح الدائم)')
            .setRequired(false))
        .addStringOption(option =>
          option.setName('reason')
            .setDescription('سبب السماح')
            .setRequired(false))
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('remove')
        .setDescription('إزالة سيرفر من القائمة البيضاء')
        .addUserOption(option =>
          option.setName('user')
            .setDescription('منشن المستخدم')
            .setRequired(true))
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('list')
        .setDescription('عرض قائمة السيرفرات المسموحة')
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('check')
        .setDescription('فحص إذا كان سيرفر معين في القائمة')
        .addUserOption(option =>
          option.setName('user')
            .setDescription('منشن المستخدم')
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
      if (subcommand === 'add') {
        await this.handleAdd(client, interaction);
      } else if (subcommand === 'remove') {
        await this.handleRemove(client, interaction);
      } else if (subcommand === 'list') {
        await this.handleList(client, interaction);
      } else if (subcommand === 'check') {
        await this.handleCheck(client, interaction);
      }
    } catch (error) {
      console.error('خطأ في أمر whitelist:', error);
      const replyMethod = interaction.deferred ? 'editReply' : 'reply';
      await interaction[replyMethod]({ 
        content: `❌ حدث خطأ: ${error.message}`,
        ephemeral: true 
      });
    }
  },

  async handleAdd(client, interaction) {
    await interaction.deferReply({ ephemeral: true });

    const user = interaction.options.getUser('user');
    const type = interaction.options.getString('type');
    const duration = interaction.options.getInteger('duration');
    const reason = interaction.options.getString('reason') || 'لا يوجد';

    // البحث عن سيرفرات المستخدم
    const servers = await Server.find({ ownerId: user.id });

    if (!servers || servers.length === 0) {
      return interaction.editReply({ 
        content: `❌ المستخدم ${user} ليس لديه أي سيرفرات!` 
      });
    }

    // حفظ البيانات مؤقتاً
    client.tempWhitelistData = client.tempWhitelistData || new Map();
    client.tempWhitelistData.set(interaction.user.id, {
      type,
      duration,
      reason,
      userId: user.id
    });

    // إنشاء Select Menu لاختيار السيرفر
    const selectOptions = servers.map((server) => {
      const statusEmoji = server.status === 'active' ? '🟢' : '🔴';
      
      return {
        label: `${statusEmoji} ${server.name}`,
        description: `ID: ${server.serverId} | الحالة: ${server.status}`,
        value: `${server.serverId}`,
      };
    });

    const embed = new MessageEmbed()
      .setTitle('➕ إضافة إلى القائمة البيضاء')
      .setDescription(`**المستخدم:** ${user}\n**نوع السماح:** ${type === 'both' ? 'سيلف و ميكر' : type === 'self' ? 'سيلف فقط' : 'ميكر فقط'}\n**المدة:** ${duration ? `${duration} يوم` : 'دائم'}\n**السبب:** ${reason}\n\n📋 اختر السيرفر لإضافته:`)
      .setColor('GREEN')
      .setThumbnail(user.displayAvatarURL({ dynamic: true }))
      .setTimestamp();

    const selectMenu = new MessageActionRow().addComponents(
      new MessageSelectMenu()
        .setCustomId('whitelist-add-select')
        .setPlaceholder('اختر السيرفر')
        .addOptions(selectOptions.slice(0, 25))
    );

    return interaction.editReply({ 
      embeds: [embed], 
      components: [selectMenu] 
    });
  },

  async handleAddSelect(client, interaction) {
    await interaction.deferUpdate();

    const serverId = parseInt(interaction.values[0]);
    const data = client.tempWhitelistData?.get(interaction.user.id);

    if (!data) {
      return interaction.followUp({ 
        content: '❌ انتهت صلاحية البيانات! يرجى إعادة المحاولة.',
        ephemeral: true
      });
    }

    try {
      const server = await Server.findOne({ serverId });
      if (!server) {
        return interaction.followUp({ 
          content: '❌ السيرفر غير موجود!',
          ephemeral: true
        });
      }

      // التحقق من عدم وجوده في القائمة
      const existing = await Whitelist.findOne({ serverId });
      if (existing) {
        return interaction.followUp({ 
          content: '❌ هذا السيرفر موجود بالفعل في القائمة البيضاء! استخدم remove أولاً.',
          ephemeral: true
        });
      }

      // حساب تاريخ الانتهاء
      let expiresAt = null;
      if (data.duration && data.duration > 0) {
        expiresAt = new Date(Date.now() + data.duration * 24 * 60 * 60 * 1000);
      }

      // إضافة إلى القائمة
      const whitelist = new Whitelist({
        serverId,
        serverName: server.name,
        ownerId: server.ownerId,
        allowedTypes: [data.type],
        expiresAt,
        addedBy: interaction.user.id,
        reason: data.reason
      });

      await whitelist.save();

      const embed = new MessageEmbed()
        .setTitle('✅ تمت الإضافة بنجاح')
        .setDescription(`تم إضافة السيرفر إلى القائمة البيضاء`)
        .setColor('GREEN')
        .addFields(
          { name: '🖥️ اسم السيرفر', value: `\`${server.name}\``, inline: true },
          { name: '🆔 ID', value: `\`${serverId}\``, inline: true },
          { name: '👤 المالك', value: `<@${server.ownerId}>`, inline: true },
          { name: '✅ نوع السماح', value: data.type === 'both' ? 'سيلف و ميكر' : data.type === 'self' ? 'سيلف فقط' : 'ميكر فقط', inline: true },
          { name: '⏰ المدة', value: expiresAt ? `حتى <t:${Math.floor(expiresAt.getTime() / 1000)}:R>` : 'دائم', inline: true },
          { name: '📝 السبب', value: data.reason, inline: false }
        )
        .setTimestamp();

      // إرسال لوج في روم التقارير
      const config = require('../../config.json');
      try {
        const reportChannel = await client.channels.fetch(config.reportChannelId);
        if (reportChannel) {
          await reportChannel.send({ embeds: [embed] });
        }
      } catch (e) {
        console.error('خطأ في إرسال اللوج:', e);
      }

      // حذف البيانات المؤقتة
      client.tempWhitelistData.delete(interaction.user.id);

      await interaction.editReply({ 
        embeds: [embed],
        components: []
      });

    } catch (error) {
      console.error('خطأ في handleAddSelect:', error);
      await interaction.followUp({ 
        content: `❌ حدث خطأ: ${error.message}`,
        ephemeral: true
      });
    }
  },

  async handleRemove(client, interaction) {
    await interaction.deferReply({ ephemeral: true });

    const user = interaction.options.getUser('user');

    // البحث عن سيرفرات المستخدم في القائمة البيضاء
    const whitelists = await Whitelist.find({ ownerId: user.id });

    if (!whitelists || whitelists.length === 0) {
      return interaction.editReply({ 
        content: `❌ المستخدم ${user} ليس لديه سيرفرات في القائمة البيضاء!` 
      });
    }

    // إنشاء Select Menu
    const selectOptions = whitelists.map((wl) => {
      const typeText = wl.allowedTypes.includes('both') ? 'سيلف و ميكر' : 
                       wl.allowedTypes.includes('self') ? 'سيلف فقط' : 'ميكر فقط';
      
      return {
        label: `${wl.serverName}`,
        description: `ID: ${wl.serverId} | النوع: ${typeText}`,
        value: `${wl.serverId}`,
      };
    });

    const embed = new MessageEmbed()
      .setTitle('➖ إزالة من القائمة البيضاء')
      .setDescription(`**المستخدم:** ${user}\n**عدد السيرفرات:** ${whitelists.length}\n\n📋 اختر السيرفر لإزالته:`)
      .setColor('ORANGE')
      .setThumbnail(user.displayAvatarURL({ dynamic: true }))
      .setTimestamp();

    const selectMenu = new MessageActionRow().addComponents(
      new MessageSelectMenu()
        .setCustomId('whitelist-remove-select')
        .setPlaceholder('اختر السيرفر')
        .addOptions(selectOptions.slice(0, 25))
    );

    return interaction.editReply({ 
      embeds: [embed], 
      components: [selectMenu] 
    });
  },

  async handleRemoveSelect(client, interaction) {
    await interaction.deferUpdate();

    const serverId = parseInt(interaction.values[0]);

    try {
      const whitelist = await Whitelist.findOne({ serverId });
      if (!whitelist) {
        return interaction.followUp({ 
          content: '❌ هذا السيرفر ليس في القائمة البيضاء!',
          ephemeral: true
        });
      }

      await Whitelist.deleteOne({ serverId });

      const embed = new MessageEmbed()
        .setTitle('✅ تمت الإزالة بنجاح')
        .setDescription(`تم إزالة السيرفر من القائمة البيضاء`)
        .setColor('ORANGE')
        .addFields(
          { name: '🖥️ اسم السيرفر', value: `\`${whitelist.serverName}\``, inline: true },
          { name: '🆔 ID', value: `\`${serverId}\``, inline: true },
          { name: '👤 المالك', value: `<@${whitelist.ownerId}>`, inline: true }
        )
        .setTimestamp();

      await interaction.editReply({ 
        embeds: [embed],
        components: []
      });

    } catch (error) {
      console.error('خطأ في handleRemoveSelect:', error);
      await interaction.followUp({ 
        content: `❌ حدث خطأ: ${error.message}`,
        ephemeral: true
      });
    }
  },

  async handleList(client, interaction) {
    await interaction.deferReply({ ephemeral: true });

    const whitelists = await Whitelist.find({});

    if (whitelists.length === 0) {
      return interaction.editReply({ 
        content: '📝 لا توجد سيرفرات في القائمة البيضاء.' 
      });
    }

    const embed = new MessageEmbed()
      .setTitle('📝 قائمة السيرفرات المسموحة')
      .setDescription(`إجمالي السيرفرات: ${whitelists.length}`)
      .setColor('BLUE')
      .setTimestamp();

    for (const wl of whitelists.slice(0, 25)) {
      const typeText = wl.allowedTypes.includes('both') ? 'سيلف و ميكر' : 
                       wl.allowedTypes.includes('self') ? 'سيلف فقط' : 'ميكر فقط';
      const expiryText = wl.expiresAt ? `<t:${Math.floor(wl.expiresAt.getTime() / 1000)}:R>` : 'دائم';
      
      embed.addFields({
        name: `🖥️ ${wl.serverName} (ID: ${wl.serverId})`,
        value: `**المالك:** <@${wl.ownerId}>\n**النوع:** ${typeText}\n**الصلاحية:** ${expiryText}`,
        inline: true
      });
    }

    if (whitelists.length > 25) {
      embed.setFooter({ text: `عرض 25 من ${whitelists.length} سيرفر` });
    }

    await interaction.editReply({ embeds: [embed] });
  },

  async handleCheck(client, interaction) {
    await interaction.deferReply({ ephemeral: true });

    const user = interaction.options.getUser('user');

    // البحث عن سيرفرات المستخدم في القائمة البيضاء
    const whitelists = await Whitelist.find({ ownerId: user.id });

    if (!whitelists || whitelists.length === 0) {
      return interaction.editReply({ 
        content: `❌ المستخدم ${user} ليس لديه سيرفرات في القائمة البيضاء!` 
      });
    }

    // إنشاء Select Menu
    const selectOptions = whitelists.map((wl) => {
      const typeText = wl.allowedTypes.includes('both') ? 'سيلف و ميكر' : 
                       wl.allowedTypes.includes('self') ? 'سيلف فقط' : 'ميكر فقط';
      
      return {
        label: `${wl.serverName}`,
        description: `ID: ${wl.serverId} | النوع: ${typeText}`,
        value: `${wl.serverId}`,
      };
    });

    const embed = new MessageEmbed()
      .setTitle('🔍 فحص القائمة البيضاء')
      .setDescription(`**المستخدم:** ${user}\n**عدد السيرفرات:** ${whitelists.length}\n\n📋 اختر السيرفر لعرض تفاصيله:`)
      .setColor('BLUE')
      .setThumbnail(user.displayAvatarURL({ dynamic: true }))
      .setTimestamp();

    const selectMenu = new MessageActionRow().addComponents(
      new MessageSelectMenu()
        .setCustomId('whitelist-check-select')
        .setPlaceholder('اختر السيرفر')
        .addOptions(selectOptions.slice(0, 25))
    );

    return interaction.editReply({ 
      embeds: [embed], 
      components: [selectMenu] 
    });
  },

  async handleCheckSelect(client, interaction) {
    await interaction.deferUpdate();

    const serverId = parseInt(interaction.values[0]);

    try {
      const whitelist = await Whitelist.findOne({ serverId });

      if (!whitelist) {
        return interaction.followUp({ 
          content: `❌ السيرفر غير موجود في القائمة البيضاء!`,
          ephemeral: true
        });
      }

      // التحقق من صلاحية السماح
      const isExpired = whitelist.expiresAt && whitelist.expiresAt < new Date();

      const embed = new MessageEmbed()
        .setTitle(isExpired ? '⚠️ سماح منتهي' : '✅ سماح نشط')
        .setDescription(`معلومات السيرفر في القائمة البيضاء`)
        .setColor(isExpired ? 'ORANGE' : 'GREEN')
        .addFields(
          { name: '🖥️ اسم السيرفر', value: `\`${whitelist.serverName}\``, inline: true },
          { name: '🆔 ID', value: `\`${serverId}\``, inline: true },
          { name: '👤 المالك', value: `<@${whitelist.ownerId}>`, inline: true },
          { name: '✅ نوع السماح', value: whitelist.allowedTypes.includes('both') ? 'سيلف و ميكر' : whitelist.allowedTypes.includes('self') ? 'سيلف فقط' : 'ميكر فقط', inline: true },
          { name: '⏰ الصلاحية', value: whitelist.expiresAt ? `<t:${Math.floor(whitelist.expiresAt.getTime() / 1000)}:R>` : 'دائم', inline: true },
          { name: '📝 السبب', value: whitelist.reason, inline: false },
          { name: '👤 أضافه', value: `<@${whitelist.addedBy}>`, inline: true },
          { name: '📅 تاريخ الإضافة', value: `<t:${Math.floor(whitelist.addedAt.getTime() / 1000)}:F>`, inline: true }
        )
        .setTimestamp();

      if (isExpired) {
        embed.addFields({
          name: '⚠️ تنبيه',
          value: 'السماح انتهى! سيتم حذفه في الفحص القادم.',
          inline: false
        });
      }

      await interaction.editReply({ 
        embeds: [embed],
        components: []
      });

    } catch (error) {
      console.error('خطأ في handleCheckSelect:', error);
      await interaction.followUp({ 
        content: `❌ حدث خطأ: ${error.message}`,
        ephemeral: true
      });
    }
  }
};