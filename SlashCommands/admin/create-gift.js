const Gift = require('../../schema/giftSchema');
const Plan = require('../../schema/planSchema');
const { v4: uuidv4 } = require('uuid');
const { MessageEmbed, MessageActionRow, MessageSelectMenu } = require('discord.js');

module.exports = {
  name: 'create-gift',
  description: 'إنشاء هدية (gift) باقة',
  options: [
    { name: 'plan-id', description: 'رقم الباقة', type: 3, required: true },
    {
      name: 'duration',
      description: 'المدة',
      type: 3,
      required: true,
      choices: [
        { name: 'أسبوعي', value: 'weekly' },
        { name: 'شهري', value: 'monthly' },
      ],
    },
  ],
  run: async (client, interaction) => {
    if (!interaction.member.permissions.has('ADMINISTRATOR')) {
      return interaction.reply({ content: '❌ تحتاج صلاحية الأدمن', ephemeral: true });
    }

    const planId = interaction.options.getString('plan-id');
    const durationType = interaction.options.getString('duration');

    const plan = await Plan.findOne({ planId });
    if (!plan) {
      return interaction.reply({ content: '❌ الباقة غير موجودة!', ephemeral: true });
    }

    const code = `GIFT-${uuidv4().slice(0, 8).toUpperCase()}`;

    const gift = new Gift({
      guildId: interaction.guild.id,
      code: code,
      planId: planId,
      durationType: durationType,
      createdBy: interaction.user.id,
    });

    await gift.save();

    const embed = new MessageEmbed()
      .setTitle('🎁 تم إنشاء الهدية')
      .setColor('GREEN')
      .addFields(
        { name: 'الكود', value: `\`${code}\``, inline: false },
        { name: 'الباقة', value: plan.name, inline: true },
        { name: 'المدة', value: durationType === 'weekly' ? 'أسبوعي' : 'شهري', inline: true }
      );

    return interaction.reply({ embeds: [embed], ephemeral: true });
  },
};