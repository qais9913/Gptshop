const mongoose = require("mongoose")

const panelSchema = new mongoose.Schema({
  guildId: { type: String, required: true },
  panelId: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  description: { type: String, default: "" },
  price: { type: Number, required: true },
  eggId: { type: Number, required: true },
  nestId: { type: Number, required: true },
  eggName: { type: String, default: "" },
  dockerImage: { type: String, default: "" },
  startup: { type: String, default: "" },
  environment: { type: Map, of: String, default: {} },
  // مواصفات السيرفر
  memory: { type: Number, required: true },
  disk: { type: Number, required: true },
  cpu: { type: Number, required: true },
  databases: { type: Number, default: 0 },
  backups: { type: Number, default: 2 },
  duration: { type: Number, default: 30 },
  nodeId: { type: Number, default: 1 },
  isActive: { type: Boolean, default: true },
  createdAt: { type: Date, default: Date.now },
})

module.exports = mongoose.model("Panel", panelSchema)
