const { MessageEmbed, MessageActionRow, MessageButton } = require("discord.js");

module.exports = {
  name: "send-dashboard",
  description: "إرسال لوحة التحكم الرئيسية",
  options: [
    { name: "channel", description: "القناة (اختياري)", type: 7, required: false },
    // ✅ بدل رابط (String) صار رفع (Attachment)
    { name: "image", description: "ارفع صورة داخل الايمبد (اختياري)", type: 11, required: false },
    { name: "description", description: "الوصف (اختياري)", type: 3, required: false },
  ],
  run: async (client, interaction) => {
    if (!interaction.member?.permissions?.has("ADMINISTRATOR")) {
      return interaction.reply({ content: "❌ تحتاج صلاحية الأدمن", ephemeral: true });
    }

    const channel = interaction.options.getChannel("channel") || interaction.channel;

    // ✅ Attachment بدل رابط
    const image = interaction.options.getAttachment("image");

    const description =
      interaction.options.getString("description") ||
      "مرحباً بك في لوحة التحكم! اختر ما تريد من الأزرار أدناه:";

    const embed = new MessageEmbed()
      .setTitle("🎮 لوحة التحكم")
      .setDescription(description)
      // ✅ لون أخضر غامق
      .setColor("#1f8f5a");

    // ✅ لو في صورة مرفوعة نحطها
    if (image?.url) {
      embed.setImage(image.url);
    }

    const buttonsRow = new MessageActionRow().addComponents(
      new MessageButton()
        .setCustomId("create-account-btn")
        .setLabel("إنشاء حساب")
        .setEmoji("➕")
        .setStyle("SUCCESS"),

      new MessageButton()
        .setCustomId("account-info-btn")
        .setLabel("معلومات الحساب")
        .setEmoji("ℹ️")
        .setStyle("PRIMARY"),

      new MessageButton()
        .setCustomId("my-servers-btn")
        .setLabel("سيرفراتي")
        .setEmoji("🖥️")
        .setStyle("SECONDARY"),

      // ✅ زر رابط جديد
      new MessageButton()
        .setLabel("لمسة")
        .setEmoji("🌐")
        .setStyle("LINK")
        .setURL("https://lamsa.vehosts.com/")
    );

    await channel.send({ embeds: [embed], components: [buttonsRow] });
    return interaction.reply({ content: "✅ تم إرسال لوحة التحكم!", ephemeral: true });
  },
};