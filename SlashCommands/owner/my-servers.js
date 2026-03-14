const Server = require("../../schema/create-server")
const { MessageEmbed, MessageActionRow, MessageButton } = require("discord.js")

module.exports = {
  name: "my-servers",
  description: "عرض سيرفراتك",
  run: async (client, interaction) => {
    const servers = await Server.find({ ownerId: interaction.user.id })

    if (servers.length === 0) {
      return interaction.reply({ content: "❌ ليس لديك سيرفرات.", ephemeral: true })
    }

    const embed = new MessageEmbed()
      .setTitle("سيرفراتك")
      .setColor("BLUE")
      .setDescription(
        servers
          .map((s, i) => {
            const status = s.status === "active" ? "🟢" : "🔴"
            const expires = new Date(s.expiresAt).toLocaleDateString("ar-EG")
            return `${status} **${i + 1}. ${s.name}**\n   ID: \`${s.serverId}\`\n   ينتهي: ${expires}`
          })
          .join("\n\n"),
      )

    // إضافة أزرار ريستارت
    const rows = []
    for (let i = 0; i < Math.min(servers.length, 5); i++) {
      if (i % 5 === 0) rows.push(new MessageActionRow())
      rows[Math.floor(i / 5)].addComponents(
        new MessageButton()
          .setCustomId(`restart-server-${servers[i].serverId}`)
          .setLabel(`ريستارت ${i + 1}`)
          .setStyle("PRIMARY"),
      )
    }

    return interaction.reply({ embeds: [embed], components: rows, ephemeral: true })
  },
}
