const axios = require("axios")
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
  name: "create-user",
  description: "إنشاء حساب جديد في Pterodactyl",
  options: [
    { name: "email", description: "بريد إلكتروني صالح", type: 3, required: true },
    { name: "password", description: "كلمة مرور قوية (8 أحرف على الأقل)", type: 3, required: true },
  ],
  run: async (client, interaction) => {
    const username = interaction.user.id
    const email = interaction.options.getString("email")
    const password = interaction.options.getString("password")

    try {
      const checkUser = await pterodactyl.get(`/api/application/users?filter[username]=${username}`)
      if (checkUser.data.data.length > 0) {
        return interaction.reply({ content: "❌ لديك حساب مسبق!", ephemeral: true })
      }

      const response = await pterodactyl.post("/api/application/users", {
        username: username,
        email: email,
        first_name: username,
        last_name: "User",
        password: password,
        root_admin: false,
        language: "en",
      })

      await interaction.user.send({
        embeds: [
          {
            title: "🎉 تم إنشاء حسابك بنجاح",
            description: `**رابط الاستضافة:** ${config.pterodactyl.url}/`,
            color: 0x0099ff,
            fields: [
              { name: "👤 اسم المستخدم", value: `\`${username}\``, inline: true },
              { name: "📧 البريد الإلكتروني", value: `\`${email}\``, inline: true },
              { name: "🔑 كلمة المرور", value: `\`${password}\``, inline: true },
            ],
            footer: { text: "احتفظ بهذه البيانات في مكان آمن" },
          },
        ],
      })

      await interaction.reply({
        content: "✅ تم إنشاء حسابك بنجاح!\n-# تم إرسال التفاصيل إلى الخاص",
        ephemeral: true,
      })
    } catch (error) {
      console.error("Error:", error.response?.data || error.message)
      let errorMessage = "❌ فشل في إنشاء المستخدم: "
      if (error.response?.data?.errors) {
        errorMessage += Object.values(error.response.data.errors)
          .map((err) => err.detail)
          .join("\n")
      } else {
        errorMessage += error.message
      }
      await interaction.reply({ content: errorMessage, ephemeral: true })
    }
  },
}
