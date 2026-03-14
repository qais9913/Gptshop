const Coupon = require('../../schema/couponSchema');
const { v4: uuidv4 } = require('uuid');
const { MessageEmbed } = require('discord.js');

module.exports = {
  name: 'add-coupon',
  description: 'إضافة كوبون خصم',
  options: [
    { name: 'discount', description: 'نسبة الخصم (1-100)', type: 4, required: true },
    { name: 'duration', description: 'مدة الكوبون بالدقائق', type: 4, required: true },
    { name: 'max-uses', description: 'عدد الاستخدامات (اختياري)', type: 4, required: false },
  ],
  run: async (client, interaction) => {
    if (!interaction.member.permissions.has('ADMINISTRATOR')) {
      return interaction.reply({ content: '❌ تحتاج صلاحية الأدمن', ephemeral: true });
    }

    const discount = interaction.options.getInteger('discount');
    const duration = interaction.options.getInteger('duration');
    const maxUses = interaction.options.getInteger('max-uses');

    if (discount < 1 || discount > 100) {
      return interaction.reply({ content: '❌ نسبة الخصم يجب أن تكون بين 1 و 100', ephemeral: true });
    }

    const code = `SAVE${discount}-${uuidv4().slice(0, 6).toUpperCase()}`;
    const expiresAt = new Date(Date.now() + duration * 60 * 1000);

    const coupon = new Coupon({
      guildId: interaction.guild.id,
      code: code,
      discount: discount,
      expiresAt: expiresAt,
      maxUses: maxUses,
    });

    await coupon.save();

    const embed = new MessageEmbed()
      .setTitle('✅ تم إنشاء الكوبون')
      .setColor('GREEN')
      .addFields(
        { name: 'الكود', value: `\`${code}\``, inline: false },
        { name: 'الخصم', value: `${discount}%`, inline: true },
        { name: 'ينتهي بعد', value: `${duration} دقيقة`, inline: true },
        { name: 'عدد الاستخدامات', value: maxUses ? `${maxUses}` : 'غير محدود', inline: true }
      );

    return interaction.reply({ embeds: [embed], ephemeral: true });
  },
};