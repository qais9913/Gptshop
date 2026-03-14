const Egg = require('../../schema/eggSchema');

module.exports = {
  name: 'delete-egg',
  description: 'حذف Egg من القائمة',
  options: [
    { name: 'egg_id', description: 'رقم الـ Egg المراد حذفه', type: 4, required: true }
  ],
  run: async (client, interaction) => {
    if (!interaction.member.permissions.has('ADMINISTRATOR')) {
      return interaction.reply({ content: '❌ تحتاج صلاحية الأدمن', ephemeral: true });
    }

    const eggId = interaction.options.getInteger('egg_id');

    try {
      const egg = await Egg.findOneAndDelete({ guildId: interaction.guild.id, eggId });
      
      if (!egg) {
        return interaction.reply({ content: `⚠️ الـ Egg رقم ${eggId} غير موجود`, ephemeral: true });
      }

      return interaction.reply({ 
        content: `✅ تم حذف الـ Egg: **${egg.displayName}** (ID: ${eggId})`, 
        ephemeral: true 
      });
    } catch (error) {
      console.error(error);
      return interaction.reply({ content: `❌ خطأ: ${error.message}`, ephemeral: true });
    }
  }
};
