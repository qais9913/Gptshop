const Plan = require("../../schema/planSchema")
const Egg = require("../../schema/eggSchema")
const { MessageEmbed } = require("discord.js")

module.exports = {
  name: "show-plans",
  description: "عرض جميع الباقات (Plans)",
  run: async (client, interaction) => {
    if (!interaction.member.permissions.has("ADMINISTRATOR")) {
      return interaction.reply({ content: "❌ تحتاج صلاحية الأدمن", ephemeral: true })
    }

    await interaction.deferReply({ ephemeral: true })

    const plans = await Plan.find({ guildId: interaction.guild.id })

    if (plans.length === 0) {
      return interaction.editReply({ content: "❌ لا توجد باقات. استخدم `/add-plans` لإضافة باقة." })
    }

    const eggs = await Egg.find({ guildId: interaction.guild.id })
    const eggMap = {}
    eggs.forEach((e) => (eggMap[e.eggId] = e.displayName))

    const embed = new MessageEmbed()
      .setTitle("📦 الباقات المتاحة (Plans)")
      .setColor("BLUE")
      .setDescription(
        plans
          .map((p, i) => {
            const status = p.isActive ? "🟢" : "🔴"
            return `${status} **${i + 1}. ${p.name}**
   أسبوعي: 💰 ${p.weeklyPrice} credit (${p.weeklyDuration} يوم) | شهري: 💰 ${p.monthlyPrice} credit (${p.monthlyDuration} يوم)
   RAM: ${p.memory}MB | Disk: ${p.disk}MB | CPU: ${p.cpu}%
   Databases: ${p.databases} | Backups: ${p.backups}
   Egg: ${eggMap[p.eggId] || p.eggId}
   Node: ${p.nodeId} | ID: \`${p.planId.slice(0, 8)}\``
          })
          .join("\n\n"),
      )
      .setFooter({ text: `إجمالي الباقات: ${plans.length}` })
      .setTimestamp()

    return interaction.editReply({ embeds: [embed] })
  },
}
