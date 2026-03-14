const { MessageEmbed, MessageActionRow, MessageButton } = require('discord.js');

module.exports = {
  name: 'sendpanel',
  description: 'إرسال بانل الشراء',
  options: [
    { name: 'channel', description: 'القناة', type: 7, required: false },
    { name: 'image', description: 'رابط الصورة', type: 3, required: false },
    { name: 'description', description: 'الوصف', type: 3, required: false },
  ],
  run: async (client, interaction) => {
    if (!interaction.member.permissions.has('ADMINISTRATOR')) {
      return interaction.reply({ content: '❌ تحتاج صلاحية الأدمن', ephemeral: true });
    }

    const channel = interaction.options.getChannel('channel') || interaction.channel;
    const image = interaction.options.getString('image');
    const description = interaction.options.getString('description') || 'اضغط على زر الشراء للبدء!';

    const embed = new MessageEmbed()
      .setTitle('🛒 شراء الباقات')
      .setDescription(description)
      .setColor('GOLD');

    if (image) {
      embed.setImage(image);
    }

    const button = new MessageActionRow().addComponents(
      new MessageButton()
        .setCustomId('open-purchase-ticket')
        .setLabel('شراء')
        .setEmoji('💰')
        .setStyle('SUCCESS')
    );

    await channel.send({ embeds: [embed], components: [button] });
    return interaction.reply({ content: '✅ تم إرسال البانل!', ephemeral: true });
  },
};