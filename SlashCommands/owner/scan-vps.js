const axios = require("axios")
const { MessageEmbed, MessageActionRow, MessageButton, MessageSelectMenu } = require("discord.js")
const Server = require("../../schema/create-server")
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
  name: "scan-vps",
  description: "فحص شامل لجميع سيرفرات الـ VPS",
  options: [],
  run: async (client, interaction) => {
    if (interaction.user.id !== config.ownerId) {
      return await interaction.reply({
        content: `❌ هذا الأمر متاح للمالك فقط`,
        ephemeral: true,
      })
    }

    await interaction.deferReply({ ephemeral: true })

    try {
      // جلب جميع السيرفرات من Pterodactyl
      const allServers = await getAllServersFromPterodactyl()
      
      if (!allServers || allServers.length === 0) {
        return await interaction.editReply({
          content: "❌ لا توجد سيرفرات في الـ VPS",
        })
      }

      // جلب السيرفرات المحفوظة في قاعدة البيانات
      const dbServers = await Server.find({})
      const dbServerIds = new Set(dbServers.map(s => s.serverId))

      // تصنيف السيرفرات
      const categories = {
        withOwner: [],      // سيرفرات لها مالك معين
        suspended: [],      // سيرفرات موقوفة
        infinity: [],       // سيرفرات Infinity
        noOwner: [],        // سيرفرات بدون مالك في DB
        normal: [],         // سيرفرات عادية
      }

      for (const server of allServers) {
        const attributes = server.attributes
        const serverId = attributes.id.toString()
        
        // فحص إذا كان infinity (أي حد = 0)
        const isInfinity = (
          attributes.limits.memory === 0 ||
          attributes.limits.disk === 0 ||
          attributes.limits.cpu === 0
        )
        
        // فحص إذا كان موقوف
        const isSuspended = attributes.suspended === true
        
        // فحص إذا كان له مالك في DB
        const hasOwner = dbServerIds.has(serverId)

        // تصنيف السيرفرات - الأولوية: infinity أولاً، ثم suspended، ثم hasOwner، ثم noOwner
        // ملاحظة: infinity يظهر حتى لو كان موقوف أو له مالك
        if (isInfinity) {
          categories.infinity.push(server)
        } else if (isSuspended) {
          categories.suspended.push(server)
        } else if (hasOwner) {
          categories.withOwner.push(server)
        } else {
          categories.noOwner.push(server)
        }
      }

      // حفظ البيانات مؤقتاً (مع timeout طويل - 30 دقيقة)
      const scanId = `scan-${Date.now()}`
      client.vpsScans = client.vpsScans || new Map()
      client.vpsScans.set(scanId, {
        categories,
        allServers,
        timestamp: Date.now(),
        expiresAt: Date.now() + (30 * 60 * 1000) // 30 دقيقة
      })
      
      // تنظيف البيانات القديمة تلقائياً
      setTimeout(() => {
        if (client.vpsScans.has(scanId)) {
          const data = client.vpsScans.get(scanId)
          if (Date.now() > data.expiresAt) {
            client.vpsScans.delete(scanId)
            console.log(`[VPS Scan] تم حذف البيانات القديمة: ${scanId}`)
          }
        }
      }, 31 * 60 * 1000) // تنظيف بعد 31 دقيقة

      // إنشاء الإحصائيات
      const statsEmbed = new MessageEmbed()
        .setTitle("📊 فحص شامل لسيرفرات الـ VPS")
        .setDescription(`تم فحص **${allServers.length}** سيرفر`)
        .addFields(
          { name: "👥 مع مالك محدد", value: `${categories.withOwner.length} سيرفر`, inline: true },
          { name: "⛔ موقوفة", value: `${categories.suspended.length} سيرفر`, inline: true },
          { name: "♾️ Infinity", value: `${categories.infinity.length} سيرفر`, inline: true },
          { name: "❓ بدون مالك", value: `${categories.noOwner.length} سيرفر`, inline: true },
          { name: "📦 المجموع", value: `${allServers.length} سيرفر`, inline: true }
        )
        .setColor("BLUE")
        .setTimestamp()

      // أزرار التصنيف
      const categoryButtons = new MessageActionRow().addComponents(
        new MessageButton()
          .setCustomId(`vps-scan-${scanId}-withOwner`)
          .setLabel(`👥 مع مالك (${categories.withOwner.length})`)
          .setStyle("PRIMARY"),
        new MessageButton()
          .setCustomId(`vps-scan-${scanId}-suspended`)
          .setLabel(`⛔ موقوفة (${categories.suspended.length})`)
          .setStyle("DANGER"),
        new MessageButton()
          .setCustomId(`vps-scan-${scanId}-infinity`)
          .setLabel(`♾️ Infinity (${categories.infinity.length})`)
          .setStyle("SUCCESS")
      )

      const extraButtons = new MessageActionRow().addComponents(
        new MessageButton()
          .setCustomId(`vps-scan-${scanId}-noOwner`)
          .setLabel(`❓ بدون مالك (${categories.noOwner.length})`)
          .setStyle("SECONDARY"),
        new MessageButton()
          .setCustomId(`vps-scan-${scanId}-all`)
          .setLabel(`📦 الكل (${allServers.length})`)
          .setStyle("PRIMARY")
      )

      await interaction.editReply({
        embeds: [statsEmbed],
        components: [categoryButtons, extraButtons]
      })

    } catch (error) {
      console.error("خطأ في scan-vps:", error)
      return await interaction.editReply({
        content: `❌ حدث خطأ: ${error.message}`,
      })
    }
  },
}

// وظيفة جلب جميع السيرفرات من Pterodactyl
async function getAllServersFromPterodactyl() {
  let allServers = []
  let page = 1
  let hasMore = true

  while (hasMore) {
    try {
      const response = await pterodactyl.get(`/api/application/servers?page=${page}&per_page=100`)
      
      if (response.data.data && response.data.data.length > 0) {
        allServers = [...allServers, ...response.data.data]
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

  return allServers
}

// معالج الأزرار
module.exports.handleButton = async (client, interaction, scanId, category, page = 0) => {
  await interaction.deferUpdate()

  try {
    // التحقق من وجود البيانات والصلاحية
    if (!client.vpsScans) {
      client.vpsScans = new Map()
    }
    
    const scanData = client.vpsScans.get(scanId)
    
    if (!scanData) {
      return await interaction.editReply({
        content: "❌ انتهت صلاحية البيانات، استخدم `/scan-vps` مرة أخرى",
        embeds: [],
        components: []
      })
    }
    
    // التحقق من انتهاء الصلاحية الزمنية
    if (scanData.expiresAt && Date.now() > scanData.expiresAt) {
      client.vpsScans.delete(scanId)
      return await interaction.editReply({
        content: "❌ انتهت صلاحية البيانات (مرت 30 دقيقة)، استخدم `/scan-vps` مرة أخرى",
        embeds: [],
        components: []
      })
    }

    let servers = []
    let title = ""
    let color = "BLUE"

    switch(category) {
      case "withOwner":
        servers = scanData.categories.withOwner
        title = "👥 سيرفرات مع مالك محدد"
        color = "BLUE"
        break
      case "suspended":
        servers = scanData.categories.suspended
        title = "⛔ سيرفرات موقوفة"
        color = "RED"
        break
      case "infinity":
        servers = scanData.categories.infinity
        title = "♾️ سيرفرات Infinity"
        color = "GREEN"
        break
      case "noOwner":
        servers = scanData.categories.noOwner
        title = "❓ سيرفرات بدون مالك"
        color = "GREY"
        break
      case "all":
        servers = scanData.allServers
        title = "📦 جميع السيرفرات"
        color = "PURPLE"
        break
    }

    if (servers.length === 0) {
      return await interaction.editReply({
        content: `❌ لا توجد سيرفرات في هذه الفئة: ${title}`,
        embeds: [],
        components: []
      })
    }

    // Pagination - 10 سيرفرات في الصفحة
    const itemsPerPage = 10
    const totalPages = Math.ceil(servers.length / itemsPerPage)
    const currentPage = Math.max(0, Math.min(page, totalPages - 1))
    const startIndex = currentPage * itemsPerPage
    const endIndex = startIndex + itemsPerPage
    const pageServers = servers.slice(startIndex, endIndex)

    // جلب معلومات المالكين من DB
    const dbServers = await Server.find({})
    const serverOwners = new Map()
    for (const dbServer of dbServers) {
      serverOwners.set(dbServer.serverId, dbServer.ownerId)
    }

    // إنشاء الوصف
    let description = `**الصفحة ${currentPage + 1} من ${totalPages}** (إجمالي: ${servers.length} سيرفر)\n\n`
    
    for (const server of pageServers) {
      const attr = server.attributes
      const limits = attr.limits
      
      const memory = limits.memory === 0 ? "♾️" : `${limits.memory}MB`
      const disk = limits.disk === 0 ? "♾️" : `${limits.disk}MB`
      const cpu = limits.cpu === 0 ? "♾️" : `${limits.cpu}%`
      
      const status = attr.suspended ? "⛔ موقوف" : "✅ نشط"
      const owner = serverOwners.has(attr.id.toString()) ? `<@${serverOwners.get(attr.id.toString())}>` : "❌ لا يوجد"
      
      description += `**${attr.name}** (ID: \`${attr.id}\`)\n`
      description += `├ 💾 RAM: ${memory} | 💿 Disk: ${disk} | ⚙️ CPU: ${cpu}\n`
      description += `├ الحالة: ${status} | المالك: ${owner}\n`
      description += `└─────────────────────\n`
    }

    // إنشاء Embed
    const embed = new MessageEmbed()
      .setTitle(title)
      .setDescription(description)
      .setColor(color)
      .setFooter({ text: `Scan ID: ${scanId}` })
      .setTimestamp()

    // أزرار Pagination
    const navButtons = new MessageActionRow().addComponents(
      new MessageButton()
        .setCustomId(`vps-page-${scanId}-${category}-${currentPage - 1}`)
        .setLabel("◀️ السابق")
        .setStyle("PRIMARY")
        .setDisabled(currentPage === 0),
      new MessageButton()
        .setCustomId(`vps-page-${scanId}-${category}-info`)
        .setLabel(`${currentPage + 1}/${totalPages}`)
        .setStyle("SECONDARY")
        .setDisabled(true),
      new MessageButton()
        .setCustomId(`vps-page-${scanId}-${category}-${currentPage + 1}`)
        .setLabel("▶️ التالي")
        .setStyle("PRIMARY")
        .setDisabled(currentPage >= totalPages - 1)
    )
    
    // أزرار العمليات الشاملة
    const bulkButtons = new MessageActionRow().addComponents(
      new MessageButton()
        .setCustomId(`vps-bulk-${scanId}-${category}-suspend`)
        .setLabel("⛔ إيقاف الكل")
        .setStyle("DANGER"),
      new MessageButton()
        .setCustomId(`vps-bulk-${scanId}-${category}-unsuspend`)
        .setLabel("✅ تفعيل الكل")
        .setStyle("SUCCESS"),
      new MessageButton()
        .setCustomId(`vps-bulk-${scanId}-${category}-delete`)
        .setLabel("🗑️ حذف الكل")
        .setStyle("DANGER"),
      new MessageButton()
        .setCustomId(`vps-scan-back-${scanId}`)
        .setLabel("🔙 رجوع")
        .setStyle("SECONDARY")
    )

    // أزرار التحكم - select menu (فقط إذا كان هناك سيرفرات)
    const components = [navButtons]
    
    if (pageServers.length > 0 && pageServers.length <= 25) {
      const selectOptions = pageServers.map(server => {
        const attr = server.attributes
        const status = attr.suspended ? "⛔" : "✅"
        const isInf = (attr.limits.memory === 0 || attr.limits.disk === 0 || attr.limits.cpu === 0) ? "♾️" : ""
        return {
          label: `${attr.name.substring(0, 90)}`,
          description: `ID: ${attr.id} | ${status} ${isInf}`.substring(0, 100),
          value: `vps-server-${attr.id}`
        }
      })

      const selectMenu = new MessageActionRow().addComponents(
        new MessageSelectMenu()
          .setCustomId(`vps-manage-${scanId}-${category}`)
          .setPlaceholder("اختر سيرفر للتحكم به")
          .addOptions(selectOptions)
      )
      components.push(selectMenu)
    }
    
    components.push(bulkButtons)

    await interaction.editReply({
      embeds: [embed],
      components: components
    })

  } catch (error) {
    console.error("خطأ في handleButton:", error)
    await interaction.editReply({
      content: `❌ حدث خطأ: ${error.message}`,
      components: []
    })
  }
}

// معالج Select Menu
module.exports.handleSelect = async (client, interaction, scanId, category) => {
  await interaction.deferUpdate()

  try {
    const serverId = interaction.values[0].replace("vps-server-", "")
    
    // جلب معلومات السيرفر من Pterodactyl
    const response = await pterodactyl.get(`/api/application/servers/${serverId}`)
    const server = response.data.attributes
    
    // جلب معلومات المالك من DB
    const dbServer = await Server.findOne({ serverId: serverId })
    const owner = dbServer ? `<@${dbServer.ownerId}>` : "غير محفوظ في قاعدة البيانات"

    const limits = server.limits
    const memory = limits.memory === 0 ? "♾️ Unlimited" : `${limits.memory}MB`
    const disk = limits.disk === 0 ? "♾️ Unlimited" : `${limits.disk}MB`
    const cpu = limits.cpu === 0 ? "♾️ Unlimited" : `${limits.cpu}%`

    const embed = new MessageEmbed()
      .setTitle(`🖥️ ${server.name}`)
      .setDescription(`**ID:** ${server.id}\n**UUID:** ${server.uuid}`)
      .addFields(
        { name: "👤 المالك", value: owner, inline: true },
        { name: "📊 الحالة", value: server.suspended ? "⛔ موقوف" : "✅ نشط", inline: true },
        { name: "💾 الذاكرة", value: memory, inline: true },
        { name: "💿 المساحة", value: disk, inline: true },
        { name: "⚙️ المعالج", value: cpu, inline: true },
        { name: "🔢 Node ID", value: server.node.toString(), inline: true }
      )
      .setColor(server.suspended ? "RED" : "GREEN")
      .setTimestamp()

    // أزرار التحكم
    const controlButtons = new MessageActionRow().addComponents(
      new MessageButton()
        .setCustomId(`vps-action-${serverId}-suspend`)
        .setLabel(server.suspended ? "✅ تفعيل" : "⛔ إيقاف")
        .setStyle(server.suspended ? "SUCCESS" : "DANGER"),
      new MessageButton()
        .setCustomId(`vps-action-${serverId}-delete`)
        .setLabel("🗑️ حذف")
        .setStyle("DANGER"),
      new MessageButton()
        .setCustomId(`vps-action-${serverId}-reinstall`)
        .setLabel("🔄 إعادة تثبيت")
        .setStyle("PRIMARY"),
      new MessageButton()
        .setCustomId(`vps-scan-${scanId}-${category}`)
        .setLabel("🔙 رجوع")
        .setStyle("SECONDARY")
    )

    await interaction.editReply({
      embeds: [embed],
      components: [controlButtons]
    })

  } catch (error) {
    console.error("خطأ في handleSelect:", error)
    await interaction.editReply({
      content: `❌ حدث خطأ: ${error.message}`,
      components: []
    })
  }
}

// معالج العمليات
module.exports.handleAction = async (client, interaction, serverId, action) => {
  await interaction.deferUpdate()

  try {
    let result = ""
    let actionEndpoint = ""
    
    switch(action) {
      case "suspend":
        await pterodactyl.post(`/api/application/servers/${serverId}/suspend`)
        result = "✅ تم إيقاف السيرفر بنجاح"
        break
        
      case "unsuspend":
        await pterodactyl.post(`/api/application/servers/${serverId}/unsuspend`)
        result = "✅ تم تفعيل السيرفر بنجاح"
        break
        
      case "delete":
        // تأكيد الحذف
        const confirmEmbed = new MessageEmbed()
          .setTitle("⚠️ تأكيد الحذف")
          .setDescription(`هل أنت متأكد من حذف السيرفر ID: **${serverId}**؟\n\n⚠️ هذا الإجراء لا يمكن التراجع عنه!`)
          .setColor("RED")
        
        const confirmButtons = new MessageActionRow().addComponents(
          new MessageButton()
            .setCustomId(`vps-delete-confirm-${serverId}`)
            .setLabel("✅ نعم، احذف")
            .setStyle("DANGER"),
          new MessageButton()
            .setCustomId(`vps-delete-cancel-${serverId}`)
            .setLabel("❌ إلغاء")
            .setStyle("SECONDARY")
        )
        
        return await interaction.editReply({
          embeds: [confirmEmbed],
          components: [confirmButtons]
        })
        
      case "reinstall":
        await pterodactyl.post(`/api/application/servers/${serverId}/reinstall`)
        result = "🔄 تم طلب إعادة التثبيت بنجاح"
        break
    }

    const embed = new MessageEmbed()
      .setTitle(result)
      .setDescription(`**Server ID:** ${serverId}`)
      .setColor("GREEN")
      .setTimestamp()

    await interaction.editReply({
      embeds: [embed],
      components: []
    })

  } catch (error) {
    console.error("خطأ في handleAction:", error)
    await interaction.editReply({
      content: `❌ حدث خطأ: ${error.response?.data?.errors?.[0]?.detail || error.message}`,
      embeds: [],
      components: []
    })
  }
}

// معالج العمليات الشاملة
module.exports.handleBulkAction = async (client, interaction, scanId, category, action) => {
  await interaction.deferUpdate()

  try {
    const scanData = client.vpsScans.get(scanId)
    
    if (!scanData) {
      return await interaction.editReply({
        content: "❌ انتهت صلاحية البيانات",
        components: []
      })
    }

    let servers = scanData.categories[category] || []
    
    if (servers.length === 0) {
      return await interaction.editReply({
        content: "❌ لا توجد سيرفرات في هذه الفئة",
        components: []
      })
    }

    // تأكيد العملية
    const confirmEmbed = new MessageEmbed()
      .setTitle("⚠️ تأكيد العملية")
      .setDescription(`هل أنت متأكد من ${action === 'suspend' ? 'إيقاف' : action === 'unsuspend' ? 'تفعيل' : 'حذف'} **${servers.length}** سيرفر؟`)
      .setColor("ORANGE")

    const confirmButtons = new MessageActionRow().addComponents(
      new MessageButton()
        .setCustomId(`vps-bulk-confirm-${scanId}-${category}-${action}`)
        .setLabel("✅ تأكيد")
        .setStyle("DANGER"),
      new MessageButton()
        .setCustomId(`vps-scan-${scanId}-${category}`)
        .setLabel("❌ إلغاء")
        .setStyle("SECONDARY")
    )

    await interaction.editReply({
      embeds: [confirmEmbed],
      components: [confirmButtons]
    })

  } catch (error) {
    console.error("خطأ في handleBulkAction:", error)
    await interaction.editReply({
      content: `❌ حدث خطأ: ${error.message}`,
      components: []
    })
  }
}

// تنفيذ العملية الشاملة
module.exports.executeBulkAction = async (client, interaction, scanId, category, action) => {
  await interaction.deferUpdate()

  try {
    const scanData = client.vpsScans.get(scanId)
    
    if (!scanData) {
      return await interaction.editReply({
        content: "❌ انتهت صلاحية البيانات",
        components: []
      })
    }

    let servers = scanData.categories[category] || []
    
    let successCount = 0
    let failCount = 0

    const progressEmbed = new MessageEmbed()
      .setTitle("⏳ جاري التنفيذ...")
      .setDescription(`معالجة ${servers.length} سيرفر...`)
      .setColor("BLUE")

    await interaction.editReply({
      embeds: [progressEmbed],
      components: []
    })

    for (const server of servers) {
      const serverId = server.attributes.id
      
      try {
        switch(action) {
          case "suspend":
            await pterodactyl.post(`/api/application/servers/${serverId}/suspend`)
            break
          case "unsuspend":
            await pterodactyl.post(`/api/application/servers/${serverId}/unsuspend`)
            break
          case "delete":
            await pterodactyl.delete(`/api/application/servers/${serverId}`)
            await Server.deleteOne({ serverId: serverId.toString() })
            break
        }
        successCount++
      } catch (error) {
        console.error(`فشل في معالجة السيرفر ${serverId}:`, error.message)
        failCount++
      }
    }

    const resultEmbed = new MessageEmbed()
      .setTitle("✅ اكتملت العملية")
      .addFields(
        { name: "✅ نجح", value: `${successCount}`, inline: true },
        { name: "❌ فشل", value: `${failCount}`, inline: true },
        { name: "📊 الإجمالي", value: `${servers.length}`, inline: true }
      )
      .setColor("GREEN")
      .setTimestamp()

    await interaction.editReply({
      embeds: [resultEmbed],
      components: []
    })

  } catch (error) {
    console.error("خطأ في executeBulkAction:", error)
    await interaction.editReply({
      content: `❌ حدث خطأ: ${error.message}`,
      components: []
    })
  }
}
