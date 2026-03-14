const Settings = require("../../schema/settingsSchema");
const { MessageEmbed } = require("discord.js");

module.exports = {
  name: "setup",
  description: "إعداد البوت الكامل",
  options: [
    { name: "category", description: "ايدي كاتيجوري التذاكر", type: 3, required: true },
    { name: "bank", description: "المستخدم المسؤول عن البنك", type: 6, required: true },
    { name: "log", description: "قناة اللوق", type: 7, required: true },
    { name: "image", description: "رابط صورة التذكرة (اختياري)", type: 3, required: false },
    { name: "description", description: "وصف التذكرة (اختياري)", type: 3, required: false },
    { name: "probot", description: "ايدي بروبوت (اختياري)", type: 3, required: false },
  ],
  run: async (client, interaction) => {
    if (!interaction.member.permissions.has("ADMINISTRATOR")) {
      return interaction.reply({ content: "❌ تحتاج صلاحية الأدمن", ephemeral: true });
    }

    await interaction.deferReply({ ephemeral: true });

    const guildId = interaction.guild.id;
    const categoryId = interaction.options.getString("category");
    const bankUser = interaction.options.getUser("bank");
    const logChannel = interaction.options.getChannel("log");
    const image = interaction.options.getString("image");
    const description = interaction.options.getString("description");
    const probotId = interaction.options.getString("probot");

    let settings = await Settings.findOne({ guildId });
    if (!settings) {
      settings = new Settings({ guildId });
    }

    // حفظ جميع الإعدادات
    settings.categoryId = categoryId;
    settings.bankId = bankUser.id;
    settings.logChannelId = logChannel.id;
    if (image) settings.ticketImage = image;
    if (description) settings.ticketDescription = description;
    if (probotId) settings.probotId = probotId;

    await settings.save();

    const embed = new MessageEmbed()
      .setTitle("✅ تم إعداد البوت بنجاح!")
      .setDescription("تم حفظ جميع الإعدادات التالية:")
      .addFields(
        { name: "🗂️ الكاتيجوري", value: `<#${categoryId}>`, inline: true },
        { name: "💰 البنك", value: `<@${bankUser.id}>`, inline: true },
        { name: "📋 قناة اللوق", value: `<#${logChannel.id}>`, inline: true },
        { name: "🤖 بروبوت", value: probotId || "282859044593598464", inline: true },
        { name: "🖼️ الصورة", value: image || "غير محدد", inline: false },
        { name: "📝 الوصف", value: description || settings.ticketDescription, inline: false }
      )
      .setColor("GREEN")
      .setTimestamp();

    return interaction.editReply({ embeds: [embed] });
  },
};
