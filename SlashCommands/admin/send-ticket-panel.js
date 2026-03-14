const { MessageEmbed, MessageActionRow, MessageButton } = require("discord.js");

module.exports = {
  name: "send-ticket-panel",
  description: "إرسال لوحة فتح تذكرة الشراء",
  options: [
    { name: "channel", description: "القناة (اختياري)", type: 7, required: false },

    // صار رفع صورة بدل رابط
    { name: "image", description: "رفع صورة (اختياري)", type: 11, required: false },

    { name: "title", description: "العنوان (اختياري)", type: 3, required: false },
    { name: "description", description: "الوصف (اختياري)", type: 3, required: false },
  ],

  run: async (client, interaction) => {
    if (!interaction.member.permissions.has("ADMINISTRATOR")) {
      return interaction.reply({ content: "❌ تحتاج صلاحية الأدمن", ephemeral: true });
    }

    const channel = interaction.options.getChannel("channel") || interaction.channel;

    const image = interaction.options.getAttachment("image");

    const title =
      interaction.options.getString("title") || "🎫 نظام التذاكر";

    const description =
      interaction.options.getString("description") ||
      "مرحباً بك في نظام التذاكر!\n\nلفتح تذكرة شراء جديدة، اضغط على الزر أدناه وسيتم إنشاء قناة خاصة بك.";

    const embed = new MessageEmbed()
      .setTitle(title)
      .setDescription(description)

      // اللون الجديد
      .setColor("#1f8f5a")

      .setFooter({ text: "اضغط على الزر لفتح تذكرة" });

    if (image) {
      embed.setImage(image.url);
    }

    const buttonRow = new MessageActionRow().addComponents(
      new MessageButton()
        .setCustomId("open-purchase-ticket")
        .setLabel("فتح تذكرة")
        .setEmoji("🎫")
        .setStyle("PRIMARY")
    );

    await channel.send({ embeds: [embed], components: [buttonRow] });

    return interaction.reply({
      content: "✅ تم إرسال لوحة التذاكر!",
      ephemeral: true,
    });
  },
};