const axios = require("axios")
const { MessageEmbed, MessageActionRow, MessageSelectMenu, MessageButton } = require("discord.js")
const Server = require("../../schema/create-server")
const Plan = require("../../schema/planSchema")
const Egg = require("../../schema/eggSchema")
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
  name: "give-server",
  description: "إعطاء سيرفر لمستخدم",
  options: [
    {
      name: "user",
      description: "المستخدم (منشن)",
      type: 6, // USER type
      required: true,
    },
    {
      name: "memory",
      description: "الذاكرة (MB) - اختياري إذا أردت اختيار من البلانات",
      type: 4,
      required: false,
    },
    {
      name: "disk",
      description: "المساحة (MB) - اختياري",
      type: 4,
      required: false,
    },
    {
      name: "cpu",
      description: "المعالج (%) - اختياري",
      type: 4,
      required: false,
    },
    {
      name: "duration",
      description: "المدة بالأيام - اختياري (افتراضي 30، اكتب 0 للا نهائي)",
      type: 4,
      required: false,
    },
  ],
  run: async (client, interaction) => {
    // التحقق من صلاحيات الأونر
    if (interaction.user.id !== config.ownerId) {
      return await interaction.reply({
        content: `❌ لا يمكن استخدام هذا الأمر`,
        ephemeral: true,
      })
    }

    const targetUser = interaction.options.getUser("user")
    const memory = interaction.options.getInteger("memory")
    const disk = interaction.options.getInteger("disk")
    const cpu = interaction.options.getInteger("cpu")
    const duration = interaction.options.getInteger("duration")

    // إذا لم يتم إدخال المواصفات، عرض select menu للبلانات
    if (!memory || !disk || !cpu) {
      return await showPlanSelection(interaction, targetUser, duration)
    }

    // إذا تم إدخال المواصفات، عرض خيارات الإنشاء
    return await showServerOptions(interaction, targetUser, memory, disk, cpu, duration)
  },
}

// ===== وظيفة عرض خيارات السيرفر (فحص + وقت) =====
async function showServerOptions(interaction, targetUser, memory, disk, cpu, duration) {
  await interaction.deferReply({ ephemeral: true })

  try {
    // حفظ البيانات مؤقتاً في interaction.client
    const giveId = `give-${Date.now()}`
    if (!interaction.client.giveRequests) {
      interaction.client.giveRequests = new Map()
    }
    
    interaction.client.giveRequests.set(giveId, {
      targetUserId: targetUser.id,
      memory: memory,
      disk: disk,
      cpu: cpu,
      duration: duration,
      timestamp: Date.now(),
      expiresAt: Date.now() + (5 * 60 * 1000) // 5 دقائق
    })

    const embed = new MessageEmbed()
      .setTitle("⚙️ إعدادات السيرفر")
      .setDescription(
        `**المستخدم:** ${targetUser}\n` +
        `**المواصفات:** ${memory}MB RAM | ${disk}MB Disk | ${cpu}% CPU\n` +
        `**المدة:** ${duration ? `${duration} يوم` : 'سيتم السؤال لاحقاً'}\n\n` +
        `الرجاء اختيار إعدادات الفحص:`
      )
      .setColor("BLUE")

    const scanRow = new MessageActionRow().addComponents(
      new MessageButton()
        .setCustomId(`give-${giveId}-scan-yes`)
        .setLabel("✅ فحص عادي")
        .setStyle("SUCCESS"),
      new MessageButton()
        .setCustomId(`give-${giveId}-scan-skip`)
        .setLabel("⚠️ تخطي جميع الفحوصات")
        .setStyle("DANGER"),
      new MessageButton()
        .setCustomId(`give-${giveId}-cancel`)
        .setLabel("❌ إلغاء")
        .setStyle("SECONDARY")
    )

    return interaction.editReply({ 
      embeds: [embed], 
      components: [scanRow] 
    })
  } catch (error) {
    console.error("خطأ في عرض خيارات السيرفر:", error)
    return interaction.editReply({
      content: `❌ حدث خطأ: ${error.message}`,
    })
  }
}

// ===== وظيفة عرض select menu للبلانات =====
async function showPlanSelection(interaction, targetUser, duration) {
  await interaction.deferReply({ ephemeral: true })

  try {
    // جلب جميع البلانات النشطة
    const plans = await Plan.find({ 
      guildId: interaction.guild.id, 
      isActive: true 
    }).limit(25) // Discord limit

    if (!plans || plans.length === 0) {
      return interaction.editReply({
        content: "❌ لا توجد بلانات متاحة! استخدم `/add-plans` لإضافة بلان أولاً.",
      })
    }

    // إنشاء options للـ select menu
    const selectOptions = plans.map((plan) => ({
      label: plan.name,
      description: `${plan.memory}MB RAM | ${plan.disk}MB Disk | ${plan.cpu}% CPU`,
      value: `give-plan-${plan.planId}-${targetUser.id}-${duration}`,
    }))

    const selectMenu = new MessageActionRow().addComponents(
      new MessageSelectMenu()
        .setCustomId("give-server-plan-select")
        .setPlaceholder("اختر البلان المناسب")
        .addOptions(selectOptions)
    )

    const embed = new MessageEmbed()
      .setTitle("📦 اختر البلان لإعطائه")
      .setDescription(`**المستخدم:** ${targetUser}\n**المدة:** ${duration} يوم\n\nاختر البلان من القائمة أدناه:`)
      .setColor("GOLD")
      .setFooter({ text: "يمكنك أيضاً كتابة المواصفات يدوياً في الأمر" })

    return interaction.editReply({ 
      embeds: [embed], 
      components: [selectMenu] 
    })
  } catch (error) {
    console.error("خطأ في عرض البلانات:", error)
    return interaction.editReply({
      content: `❌ حدث خطأ: ${error.message}`,
    })
  }
}

// ===== وظيفة إنشاء السيرفر مباشرة =====
async function createServerDirectly(interaction, targetUser, memory, disk, cpu, duration) {
  await interaction.deferReply({ ephemeral: true })

  try {
    // البحث عن حساب المستخدم في Pterodactyl - استخدام targetUser.id بدلاً من e192
    const userAccount = await UserAccount.findOne({ discordUserId: targetUser.id })
    
    let pterodactylUserId
    if (userAccount) {
      pterodactylUserId = userAccount.pterodactylUserId
    } else {
      // البحث في Pterodactyl مباشرة - استخدام targetUser.id
      const searchUrl = `/api/application/users?filter[username]=${encodeURIComponent(targetUser.id)}`
      const usersResponse = await pterodactyl.get(searchUrl)

      if (!usersResponse.data.data || usersResponse.data.data.length === 0) {
        return await interaction.editReply({
          content: `❌ المستخدم ${targetUser} ليس لديه حساب! اطلب منه استخدام زر 'إنشاء حساب' أولاً.`,
        })
      }
      pterodactylUserId = usersResponse.data.data[0].attributes.id
    }

    // جلب allocation متاح
    const allAllocations = await getAllAvailableAllocations(3) // Node ID 3
    const availableAllocation = allAllocations.find((a) => a.attributes.assigned === false)

    if (!availableAllocation) {
      return await interaction.editReply({
        content: "❌ لا توجد منافذ متاحة حالياً في Node 3",
      })
    }

    // حساب عدد السيرفرات الموجودة لهذا المستخدم لإنشاء اسم فريد
    const existingServers = await Server.countDocuments({ ownerId: targetUser.id })
    const serverNumber = existingServers + 1
    
    // إنشاء اسم السيرفر: اسم-البلان-رقم أو Custom-رقم
    const serverName = `Custom-${serverNumber}`

    // إنشاء السيرفر في Pterodactyl
    const serverResponse = await pterodactyl.post("/api/application/servers", {
      name: serverName,
      user: pterodactylUserId,
      egg: 15, // Node.js egg ID
      docker_image: "ghcr.io/ptero-eggs/yolks:nodejs_22",
      startup:
        'if [[ -d .git ]] && [[ {{AUTO_UPDATE}} == "1" ]]; then git pull; fi; if [[ ! -z ${NODE_PACKAGES} ]]; then /usr/local/bin/npm install ${NODE_PACKAGES}; fi; if [[ ! -z ${UNNODE_PACKAGES} ]]; then /usr/local/bin/npm uninstall ${UNNODE_PACKAGES}; fi; if [ -f /home/container/package.json ]; then /usr/local/bin/npm install; fi; /usr/local/bin/node "/home/container/${MAIN_FILE}" ${NODE_ARGS}',
      environment: {
        MAIN_FILE: "index.js",
        AUTO_UPDATE: "0",
        USER_UPLOAD: "0",
        NODE_VERSION: "22",
      },
      limits: {
        memory: memory,
        swap: 0,
        disk: disk,
        io: 500,
        cpu: cpu,
      },
      feature_limits: {
        databases: 0,
        backups: 2,
      },
      allocation: {
        default: availableAllocation.attributes.id,
      },
    })

    const serverId = serverResponse.data.attributes.id

    // حفظ في قاعدة البيانات
    const existingServer = await Server.findOne({ serverId: serverId })
    if (existingServer) {
      await Server.deleteOne({ serverId: serverId })
    }

    const newServer = new Server({
      serverId: serverId,
      name: serverName,
      ownerId: targetUser.id,
      pterodactylUserId: pterodactylUserId,
      expiresAt: new Date(Date.now() + duration * 24 * 60 * 60 * 1000),
      status: "active",
    })

    try {
      await newServer.save()
    } catch (error) {
      if (error.code === 11000) {
        await Server.deleteOne({ serverId: serverId })
        await newServer.save()
      } else {
        throw error
      }
    }

    // إرسال رسالة للمستخدم
    try {
      await targetUser.send({
        embeds: [
          new MessageEmbed()
            .setTitle("🎉 تم إعطاؤك سيرفر جديد!")
            .setDescription(`تم إنشاء سيرفر **${serverName}** لك من قبل ${interaction.user}`)
            .addFields(
              { name: "💾 المواصفات", value: `${memory}MB RAM | ${disk}MB Disk | ${cpu}% CPU`, inline: false },
              { name: "⏳ المدة", value: `${duration} يوم`, inline: true },
              { name: "🔗 رابط الاستضافة", value: `[اضغط هنا](${config.pterodactyl.url})`, inline: false }
            )
            .setColor("GREEN")
            .setTimestamp()
        ],
      })
    } catch (e) {
      console.log("لا يمكن إرسال رسالة خاصة للمستخدم")
    }

    // رد على الأمر
    const embed = new MessageEmbed()
      .setTitle("✅ تم إعطاء السيرفر بنجاح")
      .addFields(
        { name: "👤 المستخدم", value: `${targetUser}`, inline: true },
        { name: "🖥️ اسم السيرفر", value: serverName, inline: false },
        { name: "💾 المواصفات", value: `${memory}MB RAM | ${disk}MB Disk | ${cpu}% CPU`, inline: false },
        { name: "⏳ المدة", value: `${duration} يوم`, inline: true },
        { name: "🆔 Server ID", value: serverId.toString(), inline: true }
      )
      .setColor("GREEN")
      .setTimestamp()

    await interaction.editReply({ embeds: [embed] })

    // إرسال لوق
    const logChannel = client.channels.cache.get("1280666819274870874")
    if (logChannel) {
      const logEmbed = new MessageEmbed()
        .setTitle("🎁 تم إعطاء سيرفر")
        .setDescription(`${interaction.user} أعطى سيرفر **${serverName}** لـ ${targetUser}`)
        .addFields(
          { name: "المواصفات", value: `${memory}MB RAM | ${disk}MB Disk | ${cpu}% CPU` },
          { name: "المدة", value: `${duration} يوم` }
        )
        .setColor("GOLD")
        .setTimestamp()
      
      await logChannel.send({ embeds: [logEmbed] })
    }
  } catch (error) {
    console.error("خطأ في إنشاء السيرفر:", error)
    return await interaction.editReply({
      content: `❌ حدث خطأ: ${error.response?.data?.errors?.[0]?.detail || error.message}`,
    })
  }
}

// ===== وظيفة إنشاء السيرفر من البلان =====
async function createServerFromPlan(client, interaction, planId, targetUserId, duration) {
  await interaction.deferUpdate()

  try {
    // جلب المستخدم المستهدف - استخدام targetUserId بدلاً من e192
    const targetUser = await client.users.fetch(targetUserId)
    
    // جلب البلان
    const plan = await Plan.findOne({ planId: planId })

    if (!plan) {
      return await interaction.followUp({
        content: "❌ البلان غير موجود!",
        ephemeral: true,
      })
    }

    // البحث عن حساب المستخدم - استخدام targetUserId
    const userAccount = await UserAccount.findOne({ discordUserId: targetUserId })
    
    let pterodactylUserId
    if (userAccount) {
      pterodactylUserId = userAccount.pterodactylUserId
    } else {
      const searchUrl = `/api/application/users?filter[username]=${encodeURIComponent(targetUserId)}`
      const usersResponse = await pterodactyl.get(searchUrl)

      if (!usersResponse.data.data || usersResponse.data.data.length === 0) {
        return await interaction.followUp({
          content: `❌ المستخدم ${targetUser} ليس لديه حساب!`,
          ephemeral: true,
        })
      }
      pterodactylUserId = usersResponse.data.data[0].attributes.id
    }

    // جلب Egg data
    const egg = await Egg.findOne({ eggId: plan.eggId, guildId: interaction.guild.id })
    if (!egg) {
      return await interaction.followUp({
        content: "❌ بيانات Egg غير موجودة للبلان!",
        ephemeral: true,
      })
    }

    // جلب allocation متاح
    const allAllocations = await getAllAvailableAllocations(plan.nodeId || 3)
    const availableAllocation = allAllocations.find((a) => a.attributes.assigned === false)

    if (!availableAllocation) {
      return await interaction.followUp({
        content: `❌ لا توجد منافذ متاحة في Node ${plan.nodeId || 3}`,
        ephemeral: true,
      })
    }

    // حساب عدد السيرفرات لهذا البلان لهذا المستخدم
    const existingServersCount = await Server.countDocuments({ 
      ownerId: targetUserId,
      name: { $regex: `^${plan.name}-` }
    })
    const serverNumber = existingServersCount + 1
    
    // تحويل environment من Map لـ Object
    const environment = {}
    if (egg.environment) {
      if (egg.environment instanceof Map) {
        egg.environment.forEach((value, key) => {
          environment[key] = value
        })
      } else {
        Object.assign(environment, egg.environment)
      }
    }

    // إنشاء اسم السيرفر: اسم-البلان-رقم
    const serverName = `${plan.name}-${serverNumber}`

    // إنشاء السيرفر
    const serverResponse = await pterodactyl.post("/api/application/servers", {
      name: serverName,
      user: pterodactylUserId,
      egg: plan.eggId,
      docker_image: egg.dockerImage,
      startup: egg.startup,
      environment: environment,
      limits: {
        memory: plan.memory,
        swap: 0,
        disk: plan.disk,
        io: 500,
        cpu: plan.cpu,
      },
      feature_limits: {
        databases: plan.databases || 0,
        backups: plan.backups || 2,
      },
      allocation: {
        default: availableAllocation.attributes.id,
      },
    })

    const serverId = serverResponse.data.attributes.id

    // حفظ في قاعدة البيانات
    const existingServer = await Server.findOne({ serverId: serverId })
    if (existingServer) {
      await Server.deleteOne({ serverId: serverId })
    }

    const newServer = new Server({
      serverId: serverId,
      name: serverName,
      ownerId: targetUserId,
      pterodactylUserId: pterodactylUserId,
      expiresAt: new Date(Date.now() + duration * 24 * 60 * 60 * 1000),
      status: "active",
    })

    try {
      await newServer.save()
    } catch (error) {
      if (error.code === 11000) {
        await Server.deleteOne({ serverId: serverId })
        await newServer.save()
      } else {
        throw error
      }
    }

    // إرسال رسالة للمستخدم
    try {
      await targetUser.send({
        embeds: [
          new MessageEmbed()
            .setTitle("🎉 تم إعطاؤك سيرفر جديد!")
            .setDescription(`تم إنشاء سيرفر **${plan.name}** لك من قبل ${interaction.user}`)
            .addFields(
              { name: "📦 البلان", value: plan.name, inline: true },
              { name: "💾 المواصفات", value: `${plan.memory}MB RAM | ${plan.disk}MB Disk | ${plan.cpu}% CPU`, inline: false },
              { name: "⏳ المدة", value: `${duration} يوم`, inline: true },
              { name: "🔗 رابط الاستضافة", value: `[اضغط هنا](${config.pterodactyl.url})`, inline: false }
            )
            .setColor("GREEN")
            .setTimestamp()
        ],
      })
    } catch (e) {
      console.log("لا يمكن إرسال رسالة خاصة للمستخدم")
    }

    // رد على الأمر
    const embed = new MessageEmbed()
      .setTitle("✅ تم إعطاء السيرفر بنجاح")
      .addFields(
        { name: "👤 المستخدم", value: `${targetUser}`, inline: true },
        { name: "📦 البلان", value: plan.name, inline: true },
        { name: "🖥️ اسم السيرفر", value: serverName, inline: false },
        { name: "💾 المواصفات", value: `${plan.memory}MB RAM | ${plan.disk}MB Disk | ${plan.cpu}% CPU`, inline: false },
        { name: "⏳ المدة", value: `${duration} يوم`, inline: true },
        { name: "🆔 Server ID", value: serverId.toString(), inline: true }
      )
      .setColor("GREEN")
      .setTimestamp()

    await interaction.followUp({ embeds: [embed], ephemeral: true })

    // إرسال لوق
    const logChannel = client.channels.cache.get("1280666819274870874")
    if (logChannel) {
      const logEmbed = new MessageEmbed()
        .setTitle("🎁 تم إعطاء سيرفر من بلان")
        .setDescription(`${interaction.user} أعطى سيرفر ${plan.name} لـ ${targetUser}`)
        .addFields(
          { name: "اسم السيرفر", value: serverName },
          { name: "المواصفات", value: `${plan.memory}MB RAM | ${plan.disk}MB Disk | ${plan.cpu}% CPU` },
          { name: "المدة", value: `${duration} يوم` }
        )
        .setColor("GOLD")
        .setTimestamp()
      
      await logChannel.send({ embeds: [logEmbed] })
    }
  } catch (error) {
    console.error("خطأ في إنشاء السيرفر من البلان:", error)
    return await interaction.followUp({
      content: `❌ حدث خطأ: ${error.response?.data?.errors?.[0]?.detail || error.message}`,
      ephemeral: true,
    })
  }
}

// ===== وظيفة مساعدة لجلب allocations =====
async function getAllAvailableAllocations(nodeId) {
  let allAllocations = []
  let page = 1
  let hasMore = true

  while (hasMore) {
    try {
      const response = await pterodactyl.get(`/api/application/nodes/${nodeId}/allocations?page=${page}`)
      allAllocations = [...allAllocations, ...response.data.data]

      if (response.data.meta.pagination.current_page >= response.data.meta.pagination.total_pages) {
        hasMore = false
      } else {
        page++
      }
    } catch (error) {
      console.error("خطأ في جلب allocations:", error)
      hasMore = false
    }
  }

  return allAllocations
}

// ===== تصدير الوظيفة للاستخدام في index.js =====
module.exports.handlePlanSelect = createServerFromPlan

// ===== معالج أزرار خيارات الفحص =====
module.exports.handleScanOption = async (client, interaction, giveId, skipScans) => {
  await interaction.deferUpdate()

  try {
    if (!client.giveRequests) {
      client.giveRequests = new Map()
    }
    
    const giveData = client.giveRequests.get(giveId)
    
    if (!giveData) {
      return await interaction.editReply({
        content: "❌ انتهت صلاحية الطلب، استخدم `/give-server` مرة أخرى",
        embeds: [],
        components: []
      })
    }

    // حفظ خيار الفحص
    giveData.skipAllScans = skipScans
    client.giveRequests.set(giveId, giveData)

    // عرض خيارات الوقت
    const embed = new MessageEmbed()
      .setTitle("⏰ إعدادات الوقت")
      .setDescription(
        `**المستخدم:** <@${giveData.targetUserId}>\n` +
        `**المواصفات:** ${giveData.memory}MB RAM | ${giveData.disk}MB Disk | ${giveData.cpu}% CPU\n` +
        `**الفحص:** ${skipScans ? '❌ معطل (بدون فحص +18)' : '✅ مفعّل'}\n\n` +
        `الرجاء اختيار إعدادات الوقت:`
      )
      .setColor("ORANGE")

    const timeRow = new MessageActionRow().addComponents(
      new MessageButton()
        .setCustomId(`give-${giveId}-time-monitor`)
        .setLabel("⏰ مع مراقبة وقت")
        .setStyle("PRIMARY"),
      new MessageButton()
        .setCustomId(`give-${giveId}-time-infinite`)
        .setLabel("♾️ لا نهائي (بدون مراقبة)")
        .setStyle("SUCCESS")
    )

    await interaction.editReply({
      embeds: [embed],
      components: [timeRow]
    })

  } catch (error) {
    console.error("خطأ في handleScanOption:", error)
    await interaction.editReply({
      content: `❌ حدث خطأ: ${error.message}`,
      components: []
    })
  }
}

// ===== معالج أزرار خيارات الوقت =====
module.exports.handleTimeOption = async (client, interaction, giveId, monitorTime) => {
  await interaction.deferUpdate()

  try {
    const giveData = client.giveRequests.get(giveId)
    
    if (!giveData) {
      return await interaction.editReply({
        content: "❌ انتهت صلاحية الطلب",
        embeds: [],
        components: []
      })
    }

    giveData.monitorTime = monitorTime
    client.giveRequests.set(giveId, giveData)

    if (monitorTime) {
      // إذا كان هناك duration محدد، استخدمه، وإلا اطلب إدخال
      if (giveData.duration && giveData.duration > 0) {
        // إنشاء السيرفر مباشرة
        await executeServerCreation(client, interaction, giveId, giveData.duration)
      } else {
        // طلب إدخال عدد الأيام
        const embed = new MessageEmbed()
          .setTitle("⏰ تحديد المدة")
          .setDescription(
            `**المستخدم:** <@${giveData.targetUserId}>\n\n` +
            `الرجاء الرد برسالة تحتوي على **عدد الأيام**\n` +
            `مثال: \`30\` لإضافة 30 يوم\n\n` +
            `⚠️ لديك 60 ثانية للرد`
          )
          .setColor("GOLD")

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

          await message.delete().catch(() => {})
          await executeServerCreation(client, interaction, giveId, days)
        })

        collector.on('end', async (collected) => {
          if (collected.size === 0) {
            await interaction.editReply({
              content: "❌ انتهى الوقت",
              embeds: [],
              components: []
            })
            client.giveRequests.delete(giveId)
          }
        })
      }
    } else {
      // لا نهائي - إنشاء السيرفر مباشرة بدون وقت
      await executeServerCreation(client, interaction, giveId, 0)
    }

  } catch (error) {
    console.error("خطأ في handleTimeOption:", error)
    await interaction.editReply({
      content: `❌ حدث خطأ: ${error.message}`,
      components: []
    })
  }
}

// ===== تنفيذ إنشاء السيرفر =====
async function executeServerCreation(client, interaction, giveId, days) {
  const giveData = client.giveRequests.get(giveId)
  
  if (!giveData) {
    return await interaction.editReply({
      content: "❌ انتهت صلاحية الطلب",
      embeds: [],
      components: []
    })
  }

  const progressEmbed = new MessageEmbed()
    .setTitle("⏳ جاري إنشاء السيرفر...")
    .setColor("BLUE")

  await interaction.editReply({
    embeds: [progressEmbed],
    components: []
  })

  try {
    const targetUser = await client.users.fetch(giveData.targetUserId)
    
    // البحث عن حساب المستخدم
    const userAccount = await UserAccount.findOne({ discordUserId: giveData.targetUserId })
    
    let pterodactylUserId
    if (userAccount) {
      pterodactylUserId = userAccount.pterodactylUserId
    } else {
      const searchUrl = `/api/application/users?filter[username]=${encodeURIComponent(giveData.targetUserId)}`
      const usersResponse = await pterodactyl.get(searchUrl)

      if (!usersResponse.data.data || usersResponse.data.data.length === 0) {
        return await interaction.editReply({
          content: `❌ المستخدم ${targetUser} ليس لديه حساب! اطلب منه استخدام زر 'إنشاء حساب' أولاً.`,
          embeds: [],
          components: []
        })
      }
      pterodactylUserId = usersResponse.data.data[0].attributes.id
    }

    // جلب allocation متاح
    const allAllocations = await getAllAvailableAllocations(3)
    const availableAllocation = allAllocations.find((a) => a.attributes.assigned === false)

    if (!availableAllocation) {
      return await interaction.editReply({
        content: "❌ لا توجد منافذ متاحة حالياً في Node 3",
        embeds: [],
        components: []
      })
    }

    const existingServers = await Server.countDocuments({ ownerId: giveData.targetUserId })
    const serverNumber = existingServers + 1
    const serverName = `Custom-${serverNumber}`

    // إنشاء السيرفر في Pterodactyl
    const serverResponse = await pterodactyl.post("/api/application/servers", {
      name: serverName,
      user: pterodactylUserId,
      egg: 15,
      docker_image: "ghcr.io/ptero-eggs/yolks:nodejs_22",
      startup:
        'if [[ -d .git ]] && [[ {{AUTO_UPDATE}} == "1" ]]; then git pull; fi; if [[ ! -z ${NODE_PACKAGES} ]]; then /usr/local/bin/npm install ${NODE_PACKAGES}; fi; if [[ ! -z ${UNNODE_PACKAGES} ]]; then /usr/local/bin/npm uninstall ${UNNODE_PACKAGES}; fi; if [ -f /home/container/package.json ]; then /usr/local/bin/npm install; fi; /usr/local/bin/node "/home/container/${MAIN_FILE}" ${NODE_ARGS}',
      environment: {
        MAIN_FILE: "index.js",
        AUTO_UPDATE: "0",
        USER_UPLOAD: "0",
        NODE_VERSION: "22",
      },
      limits: {
        memory: giveData.memory,
        swap: 0,
        disk: giveData.disk,
        io: 500,
        cpu: giveData.cpu,
      },
      feature_limits: {
        databases: 0,
        backups: 2,
      },
      allocation: {
        default: availableAllocation.attributes.id,
      },
    })

    const serverId = serverResponse.data.attributes.id

    // حفظ في قاعدة البيانات
    const existingServer = await Server.findOne({ serverId: serverId })
    if (existingServer) {
      await Server.deleteOne({ serverId: serverId })
    }

    const newServer = new Server({
      serverId: serverId,
      name: serverName,
      ownerId: giveData.targetUserId,
      pterodactylUserId: pterodactylUserId.toString(),
      expiresAt: giveData.monitorTime && days > 0 ? new Date(Date.now() + days * 24 * 60 * 60 * 1000) : null,
      status: "active",
      enableProtection: !giveData.skipAllScans,
      skipAllScans: giveData.skipAllScans,
      monitorTime: giveData.monitorTime
    })

    try {
      await newServer.save()
    } catch (error) {
      if (error.code === 11000) {
        await Server.deleteOne({ serverId: serverId })
        await newServer.save()
      } else {
        throw error
      }
    }

    // إرسال رسالة للمستخدم
    try {
      await targetUser.send({
        embeds: [
          new MessageEmbed()
            .setTitle("🎉 تم إعطاؤك سيرفر جديد!")
            .setDescription(`تم إنشاء سيرفر **${serverName}** لك من قبل ${interaction.user}`)
            .addFields(
              { name: "💾 المواصفات", value: `${giveData.memory}MB RAM | ${giveData.disk}MB Disk | ${giveData.cpu}% CPU`, inline: false },
              { name: "🛡️ الفحص", value: giveData.skipAllScans ? '❌ معطل تماماً' : '✅ مفعّل', inline: true },
              { name: "⏰ المدة", value: giveData.monitorTime ? `${days} يوم` : '♾️ لا نهائي', inline: true },
              { name: "🔗 رابط الاستضافة", value: `[اضغط هنا](${config.pterodactyl.url})`, inline: false }
            )
            .setColor("GREEN")
            .setTimestamp()
        ],
      })
    } catch (e) {
      console.log("لا يمكن إرسال رسالة خاصة للمستخدم")
    }

    // رد على الأمر
    const embed = new MessageEmbed()
      .setTitle("✅ تم إعطاء السيرفر بنجاح")
      .addFields(
        { name: "👤 المستخدم", value: `${targetUser}`, inline: true },
        { name: "🖥️ اسم السيرفر", value: serverName, inline: false },
        { name: "💾 المواصفات", value: `${giveData.memory}MB RAM | ${giveData.disk}MB Disk | ${giveData.cpu}% CPU`, inline: false },
        { name: "🛡️ الفحص", value: giveData.skipAllScans ? '❌ معطل تماماً' : '✅ مفعّل', inline: true },
        { name: "⏰ المدة", value: giveData.monitorTime ? `${days} يوم` : '♾️ لا نهائي', inline: true },
        { name: "🆔 Server ID", value: serverId.toString(), inline: true }
      )
      .setColor("GREEN")
      .setTimestamp()

    await interaction.editReply({ embeds: [embed], components: [] })

    // حذف البيانات المؤقتة
    client.giveRequests.delete(giveId)

  } catch (error) {
    console.error("خطأ في إنشاء السيرفر:", error)
    return await interaction.editReply({
      content: `❌ حدث خطأ: ${error.response?.data?.errors?.[0]?.detail || error.message}`,
      embeds: [],
      components: []
    })
  }
}

// ===== معالج إلغاء الإنشاء =====
module.exports.handleGiveCancel = async (client, interaction, giveId) => {
  await interaction.deferUpdate()
  
  if (!client.giveRequests) {
    client.giveRequests = new Map()
  }
  
  client.giveRequests.delete(giveId)
  
  await interaction.editReply({
    content: "❌ تم إلغاء عملية إنشاء السيرفر",
    embeds: [],
    components: []
  })
}

