const Panel = require("../../schema/panelSchema")
const Egg = require("../../schema/eggSchema")
const { MessageEmbed } = require("discord.js")

module.exports = {
  name: "show-panels",
  description: "عرض جميع الباقات/البانلات",
  run: async (client, interaction) => {
    if (!interaction.member.permissions.has("ADMINISTRATOR")) {
      return interaction.reply({ content: "❌ تحتاج صلاحية الأدمن", ephemeral: true })
    }

    const panels = await Panel.find({ guildId: interaction.guild.id })

    if (panels.length === 0) {
      return interaction.reply({ content: "❌ لا توجد باقات. استخدم `/add-panel`", ephemeral: true })
    }

    const eggs = await Egg.find({ guildId: interaction.guild.id })
    const eggMap = {}
    eggs.forEach((e) => (eggMap[e.eggId] = e.displayName))

    const embed = new MessageEmbed()
      .setTitle("الباقات المتاحة")
      .setColor("GREEN")
      .setDescription(
        panels
          .map((p, i) => {
            const status = p.isActive ? "🟢" : "🔴"
            return `${status} **${i + 1}. ${p.name}**
   السعر: 💰 ${p.price} credit | المدة: ${p.duration} يوم
   RAM: ${p.memory}MB | Disk: ${p.disk}MB | CPU: ${p.cpu}%
   Egg: ${eggMap[p.eggId] || p.eggId}
   ID: \`${p.panelId.slice(0, 8)}\``
          })
          .join("\n\n"),
      )

    return interaction.reply({ embeds: [embed], ephemeral: true })
  },
}
