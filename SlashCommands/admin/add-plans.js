const Plan = require("../../schema/planSchema");
const Egg = require("../../schema/eggSchema");
const { MessageEmbed, MessageActionRow, MessageSelectMenu } = require("discord.js");
const { v4: uuidv4 } = require("uuid");

module.exports = {
  name: "add-plans",
  description: "إضافة باقة جديدة مع اختيار Egg",
  options: [
    { name: "name", description: "اسم الباقة", type: 3, required: true },
    { name: "memory", description: "الذاكرة (MB)", type: 4, required: true },
    { name: "disk", description: "المساحة (MB)", type: 4, required: true },
    { name: "cpu", description: "المعالج (%)", type: 4, required: true },
    { name: "weekly_price", description: "السعر الأسبوعي", type: 10, required: true },
    { name: "monthly_price", description: "السعر الشهري", type: 10, required: true },
    { name: "description", description: "وصف الباقة", type: 3, required: false },
    { name: "node_id", description: "رقم الـ Node (افتراضي 1)", type: 4, required: false },
    { name: "backups", description: "عدد النسخ الاحتياطية (افتراضي 2)", type: 4, required: false },
    { name: "databases", description: "عدد قواعد البيانات (افتراضي 0)", type: 4, required: false },
  ],
  run: async (client, interaction) => {
    if (!interaction.member.permissions.has("ADMINISTRATOR")) {
      return interaction.reply({ content: "❌ تحتاج صلاحية الأدمن", ephemeral: true });
    }

    await interaction.deferReply({ ephemeral: true });

    const name = interaction.options.getString("name");
    const memory = interaction.options.getInteger("memory");
    const disk = interaction.options.getInteger("disk");
    const cpu = interaction.options.getInteger("cpu");
    const weeklyPrice = interaction.options.getNumber("weekly_price");
    const monthlyPrice = interaction.options.getNumber("monthly_price");
    const description = interaction.options.getString("description") || "";
    const nodeId = interaction.options.getInteger("node_id") || 1;
    const backups = interaction.options.getInteger("backups") || 2;
    const databases = interaction.options.getInteger("databases") || 0;

    // جلب الـ Eggs المتاحة
    const eggs = await Egg.find({ guildId: interaction.guild.id });
    
    if (eggs.length === 0) {
      return interaction.editReply("❌ لا توجد Eggs متاحة! استخدم `/add-egg` أولاً.");
    }

    // إنشاء سلكت منيو للـ Eggs
    const selectOptions = eggs.map((egg) => ({
      label: egg.displayName,
      description: `Egg ID: ${egg.eggId}`,
      value: `select-egg-${egg.eggId}`,
    }));

    const selectMenu = new MessageActionRow().addComponents(
      new MessageSelectMenu()
        .setCustomId(`add-plan-egg-${uuidv4()}`)
        .setPlaceholder("اختر الـ Egg للباقة")
        .addOptions(selectOptions)
    );

    // حفظ بيانات الباقة مؤقتاً في الرسالة
    const tempData = {
      name,
      memory,
      disk,
      cpu,
      weeklyPrice,
      monthlyPrice,
      description,
      nodeId,
      backups,
      databases,
    };

    // تخزين البيانات في collection مؤقت
    if (!client.tempPlanData) {
      client.tempPlanData = new Map();
    }
    const tempId = uuidv4();
    client.tempPlanData.set(tempId, tempData);

    const embed = new MessageEmbed()
      .setTitle("اختيار Egg للباقة")
      .setDescription(`**الباقة:** ${name}\n**المواصفات:** ${memory}MB RAM | ${disk}MB Disk | ${cpu}% CPU\n**الأسعار:** أسبوعي $${weeklyPrice} | شهري $${monthlyPrice}\n\nاختر الـ Egg المناسب:`)
      .setColor("BLUE");

    // تحديث customId لحفظ tempId
    selectMenu.components[0].setCustomId(`add-plan-egg-${tempId}`);

    return interaction.editReply({ embeds: [embed], components: [selectMenu] });
  },
};
