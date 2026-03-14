const Panel = require("../../schema/panelSchema")

module.exports = {
  name: "toggle-panel",
  description: "تفعيل/تعطيل باقة",
  options: [{ name: "name", description: "اسم الباقة", type: 3, required: true }],
  run: async (client, interaction) => {
    if (!interaction.member.permissions.has("ADMINISTRATOR")) {
      return interaction.reply({ content: "❌ تحتاج صلاحية الأدمن", ephemeral: true })
    }

    const name = interaction.options.getString("name")
    const panel = await Panel.findOne({ guildId: interaction.guild.id, name })

    if (!panel) {
      return interaction.reply({ content: "❌ الباقة غير موجودة!", ephemeral: true })
    }

    panel.isActive = !panel.isActive
    await panel.save()

    const status = panel.isActive ? "مفعلة 🟢" : "معطلة 🔴"
    return interaction.reply({ content: `✅ الباقة "${name}" الآن ${status}`, ephemeral: true })
  },
}
