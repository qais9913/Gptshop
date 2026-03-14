const axios = require("axios")
const { MessageEmbed, MessageActionRow, MessageButton } = require("discord.js")
const Server = require("../../schema/create-server")
const UserAccount = require("../../schema/userAccountSchema")
const config = require("../../config.json")

const pterodactyl = axios.create({
  baseURL: config.pterodactyl.url,
  headers: {
    Authorization: `Bearer ${config.pterodactyl.apiKey}`,
    "Content-Type": "application/json",
    Accept: "application/json",
  },
})

module.exports = {
  name: "link-email",
  description: "ربط إيميل مسجل مسبقاً في الاستضافة مع حساب Discord",
  options: [
    {
      name: "email",
      description: "الإيميل المسجل في الاستضافة",
      type: 3, // STRING
      required: true,
    },
    {
      name: "user",
      description: "المستخدم الذي تريد ربط الإيميل به",
      type: 6, // USER
      required: true,
    },
  ],
  run: async (client, interaction) => {
    // التحقق من الصلاحيات (Admin فقط)
    if (interaction.user.id !== config.ownerId && !interaction.member.permissions.has("ADMINISTRATOR")) {
      return await interaction.reply({
        content: `❌ هذا الأمر متاح للمشرفين فقط`,
        ephemeral: true,
      })
    }

    await interaction.deferReply({ ephemeral: true })

    try {
      const email = interaction.options.getString("email")
      const targetUser = interaction.options.getUser("user")

      // البحث عن المستخدم في Pterodactyl بالإيميل
      const usersResponse = await pterodactyl.get(`/api/application/users?filter[email]=${email}`)
      
      if (!usersResponse.data.data || usersResponse.data.data.length === 0) {
        return await interaction.editReply({
          content: `❌ لم يتم العثور على إيميل **${email}** في الاستضافة`,
        })
      }

      const pterodactylUser = usersResponse.data.data[0].attributes
      const userId = usersResponse.data.data[0].attributes.id

      // جلب جميع السيرفرات التابعة لهذا المستخدم
      let allServers = []
      let page = 1
      let hasMore = true

      while (hasMore) {
        try {
          const response = await pterodactyl.get(`/api/application/servers?page=${page}&per_page=100`)
          
          if (response.data.data && response.data.data.length > 0) {
            const userServers = response.data.data.filter(server => 
              server.attributes.user === userId
            )
            allServers = [...allServers, ...userServers]
          }

          const pagination = response.data.meta.pagination
          if (pagination.current_page >= pagination.total_pages) {
            hasMore = false
          } else {
            page++
          }
        } catch (error) {
          console.error(`خطأ في جلب الصفحة ${page}:`, error.message)
          hasMore = false
        }
      }

      if (allServers.length === 0) {
        return await interaction.editReply({
          content: `⚠️ تم العثور على الإيميل ولكن لا توجد سيرفرات مرتبطة به\n\n**المستخدم:** ${pterodactylUser.username}\n**الإيميل:** ${email}`,
        })
      }

      // حفظ معلومات الربط مؤقتاً
      const linkId = `link-${Date.now()}`
      client.linkRequests = client.linkRequests || new Map()
      client.linkRequests.set(linkId, {
        email: email,
        pterodactylUserId: userId,
        pterodactylUsername: pterodactylUser.username,
        discordUserId: targetUser.id,
        servers: allServers,
        timestamp: Date.now(),
        expiresAt: Date.now() + (10 * 60 * 1000) // 10 دقائق
      })

      // إنشاء الإحصائيات
      const embed = new MessageEmbed()
        .setTitle("🔗 ربط إيميل بحساب Discord")
        .setDescription(
          `**المستخدم المستهدف:** ${targetUser}\n` +
          `**الإيميل:** \`${email}\`\n` +
          `**اسم المستخدم في Pterodactyl:** \`${pterodactylUser.username}\`\n` +
          `**عدد السيرفرات:** ${allServers.length} سيرفر\n\n` +
          `الرجاء تحديد خيارات الربط:`
        )
        .setColor("BLUE")
        .setTimestamp()

      // أزرار الخيارات
      const optionsRow1 = new MessageActionRow().addComponents(
        new MessageButton()
          .setCustomId(`link-${linkId}-scan-yes`)
          .setLabel("✅ فحص السيرفرات")
          .setStyle("SUCCESS"),
        new MessageButton()
          .setCustomId(`link-${linkId}-scan-no`)
          .setLabel("❌ بدون فحص")
          .setStyle("DANGER")
      )

      await interaction.editReply({
        embeds: [embed],
        components: [optionsRow1]
      })

    } catch (error) {
      console.error("خطأ في link-email:", error)
      return await interaction.editReply({
        content: `❌ حدث خطأ: ${error.message}`,
      })
    }
  },
}

// معالج الأزرار - اختيار الفحص
module.exports.handleScanChoice = async (client, interaction, linkId, enableScan) => {
  await interaction.deferUpdate()

  try {
    const linkData = client.linkRequests.get(linkId)
    
    if (!linkData) {
      return await interaction.editReply({
        content: "❌ انتهت صلاحية الطلب، استخدم `/link-email` مرة أخرى",
        embeds: [],
        components: []
      })
    }

    // تحديث البيانات
    linkData.enableScan = enableScan
    client.linkRequests.set(linkId, linkData)

    const embed = new MessageEmbed()
      .setTitle("🔗 ربط إيميل بحساب Discord")
      .setDescription(
        `**المستخدم المستهدف:** <@${linkData.discordUserId}>\n` +
        `**الإيميل:** \`${linkData.email}\`\n` +
        `**عدد السيرفرات:** ${linkData.servers.length} سيرفر\n` +
        `**الفحص:** ${enableScan ? '✅ مُفعّل (عادي + 18)' : '❌ مُعطّل'}\n\n` +
        `الرجاء تحديد خيار الوقت:`
      )
      .setColor("BLUE")

    const timeOptionsRow = new MessageActionRow().addComponents(
      new MessageButton()
        .setCustomId(`link-${linkId}-time-yes`)
        .setLabel("⏰ إضافة وقت محدد")
        .setStyle("PRIMARY"),
      new MessageButton()
        .setCustomId(`link-${linkId}-time-no`)
        .setLabel("♾️ لا نهائي (0)")
        .setStyle("SUCCESS"),
      new MessageButton()
        .setCustomId(`link-${linkId}-cancel`)
        .setLabel("❌ إلغاء")
        .setStyle("DANGER")
    )

    await interaction.editReply({
      embeds: [embed],
      components: [timeOptionsRow]
    })

  } catch (error) {
    console.error("خطأ في handleScanChoice:", error)
    await interaction.editReply({
      content: `❌ حدث خطأ: ${error.message}`,
      components: []
    })
  }
}

// معالج الأزرار - اختيار الوقت
module.exports.handleTimeChoice = async (client, interaction, linkId, addTime) => {
  await interaction.deferUpdate()

  try {
    const linkData = client.linkRequests.get(linkId)
    
    if (!linkData) {
      return await interaction.editReply({
        content: "❌ انتهت صلاحية الطلب",
        embeds: [],
        components: []
      })
    }

    linkData.addTime = addTime
    client.linkRequests.set(linkId, linkData)

    if (addTime) {
      // طلب إدخال عدد الأيام
      const embed = new MessageEmbed()
        .setTitle("⏰ تحديد الوقت")
        .setDescription(
          `**المستخدم:** <@${linkData.discordUserId}>\n` +
          `**السيرفرات:** ${linkData.servers.length} سيرفر\n\n` +
          `الرجاء الرد برسالة تحتوي على **عدد الأيام** (رقم فقط)\n` +
          `مثال: \`30\` لإضافة 30 يوم\n\n` +
          `⚠️ لديك 60 ثانية للرد`
        )
        .setColor("ORANGE")

      await interaction.editReply({
        embeds: [embed],
        components: []
      })

      // انتظار رد المستخدم
      const filter = m => m.author.id === interaction.user.id && !isNaN(m.content)
      const collector = interaction.channel.createMessageCollector({ 
        filter, 
        time: 60000,
        max: 1 
      })

      collector.on('collect', async (message) => {
        const days = parseInt(message.content)
        
        if (days <= 0 || days > 3650) {
          return await interaction.followUp({
            content: "❌ الرجاء إدخال عدد أيام صحيح (1-3650)",
            ephemeral: true
          })
        }

        linkData.days = days
        client.linkRequests.set(linkId, linkData)
        
        await message.delete().catch(() => {})
        await executeLinking(client, interaction, linkId, linkData)
      })

      collector.on('end', async (collected) => {
        if (collected.size === 0) {
          await interaction.editReply({
            content: "❌ انتهى الوقت، استخدم `/link-email` مرة أخرى",
            embeds: [],
            components: []
          })
          client.linkRequests.delete(linkId)
        }
      })

    } else {
      // لا نهائي - تنفيذ الربط مباشرة
      linkData.days = 0
      client.linkRequests.set(linkId, linkData)
      await executeLinking(client, interaction, linkId, linkData)
    }

  } catch (error) {
    console.error("خطأ في handleTimeChoice:", error)
    await interaction.editReply({
      content: `❌ حدث خطأ: ${error.message}`,
      components: []
    })
  }
}

// تنفيذ الربط
async function executeLinking(client, interaction, linkId, linkData) {
  try {
    const progressEmbed = new MessageEmbed()
      .setTitle("⏳ جاري الربط...")
      .setDescription(`جاري ربط ${linkData.servers.length} سيرفر...`)
      .setColor("BLUE")

    await interaction.editReply({
      embeds: [progressEmbed],
      components: []
    })

    let successCount = 0
    let failCount = 0
    const expiryDate = linkData.days > 0 ? new Date(Date.now() + linkData.days * 24 * 60 * 60 * 1000) : null

    // حفظ السيرفرات في قاعدة البيانات
    for (const server of linkData.servers) {
      try {
        const serverId = server.attributes.id.toString()
        const serverName = server.attributes.name

        // التحقق إذا كان السيرفر موجود مسبقاً
        const existingServer = await Server.findOne({ serverId: serverId })

        if (existingServer) {
          // تحديث المالك والإعدادات
          existingServer.ownerId = linkData.discordUserId
          existingServer.enableProtection = linkData.enableScan
          existingServer.skipAllScans = !linkData.enableScan // إذا الفحص معطل، تخطي كل الفحوصات
          existingServer.monitorTime = linkData.days > 0 // true إذا كان فيه وقت محدد
          existingServer.pterodactylUserId = linkData.pterodactylUserId.toString()
          existingServer.pterodactylEmail = linkData.email
          
          if (linkData.days > 0) {
            existingServer.expiresAt = expiryDate
          } else {
            existingServer.expiresAt = null // لا نهائي
          }
          await existingServer.save()
        } else {
          // إنشاء سيرفر جديد
          const newServer = new Server({
            serverId: serverId,
            name: serverName,
            ownerId: linkData.discordUserId,
            pterodactylUserId: linkData.pterodactylUserId.toString(),
            createdAt: new Date(),
            expiresAt: expiryDate,
            enableProtection: linkData.enableScan,
            skipAllScans: !linkData.enableScan, // إذا الفحص معطل، تخطي كل الفحوصات
            monitorTime: linkData.days > 0, // true إذا كان فيه وقت محدد
            pterodactylEmail: linkData.email
          })
          await newServer.save()
        }

        successCount++
      } catch (error) {
        console.error(`فشل في ربط السيرفر ${server.attributes.id}:`, error.message)
        failCount++
      }
    }

    // حفظ أو تحديث حساب المستخدم
    try {
      let userAccount = await UserAccount.findOne({ userId: linkData.discordUserId })
      
      if (!userAccount) {
        userAccount = new UserAccount({
          userId: linkData.discordUserId,
          email: linkData.email,
          pterodactylUserId: linkData.pterodactylUserId
        })
      } else {
        userAccount.email = linkData.email
        userAccount.pterodactylUserId = linkData.pterodactylUserId
      }
      
      await userAccount.save()
    } catch (error) {
      console.error("خطأ في حفظ حساب المستخدم:", error)
    }

    // إنشاء النتيجة
    const resultEmbed = new MessageEmbed()
      .setTitle("✅ اكتمل الربط")
      .setDescription(
        `**المستخدم:** <@${linkData.discordUserId}>\n` +
        `**الإيميل:** \`${linkData.email}\`\n` +
        `**الفحص:** ${linkData.enableScan ? '✅ مُفعّل' : '❌ مُعطّل'}\n` +
        `**الوقت:** ${linkData.days > 0 ? `${linkData.days} يوم` : '♾️ لا نهائي'}`
      )
      .addFields(
        { name: "✅ نجح", value: `${successCount}`, inline: true },
        { name: "❌ فشل", value: `${failCount}`, inline: true },
        { name: "📊 الإجمالي", value: `${linkData.servers.length}`, inline: true }
      )
      .setColor("GREEN")
      .setTimestamp()

    await interaction.editReply({
      embeds: [resultEmbed],
      components: []
    })

    // حذف البيانات المؤقتة
    client.linkRequests.delete(linkId)

  } catch (error) {
    console.error("خطأ في executeLinking:", error)
    await interaction.editReply({
      content: `❌ حدث خطأ: ${error.message}`,
      embeds: [],
      components: []
    })
  }
}

// معالج إلغاء الربط
module.exports.handleCancel = async (client, interaction, linkId) => {
  await interaction.deferUpdate()
  
  client.linkRequests.delete(linkId)
  
  await interaction.editReply({
    content: "❌ تم إلغاء عملية الربط",
    embeds: [],
    components: []
  })
}
