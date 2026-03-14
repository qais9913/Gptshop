const { SlashCommandBuilder } = require('@discordjs/builders');
const { MessageEmbed } = require('discord.js');
const SuspendedServer = require('../../schema/suspendedServerSchema');

module.exports = {
  name: 'suspended-list',
  description: 'عرض قائمة السيرفرات الموقوفة',
  permissions: ['ADMINISTRATOR'],
  data: new SlashCommandBuilder()
    .setName('suspended-list')
    .setDescription('عرض قائمة السيرفرات الموقوفة بسبب سيلف/ميكر'),
  
  async run(client, interaction) {
    if (!interaction.member.permissions.has('ADMINISTRATOR')) {
      return interaction.reply({ 
        content: '❌ هذا الأمر للأدمن فقط!', 
        ephemeral: true 
      });
    }

    await interaction.deferReply({ ephemeral: true });

    try {
      const suspendedServers = await SuspendedServer.find({});

      if (suspendedServers.length === 0) {
        return interaction.editReply({ 
          content: '✅ لا توجد سيرفرات موقوفة حالياً.' 
        });
      }

      const embed = new MessageEmbed()
        .setTitle('⏸️ قائمة السيرفرات الموقوفة')
        .setDescription(`إجمالي السيرفرات الموقوفة: ${suspendedServers.length}`)
        .setColor('ORANGE')
        .setTimestamp();

      for (const sus of suspendedServers.slice(0, 25)) {
        const typeEmoji = sus.violationType === 'self' ? '🤖' : '💣';
        const typeText = sus.violationType === 'self' ? 'سيلف بوت' : 'ميكر/نيوكر';
        const canRestore = sus.canRestore ? '✅ نعم' : '❌ لا';
        
        embed.addFields({
          name: `${typeEmoji} ${sus.serverName} (ID: ${sus.serverId})`,
          value: `**المالك:** <@${sus.ownerId}>\n**النوع:** ${typeText}\n**المخالفات:** ${sus.violations.length}\n**يمكن استعادته:** ${canRestore}\n**تاريخ الإيقاف:** <t:${Math.floor(sus.suspendedAt.getTime() / 1000)}:R>`,
          inline: true
        });
      }

      if (suspendedServers.length > 25) {
        embed.setFooter({ text: `عرض 25 من ${suspendedServers.length} سيرفر موقوف` });
      } else {
        embed.setFooter({ text: 'استخدم /restore-server لاستعادة سيرفر' });
      }

      await interaction.editReply({ embeds: [embed] });

    } catch (error) {
      console.error('خطأ في أمر suspended-list:', error);
      await interaction.editReply({ 
        content: `❌ حدث خطأ: ${error.message}` 
      });
    }
  }
};
