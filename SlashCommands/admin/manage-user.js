const UserAccount = require('../../schema/userAccountSchema');
const { MessageEmbed, MessageActionRow, MessageButton } = require('discord.js');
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
  name: 'manage-user',
  description: 'إدارة حساب مستخدم',
  options: [
    { name: 'user', description: 'المستخدم', type: 6, required: true },
    {
      name: 'action',
      description: 'الإجراء',
      type: 3,
      required: true,
      choices: [
        { name: 'عرض المعلومات', value: 'info' },
        { name: 'حذف الحساب', value: 'delete' },
        { name: 'تغيير كلمة المرور', value: 'change-password' },
        { name: 'تغيير الإيميل', value: 'change-email' },
      ],
    },
    { name: 'value', description: 'القيمة الجديدة (للتغيير)', type: 3, required: false },
  ],
  run: async (client, interaction) => {
    if (!interaction.member.permissions.has('ADMINISTRATOR')) {
      return interaction.reply({ content: '❌ تحتاج صلاحية الأدمن', ephemeral: true });
    }

    await interaction.deferReply({ ephemeral: true });

    const user = interaction.options.getUser('user');
    const action = interaction.options.getString('action');
    const value = interaction.options.getString('value');

    const account = await UserAccount.findOne({ discordUserId: user.id });
    if (!account) {
      return interaction.editReply({ content: '❌ المستخدم ليس لديه حساب!' });
    }

    try {
      if (action === 'info') {
        const userResponse = await pterodactyl.get(`/api/application/users/${account.pterodactylUserId}`);
        const userData = userResponse.data.attributes;

        const embed = new MessageEmbed()
          .setTitle(`📋 معلومات حساب ${user.username}`)
          .setColor('BLUE')
          .addFields(
            { name: '👤 اسم المستخدم', value: `\`${userData.username}\``, inline: true },
            { name: '📧 البريد الإلكتروني', value: `\`${userData.email}\``, inline: true },
            { name: '🆔 Pterodactyl ID', value: `\`${userData.id}\``, inline: true },
            { name: '🔗 Discord ID', value: `\`${user.id}\``, inline: true }
          );

        return interaction.editReply({ embeds: [embed] });
      } else if (action === 'delete') {
        // التحقق من السيرفرات
        const Server = require('../../schema/create-server');
        const userServers = await Server.find({ ownerId: user.id });
        
        if (userServers.length > 0) {
          const embed = new MessageEmbed()
            .setTitle('⚠️ لا يمكن حذف الحساب')
            .setDescription(`لدى المستخدم **${userServers.length}** سيرفر نشط\n\n**يجب حذف أو نقل السيرفرات أولاً:**`)
            .setColor('ORANGE')
            .addFields(
              userServers.slice(0, 10).map(server => ({
                name: `🖥️ ${server.name || server.serverName || 'سيرفر'}`,
                value: `ID: \`${server.serverId}\` | الحالة: ${server.status}`,
                inline: false
              }))
            );
          
          if (userServers.length > 10) {
            embed.setFooter({ text: `وعدد ${userServers.length - 10} سيرفر آخر...` });
          }
          
          const deleteButtons = new MessageActionRow().addComponents(
            new MessageButton()
              .setCustomId(`force-delete-user-${user.id}`)
              .setLabel('🗑️ حذف الكل (السيرفرات + الحساب)')
              .setStyle('DANGER'),
            new MessageButton()
              .setCustomId(`cancel-delete-user`)
              .setLabel('❌ إلغاء')
              .setStyle('SECONDARY')
          );
          
          return interaction.editReply({ embeds: [embed], components: [deleteButtons] });
        }
        
        // إذا لم يكن لديه سيرفرات، احذف مباشرة
        try {
          await pterodactyl.delete(`/api/application/users/${account.pterodactylUserId}`);
        } catch (pterError) {
          console.log('خطأ في حذف المستخدم من Pterodactyl:', pterError.message);
        }
        
        await UserAccount.deleteOne({ discordUserId: user.id });

        try {
          await user.send('❌ تم حذف حسابك من قبل الإدارة.');
        } catch (e) {}

        return interaction.editReply({ content: `✅ تم حذف حساب ${user.username}` });
      } else if (action === 'change-password') {
        if (!value) {
          return interaction.editReply({ content: '❌ يرجى إدخال كلمة المرور الجديدة في حقل value' });
        }

        if (value.length < 8) {
          return interaction.editReply({ content: '❌ كلمة المرور يجب أن تكون 8 أحرف على الأقل' });
        }

        await pterodactyl.patch(`/api/application/users/${account.pterodactylUserId}`, {
          password: value,
        });

        try {
          await user.send(`🔑 تم تغيير كلمة مرورك من قبل الإدارة\nكلمة المرور الجديدة: \`${value}\``);
        } catch (e) {}

        return interaction.editReply({ content: `✅ تم تغيير كلمة مرور ${user.username}` });
      } else if (action === 'change-email') {
        if (!value) {
          return interaction.editReply({ content: '❌ يرجى إدخال الإيميل الجديد في حقل value' });
        }

        await pterodactyl.patch(`/api/application/users/${account.pterodactylUserId}`, {
          email: value,
        });

        account.email = value;
        await account.save();

        try {
          await user.send(`📧 تم تغيير إيميلك من قبل الإدارة\nالإيميل الجديد: \`${value}\``);
        } catch (e) {}

        return interaction.editReply({ content: `✅ تم تغيير إيميل ${user.username}` });
      }
    } catch (error) {
      console.error('Error managing user:', error);
      return interaction.editReply({ content: `❌ حدث خطأ: ${error.message}` });
    }
  },
};