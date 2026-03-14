const mongoose = require("mongoose")

const settingsSchema = new mongoose.Schema({
  guildId: { type: String, required: true, unique: true },
  categoryId: { type: String, default: null },
  logChannelId: { type: String, default: null },
  bankId: { type: String, default: null },
  ticketImage: { type: String, default: null },
  ticketDescription: { type: String, default: "مرحباً بك! اختر الباقة التي تريد شراءها" },
  pterodactylUrl: { type: String, default: null },
  pterodactylKey: { type: String, default: null },
  probotId: { type: String, default: "282859044593598464" },
})

module.exports = mongoose.model("Settings", settingsSchema)
