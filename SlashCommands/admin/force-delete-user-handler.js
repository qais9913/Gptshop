// معالج حذف المستخدم مع سيرفراته
const UserAccount = require('../../schema/userAccountSchema');
const Server = require('../../schema/create-server');
const { MessageEmbed } = require('discord.js');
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
  handleForceDelete: async (client, interaction, userId) => {
    await interaction.deferUpdate();
    
    try {
      const user = await client.users.fetch(userId);
      const account = await UserAccount.findOne({ discordUserId: userId });
      
      if (!account) {
        return interaction.editReply({ 
          content: '❌ الحساب غير موجود في قاعدة البيانات',
          components: []
        });
      }
      
      // جلب جميع السيرفرات
      const userServers = await Server.find({ ownerId: userId });
      
      let deletedServers = 0;
      let failedServers = 0;
      
      const progressEmbed = new MessageEmbed()
        .setTitle('⏳ جاري الحذف...')
        .setDescription(`جاري حذف ${userServers.length} سيرفر...`)
        .setColor('BLUE');
      
      await interaction.editReply({ embeds: [progressEmbed], components: [] });
      
      // حذف جميع السيرفرات
      for (const server of userServers) {
        try {
          await pterodactyl.delete(`/api/application/servers/${server.serverId}`);
          await Server.deleteOne({ serverId: server.serverId });
          deletedServers++;
        } catch (error) {
          console.error(`فشل حذف السيرفر ${server.serverId}:`, error.message);
          failedServers++;
          // حذف من DB حتى لو فشل من Pterodactyl
          await Server.deleteOne({ serverId: server.serverId });
        }
      }
      
      // حذف المستخدم من Pterodactyl
      try {
        await pterodactyl.delete(`/api/application/users/${account.pterodactylUserId}`);
      } catch (error) {
        console.log('خطأ في حذف المستخدم من Pterodactyl:', error.message);
      }
      
      // حذف الحساب من DB
      await UserAccount.deleteOne({ discordUserId: userId });
      
      // إرسال رسالة للمستخدم
      try {
        await user.send('❌ تم حذف حسابك وجميع سيرفراتك من قبل الإدارة.');
      } catch (e) {}
      
      // النتيجة
      const resultEmbed = new MessageEmbed()
        .setTitle('✅ اكتمل الحذف')
        .setDescription(`تم حذف حساب **${user.username}** وجميع سيرفراته`)
        .addFields(
          { name: '✅ سيرفرات محذوفة', value: `${deletedServers}`, inline: true },
          { name: '❌ فشل الحذف', value: `${failedServers}`, inline: true },
          { name: '📊 الإجمالي', value: `${userServers.length}`, inline: true }
        )
        .setColor('GREEN')
        .setTimestamp();
      
      await interaction.editReply({ embeds: [resultEmbed], components: [] });
      
    } catch (error) {
      console.error('خطأ في handleForceDelete:', error);
      await interaction.editReply({
        content: `❌ حدث خطأ: ${error.message}`,
        embeds: [],
        components: []
      });
    }
  },
  
  handleCancel: async (interaction) => {
    await interaction.update({
      content: '❌ تم إلغاء عملية الحذف',
      embeds: [],
      components: []
    });
  }
};
