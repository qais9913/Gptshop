const Egg = require('../../schema/eggSchema');
const config = require('../../config.json');
const axios = require('axios');

module.exports = {
  name: 'add-egg',
  description: 'إضافة Egg جديد من Pterodactyl',
  options: [
    { name: 'egg_id', description: 'رقم الـ Egg من Pterodactyl', type: 4, required: true },
    { name: 'nest_id', description: 'رقم الـ Nest', type: 4, required: true },
    { name: 'display_name', description: 'اسم عرض الـ Egg (اختياري)', type: 3, required: false }
  ],
  run: async (client, interaction) => {
    if (!interaction.member.permissions.has('ADMINISTRATOR')) {
      return interaction.reply({ content: '❌ تحتاج صلاحية الأدمن', ephemeral: true });
    }

    await interaction.deferReply({ ephemeral: true });

    const eggId = interaction.options.getInteger('egg_id');
    const nestId = interaction.options.getInteger('nest_id');
    const displayName = interaction.options.getString('display_name');

    try {
      // التحقق من وجود الـ Egg في Pterodactyl
      const response = await axios.get(
        `${config.pterodactyl.url}/api/application/nests/${nestId}/eggs/${eggId}?include=variables`,
        {
          headers: {
            Authorization: `Bearer ${config.pterodactyl.apiKey}`,
            Accept: 'application/json'
          }
        }
      );

      const eggData = response.data.attributes;

      // التحقق من عدم وجود الـ Egg مسبقاً
      const existingEgg = await Egg.findOne({ guildId: interaction.guild.id, eggId, nestId });
      if (existingEgg) {
        return interaction.editReply({ content: '⚠️ هذا الـ Egg موجود مسبقاً!' });
      }

      // جمع environment variables
      const environment = {};
      if (response.data.attributes.relationships?.variables?.data) {
        for (const variable of response.data.attributes.relationships.variables.data) {
          environment[variable.attributes.env_variable] = variable.attributes.default_value;
        }
      }

      // إنشاء Egg جديد
      const newEgg = new Egg({
        guildId: interaction.guild.id,
        eggId,
        nestId,
        displayName: displayName || eggData.name,
        dockerImage: eggData.docker_image,
        startup: eggData.startup,
        environment
      });

      await newEgg.save();

      const embed = {
        title: '✅ تم إضافة الـ Egg',
        fields: [
          { name: 'الاسم', value: newEgg.displayName, inline: true },
          { name: 'Egg ID', value: `${eggId}`, inline: true },
          { name: 'Nest ID', value: `${nestId}`, inline: true },
          { name: 'Docker Image', value: eggData.docker_image },
          { name: 'Startup Command', value: `\`${eggData.startup.substring(0, 100)}...\`` }
        ],
        color: 0x00ff00
      };

      return interaction.editReply({ embeds: [embed] });
    } catch (error) {
      console.error(error);
      if (error.response?.status === 404) {
        return interaction.editReply({ content: `❌ الـ Egg رقم ${eggId} غير موجود في الـ Nest رقم ${nestId}` });
      }
      return interaction.editReply({ content: `❌ خطأ: ${error.message}` });
    }
  }
};
