const { MessageEmbed } = require("discord.js")

module.exports = {
  name: "help",
  description: "عرض أوامر البوت",
  run: async (client, interaction) => {
    const embed = new MessageEmbed()
      .setTitle("أوامر البوت")
      .setColor("BLUE")
      .addFields(
        {
          name: "الإعدادات",
          value: `
\`/setup category\` - تحديد كاتيجوري التذاكر
\`/setup bank\` - تحديد حساب البنك
\`/setup log\` - تحديد قناة اللوق
\`/setup image\` - صورة التذكرة
\`/setup description\` - وصف التذكرة
\`/setup show\` - عرض الإعدادات
      `,
          inline: false
        },
        {
          name: "الـ Eggs",
          value: `
\`/add-egg\` - إضافة Egg جديد
\`/set-egg-env\` - تحديد Environment
\`/show-eggs\` - عرض الـ Eggs
\`/delete-egg\` - حذف Egg
      `,
          inline: false
        },
        {
          name: "البانلات/الباقات",
          value: `
\`/add-panel\` - إضافة باقة
\`/show-panels\` - عرض الباقات
\`/delete-panel\` - حذف باقة
\`/toggle-panel\` - تفعيل/تعطيل باقة
\`/sendpanel\` - إرسال لوحة الشراء
      `,
          inline: false
        },
        {
          name: "المستخدم",
          value: `
\`/create-user\` - إنشاء حساب
\`/my-servers\` - عرض سيرفراتك
      `,
          inline: false
        }
      )

    return interaction.reply({ embeds: [embed], ephemeral: true })
  },
}
