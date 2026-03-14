const { MessageEmbed } = require("discord.js")
const Server = require("../../schema/create-server")
const config = require("../../config.json")

module.exports = {
  name: "remove-days-all",
  description: "إزالة أيام من جميع الأشخاص في جميع سيرفراتهم",
  options: [
    {
      name: "days",
      description: "عدد الأيام المراد إزالتها",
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
      const daysToRemove = interaction.options.getInteger("days")

      if (daysToRemove <= 0) {
        return await interaction.editReply({
          content: "❌ يجب أن يكون عدد الأيام أكبر من صفر",
        })
      }

      const allServers = await Server.find({})

      if (!allServers || allServers.length === 0) {
        return await interaction.editReply({
          content: "❌ لا توجد سيرفرات في قاعدة البيانات",
        })
      }

      let updatedCount = 0
      const uniqueUsers = new Set()

      for (const server of allServers) {
        server.expiresAt = new Date(server.expiresAt.getTime() - daysToRemove * 24 * 60 * 60 * 1000)
        await server.save()
        updatedCount++
        uniqueUsers.add(server.ownerId)
      }

      const embed = new MessageEmbed()
        .setTitle("✅ تمت إزالة الأيام من جميع السيرفرات بنجاح")
        .addFields(
          { name: "➖ الأيام المزالة", value: `${daysToRemove} يوم`, inline: true },
          { name: "🖥️ عدد السيرفرات", value: `${updatedCount} سيرفر`, inline: true },
          { name: "👥 عدد المستخدمين", value: `${uniqueUsers.size} مستخدم`, inline: true }
        )
        .setDescription(`تم إزالة ${daysToRemove} يوم من جميع السيرفرات في قاعدة البيانات`)
        .setColor("RED")
        .setTimestamp()

      await interaction.editReply({ embeds: [embed] })

      const logChannel = client.channels.cache.get(config.reportChannelId)
      if (logChannel) {
        const logEmbed = new MessageEmbed()
          .setTitle("📅 إزالة أيام شاملة")
          .setDescription(`${interaction.user} أزال ${daysToRemove} يوم من جميع السيرفرات`)
          .addFields(
            { name: "السيرفرات المحدثة", value: `${updatedCount}` },
            { name: "المستخدمين المتأثرين", value: `${uniqueUsers.size}` }
          )
          .setColor("ORANGE")
          .setTimestamp()
        
        await logChannel.send({ embeds: [logEmbed] })
      }
    } catch (error) {
      console.error("خطأ في remove-days-all:", error)
      return await interaction.editReply({
        content: `❌ حدث خطأ: ${error.message}`,
      })
    }
  },
}
