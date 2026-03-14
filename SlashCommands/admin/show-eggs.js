const { MessageEmbed } = require("discord.js")
const config = require("../../config.json")
const axios = require("axios")

module.exports = {
  name: "show-eggs",
  description: "عرض جميع الـ Eggs المتاحة من الاستضافة",
  run: async (client, interaction) => {
    if (!interaction.member.permissions.has("ADMINISTRATOR")) {
      return interaction.reply({ content: "ليس لديك صلاحية", ephemeral: true })
    }

    await interaction.deferReply({ ephemeral: true })

    try {
      // جلب الـ Nests من الـ API
      const nestsResponse = await axios.get(`${config.pterodactyl.url}/api/application/nests`, {
        headers: {
          Authorization: `Bearer ${config.pterodactyl.apiKey}`,
          Accept: "application/json",
        },
      })

      const nests = nestsResponse.data.data
      const allEggs = []

      // جلب الـ Eggs من كل Nest
      for (const nest of nests) {
        const eggsResponse = await axios.get(
          `${config.pterodactyl.url}/api/application/nests/${nest.attributes.id}/eggs`,
          {
            headers: {
              Authorization: `Bearer ${config.pterodactyl.apiKey}`,
              Accept: "application/json",
            },
          },
        )

        for (const egg of eggsResponse.data.data) {
          allEggs.push({
            id: egg.attributes.id,
            name: egg.attributes.name,
            nestId: nest.attributes.id,
            nestName: nest.attributes.name,
            dockerImage: egg.attributes.docker_image,
          })
        }
      }

      if (allEggs.length === 0) {
        return interaction.editReply({ content: "لا توجد Eggs في الاستضافة" })
      }

      // تقسيم الـ Eggs لصفحات إذا كانت كثيرة
      const embed = new MessageEmbed()
        .setTitle("الـ Eggs المتاحة في الاستضافة")
        .setColor("BLUE")
        .setDescription(allEggs.map((e) => `**${e.name}**\nID: \`${e.id}\` | Nest: ${e.nestName}`).join("\n\n"))
        .setFooter({ text: `إجمالي: ${allEggs.length} Egg` })

      return interaction.editReply({ embeds: [embed] })
    } catch (error) {
      console.error(error)
      return interaction.editReply({ content: `خطأ في جلب الـ Eggs: ${error.message}` })
    }
  },
}
