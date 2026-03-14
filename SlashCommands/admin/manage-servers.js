const Server = require('../../schema/create-server');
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

module.exports = {
  name: 'manage-servers',
  description: 'إدارة سيرفرات مستخدم محدد (حذف/تعطيل/تفعيل)',
  options: [
    {
      name: 'user',
      description: 'منشن المستخدم',
      type: 6, // USER type
      required: true,
    },
    {
      name: 'action',
      description: 'الإجراء المطلوب',
      type: 3,
      required: true,
      choices: [
        { name: '🗑️ حذف سيرفر', value: 'delete' },
        { name: '⏸️ تعطيل سيرفر', value: 'suspend' },
        { name: '▶️ تفعيل سيرفر', value: 'unsuspend' },
      ],
    },
  ],
  run: async (client, interaction) => {
    if (!interaction.member.permissions.has('ADMINISTRATOR')) {
      return interaction.reply({ content: '❌ تحتاج صلاحية الأدمن', ephemeral: true });
    }

    await interaction.deferReply({ ephemeral: true });

    const targetUser = interaction.options.getUser('user');
    const action = interaction.options.getString('action');

    // البحث عن سيرفرات المستخدم
    const servers = await Server.find({ ownerId: targetUser.id });

    if (!servers || servers.length === 0) {
      return interaction.editReply({ 
        content: `❌ المستخدم ${targetUser} ليس لديه أي سيرفرات!` 
      });
    }

    // تحديد الأيقونة حسب الإجراء
    let actionEmoji = '';
    let actionText = '';
    let actionColor = 'BLUE';
    
    if (action === 'delete') {
      actionEmoji = '🗑️';
      actionText = 'حذف';
      actionColor = 'RED';
    } else if (action === 'suspend') {
      actionEmoji = '⏸️';
      actionText = 'تعطيل';
      actionColor = 'ORANGE';
    } else if (action === 'unsuspend') {
      actionEmoji = '▶️';
      actionText = 'تفعيل';
      actionColor = 'GREEN';
    }

    // إنشاء Embed يعرض سيرفرات المستخدم
    const embed = new MessageEmbed()
      .setTitle(`${actionEmoji} ${actionText} سيرفر - ${targetUser.username}`)
      .setDescription(`**المستخدم:** ${targetUser}\n**عدد السيرفرات:** ${servers.length}\n\n📋 **قائمة السيرفرات:**`)
      .setColor(actionColor)
      .setThumbnail(targetUser.displayAvatarURL({ dynamic: true }))
      .setTimestamp();

    // إضافة معلومات السيرفرات في الـ Embed
    servers.forEach((server, index) => {
      const daysLeft = Math.ceil((server.expiresAt - new Date()) / (1000 * 60 * 60 * 24));
      const statusEmoji = server.status === 'active' ? '🟢' : server.status === 'suspended' ? '🔴' : '⚪';
      
      embed.addFields({
        name: `${index + 1}. ${statusEmoji} ${server.name}`,
        value: `**الحالة:** ${server.status}\n**الأيام المتبقية:** ${daysLeft > 0 ? daysLeft : 0} يوم\n**ID:** \`${server.serverId}\``,
        inline: true
      });
    });

    // إنشاء Select Menu لاختيار السيرفر
    const selectOptions = servers.map((server) => {
      const daysLeft = Math.ceil((server.expiresAt - new Date()) / (1000 * 60 * 60 * 24));
      const statusEmoji = server.status === 'active' ? '🟢' : server.status === 'suspended' ? '🔴' : '⚪';
      
      return {
        label: `${statusEmoji} ${server.name}`,
        description: `الحالة: ${server.status} | الأيام: ${daysLeft > 0 ? daysLeft : 0} | ID: ${server.serverId}`,
        value: `${action}-${server.serverId}-${targetUser.id}`,
      };
    });

    const selectMenu = new MessageActionRow().addComponents(
      new MessageSelectMenu()
        .setCustomId(`admin-manage-server-${action}`)
        .setPlaceholder(`اختر السيرفر لـ ${actionText}`)
        .addOptions(selectOptions.slice(0, 25)) // Discord limit
    );

    return interaction.editReply({ 
      embeds: [embed], 
      components: [selectMenu] 
    });
  },
};
