const { MessageEmbed } = require("discord.js")
const Server = require("../../schema/create-server")
const config = require("../../config.json")

module.exports = {
  name: "add-days-all",
  description: "إضافة أيام لجميع الأشخاص في جميع سيرفراتهم",
  options: [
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
      const daysToAdd = interaction.options.getInteger("days")

      if (daysToAdd <= 0) {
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
        server.expiresAt = new Date(server.expiresAt.getTime() + daysToAdd * 24 * 60 * 60 * 1000)
        await server.save()
        updatedCount++
        uniqueUsers.add(server.ownerId)
      }

      const embed = new MessageEmbed()
        .setTitle("✅ تمت إضافة الأيام لجميع السيرفرات بنجاح")
        .addFields(
          { name: "➕ الأيام المضافة", value: `${daysToAdd} يوم`, inline: true },
          { name: "🖥️ عدد السيرفرات", value: `${updatedCount} سيرفر`, inline: true },
          { name: "👥 عدد المستخدمين", value: `${uniqueUsers.size} مستخدم`, inline: true }
        )
        .setDescription(`تم إضافة ${daysToAdd} يوم لجميع السيرفرات في قاعدة البيانات`)
        .setColor("GREEN")
        .setTimestamp()

      await interaction.editReply({ embeds: [embed] })

      const logChannel = client.channels.cache.get(config.reportChannelId)
      if (logChannel) {
        const logEmbed = new MessageEmbed()
          .setTitle("📅 إضافة أيام شاملة")
          .setDescription(`${interaction.user} أضاف ${daysToAdd} يوم لجميع السيرفرات`)
          .addFields(
            { name: "السيرفرات المحدثة", value: `${updatedCount}` },
            { name: "المستخدمين المتأثرين", value: `${uniqueUsers.size}` }
          )
          .setColor("BLUE")
          .setTimestamp()
        
        await logChannel.send({ embeds: [logEmbed] })
      }
    } catch (error) {
      console.error("خطأ في add-days-all:", error)
      return await interaction.editReply({
        content: `❌ حدث خطأ: ${error.message}`,
      })
    }
  },
}
