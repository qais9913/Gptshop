const { MessageEmbed, MessageActionRow, MessageSelectMenu } = require("discord.js")
const Server = require("../../schema/create-server")
const config = require("../../config.json")

module.exports = {
  name: "add-days",
  description: "إضافة أيام لسيرفرات شخص محدد",
  options: [
    {
      name: "user",
      description: "المستخدم المستهدف",
      type: 6,
      required: true,
    },
    {
      name: "days",
      description: "عدد الأيام المراد إضافتها",
      type: 4,
      required: true,
    },
  ],
  run: async (client, interaction) => {
    if (interaction.user.id !== config.ownerId) {
      return await interaction.reply({
        content: `❌ هذا الأمر متاح للمالك فقط`,
        ephemeral: true,
      })
    }

    await interaction.deferReply({ ephemeral: true })

    try {
      const targetUser = interaction.options.getUser("user")
      const daysToAdd = interaction.options.getInteger("days")

      if (daysToAdd <= 0) {
        return await interaction.editReply({
          content: "❌ يجب أن يكون عدد الأيام أكبر من صفر",
        })
      }

      const userServers = await Server.find({ ownerId: targetUser.id })

      if (!userServers || userServers.length === 0) {
        return await interaction.editReply({
          content: `❌ ${targetUser} ليس لديه أي سيرفرات`,
        })
      }

      if (userServers.length === 1) {
        const server = userServers[0]
        const oldExpiry = new Date(server.expiresAt)
        server.expiresAt = new Date(server.expiresAt.getTime() + daysToAdd * 24 * 60 * 60 * 1000)
        await server.save()

        const embed = new MessageEmbed()
          .setTitle("✅ تمت إضافة الأيام بنجاح")
          .addFields(
            { name: "👤 المستخدم", value: `${targetUser}`, inline: true },
            { name: "➕ الأيام المضافة", value: `${daysToAdd} يوم`, inline: true },
            { name: "🖥️ السيرفر", value: server.name, inline: false },
            { name: "📅 الانتهاء القديم", value: oldExpiry.toLocaleDateString("ar-EG"), inline: true },
            { name: "📅 الانتهاء الجديد", value: new Date(server.expiresAt).toLocaleDateString("ar-EG"), inline: true }
          )
          .setColor("GREEN")
          .setTimestamp()

        return await interaction.editReply({ embeds: [embed] })
      }

      const selectOptions = userServers.slice(0, 25).map((server) => ({
        label: server.name,
        description: `انتهاء: ${new Date(server.expiresAt).toLocaleDateString("ar-EG")}`,
        value: `add-days-${server.serverId}-${daysToAdd}`,
      }))

      selectOptions.push({
        label: "✅ جميع السيرفرات",
        description: `إضافة ${daysToAdd} يوم لجميع سيرفرات ${targetUser.username}`,
        value: `add-days-all-${targetUser.id}-${daysToAdd}`,
      })

      const selectMenu = new MessageActionRow().addComponents(
        new MessageSelectMenu()
          .setCustomId("select-server-add-days")
          .setPlaceholder("اختر السيرفر أو جميع السيرفرات")
          .addOptions(selectOptions)
      )

      const embed = new MessageEmbed()
        .setTitle("📅 اختر السيرفر لإضافة الأيام")
        .setDescription(`**المستخدم:** ${targetUser}\n**الأيام:** ${daysToAdd} يوم\n**عدد السيرفرات:** ${userServers.length}\n\nاختر سيرفر محدد أو جميع السيرفرات:`)
        .setColor("BLUE")

      await interaction.editReply({ embeds: [embed], components: [selectMenu] })
    } catch (error) {
      console.error("خطأ في add-days:", error)
      return await interaction.editReply({
        content: `❌ حدث خطأ: ${error.message}`,
      })
    }
  },
}
