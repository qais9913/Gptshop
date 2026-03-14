const Egg = require('../../schema/eggSchema');

module.exports = {
  name: 'set-egg-env',
  description: 'تعديل environment variable لـ Egg',
  options: [
    { name: 'egg_id', description: 'رقم الـ Egg', type: 4, required: true },
    { name: 'variable_name', description: 'اسم المتغير (مثل: MINECRAFT_VERSION)', type: 3, required: true },
    { name: 'value', description: 'القيمة الجديدة', type: 3, required: true }
  ],
  run: async (client, interaction) => {
    if (!interaction.member.permissions.has('ADMINISTRATOR')) {
      return interaction.reply({ content: '❌ تحتاج صلاحية الأدمن', ephemeral: true });
    }

    const eggId = interaction.options.getInteger('egg_id');
    const variableName = interaction.options.getString('variable_name');
    const value = interaction.options.getString('value');

    try {
      const egg = await Egg.findOne({ guildId: interaction.guild.id, eggId });
      
      if (!egg) {
        return interaction.reply({ content: `⚠️ الـ Egg رقم ${eggId} غير موجود`, ephemeral: true });
      }

      // تحديث المتغير
      if (!egg.environment) {
        egg.environment = new Map();
      }
      egg.environment.set(variableName, value);
      await egg.save();

      return interaction.reply({ 
        content: `✅ تم تحديث **${variableName}** في الـ Egg **${egg.displayName}** إلى: \`${value}\``, 
        ephemeral: true 
      });
    } catch (error) {
      console.error(error);
      return interaction.reply({ content: `❌ خطأ: ${error.message}`, ephemeral: true });
    }
  }
};
