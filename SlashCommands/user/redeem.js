const Gift = require('../../schema/giftSchema');
const Plan = require('../../schema/planSchema');
const Egg = require('../../schema/eggSchema');
const UserAccount = require('../../schema/userAccountSchema');
const Server = require('../../schema/create-server');
const { MessageEmbed } = require('discord.js');
const config = require('../../config.json');
const axios = require('axios');

const pterodactyl = axios.create({
  baseURL: config.pterodactyl.url,
  headers: {
    Authorization: `Bearer ${config.pterodactyl.apiKey}`,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
});

async function getAllAvailableAllocations(nodeId) {
  let allAllocations = [];
  let page = 1;
  let hasMore = true;

  while (hasMore) {
    try {
      const response = await pterodactyl.get(`/api/application/nodes/${nodeId}/allocations?page=${page}`);
      allAllocations = [...allAllocations, ...response.data.data];
      if (response.data.meta.pagination.current_page >= response.data.meta.pagination.total_pages) {
        hasMore = false;
      } else {
        page++;
      }
    } catch (error) {
      console.error('Error fetching allocations:', error);
      hasMore = false;
    }
  }
  return allAllocations;
}

module.exports = {
  name: 'redeem',
  description: 'استخدام كود هدية',
  options: [{ name: 'code', description: 'كود الهدية', type: 3, required: true }],
  run: async (client, interaction) => {
    await interaction.deferReply({ ephemeral: true });

    const code = interaction.options.getString('code').toUpperCase();

    const gift = await Gift.findOne({ code: code });
    if (!gift) {
      return interaction.editReply({ content: '❌ كود الهدية غير صحيح!' });
    }

    if (gift.isUsed) {
      return interaction.editReply({ content: '❌ هذا الكود مستخدم مسبقاً!' });
    }

    const account = await UserAccount.findOne({ discordUserId: interaction.user.id });
    if (!account) {
      return interaction.editReply({ content: '❌ ليس لديك حساب! استخدم زر "إنشاء حساب" أولاً.' });
    }

    const plan = await Plan.findOne({ planId: gift.planId });
    if (!plan) {
      return interaction.editReply({ content: '❌ الباقة غير موجودة!' });
    }

    try {
      const duration = gift.durationType === 'weekly' ? plan.weeklyDuration : plan.monthlyDuration;

      const egg = await Egg.findOne({ eggId: plan.eggId, guildId: interaction.guild.id });
      if (!egg) {
        return interaction.editReply({ content: '❌ خطأ في بيانات الباقة!' });
      }

      const allAllocations = await getAllAvailableAllocations(plan.nodeId || 1);
      const availableAllocation = allAllocations.find((a) => a.attributes.assigned === false);

      if (!availableAllocation) {
        return interaction.editReply({ content: '❌ لا توجد منافذ متاحة حالياً.' });
      }

      const environment = {};
      if (egg.environment) {
        if (egg.environment instanceof Map) {
          egg.environment.forEach((value, key) => {
            environment[key] = value;
          });
        } else {
          Object.assign(environment, egg.environment);
        }
      }

      const serverResponse = await pterodactyl.post('/api/application/servers', {
        name: `${interaction.user.id}-${Date.now()}`,
        user: account.pterodactylUserId,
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
      });

      const newServer = new Server({
        serverId: serverResponse.data.attributes.id,
        name: plan.name,
        ownerId: interaction.user.id,
        pterodactylUserId: account.pterodactylUserId,
        expiresAt: new Date(Date.now() + duration * 24 * 60 * 60 * 1000),
        status: 'active',
      });
      await newServer.save();

      gift.usedBy = interaction.user.id;
      gift.isUsed = true;
      await gift.save();

      await interaction.user.send(
        `🎁 تم استخدام كود الهدية بنجاح!\n**الباقة:** ${plan.name}\n**المدة:** ${duration} يوم\n**رابط الاستضافة:** ${config.pterodactyl.url}`
      );

      return interaction.editReply({
        embeds: [
          new MessageEmbed()
            .setTitle('✅ تم استخدام الهدية بنجاح!')
            .setDescription(`تم إنشاء سيرفرك بنجاح! يمكنك الوصول إليه من [هنا](${config.pterodactyl.url})`)
            .setColor('GREEN'),
        ],
      });
    } catch (error) {
      console.error('Error redeeming gift:', error);
      return interaction.editReply({ content: `❌ حدث خطأ: ${error.message}` });
    }
  },
};