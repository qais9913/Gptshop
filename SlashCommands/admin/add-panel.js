const Panel = require("../../schema/panelSchema");
const Egg = require("../../schema/eggSchema");
const config = require("../../config.json");
const axios = require("axios");
const { v4: uuidv4 } = require("uuid");

module.exports = {
  name: "add-panel",
  description: "إضافة بانل لـ Egg معين",
  options: [
    { name: "name", description: "اسم البانل", type: 3, required: true },
    { name: "price", description: "السعر", type: 10, required: true },
    { name: "egg_id", description: "رقم الـ Egg (من /show-eggs)", type: 4, required: true },
    { name: "memory", description: "الذاكرة (MB)", type: 4, required: true },
    { name: "disk", description: "المساحة (MB)", type: 4, required: true },
    { name: "cpu", description: "المعالج (%)", type: 4, required: true },
    { name: "duration", description: "المدة بالأيام (افتراضي 30)", type: 4, required: false },
    { name: "description", description: "وصف البانل", type: 3, required: false },
    { name: "node_id", description: "رقم الـ Node (افتراضي 1)", type: 4, required: false },
    { name: "backups", description: "عدد النسخ الاحتياطية (افتراضي 2)", type: 4, required: false },
  ],
  run: async (client, interaction) => {
    if (!interaction.member.permissions.has("ADMINISTRATOR")) {
      return interaction.reply({ content: "❌ تحتاج صلاحية الأدمن", ephemeral: true });
    }

    await interaction.deferReply({ ephemeral: true });

    const name = interaction.options.getString("name");
    const price = interaction.options.getNumber("price");
    const eggId = interaction.options.getInteger("egg_id");
    const memory = interaction.options.getInteger("memory");
    const disk = interaction.options.getInteger("disk");
    const cpu = interaction.options.getInteger("cpu");
    const duration = interaction.options.getInteger("duration") || 30;
    const description = interaction.options.getString("description") || "";
    const nodeId = interaction.options.getInteger("node_id") || 1;
    const backups = interaction.options.getInteger("backups") || 2;

    try {
      // البحث عن الـ Egg في قاعدة البيانات
      const egg = await Egg.findOne({ guildId: interaction.guild.id, eggId });
      
      if (!egg) {
        return interaction.editReply("❌ الـ Egg غير موجود! استخدم `/show-eggs` لعرض الـ Eggs المتاحة.");
      }

      // إنشاء البانل
      const newPanel = new Panel({
        guildId: interaction.guild.id,
        panelId: uuidv4(),
        name,
        description,
        price,
        eggId,
        nestId: egg.nestId,
        eggName: egg.displayName,
        dockerImage: egg.dockerImage,
        startup: egg.startup,
        environment: egg.environment,
        memory,
        disk,
        cpu,
        duration,
        nodeId,
        backups,
      });

      await newPanel.save();

      const embed = {
        title: "✅ تم إضافة البانل",
        fields: [
          { name: "الاسم", value: name, inline: true },
          { name: "السعر", value: `💰 ${price} credit`, inline: true },
          { name: "المدة", value: `${duration} يوم`, inline: true },
          { name: "الذاكرة", value: `${memory}MB`, inline: true },
          { name: "المساحة", value: `${disk}MB`, inline: true },
          { name: "المعالج", value: `${cpu}%`, inline: true },
          { name: "الـ Egg", value: egg.displayName, inline: true },
          { name: "Node", value: `${nodeId}`, inline: true },
        ],
        color: 0x00ff00,
      };

      return interaction.editReply({ embeds: [embed] });
    } catch (error) {
      console.error(error);
      return interaction.editReply({ content: `❌ خطأ: ${error.message}` });
    }
  },
};
