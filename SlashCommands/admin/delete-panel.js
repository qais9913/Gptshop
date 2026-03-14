const Panel = require("../../schema/panelSchema")

module.exports = {
  name: "delete-panel",
  description: "حذف باقة",
  options: [{ name: "name", description: "اسم الباقة", type: 3, required: true }],
  run: async (client, interaction) => {
    if (!interaction.member.permissions.has("ADMINISTRATOR")) {
      return interaction.reply({ content: "❌ تحتاج صلاحية الأدمن", ephemeral: true })
    }

    const name = interaction.options.getString("name")
    const result = await Panel.deleteOne({ guildId: interaction.guild.id, name })

    if (result.deletedCount === 0) {
      return interaction.reply({ content: "❌ الباقة غير موجودة!", ephemeral: true })
    }

    return interaction.reply({ content: `✅ تم حذف الباقة: ${name}`, ephemeral: true })
  },
}
