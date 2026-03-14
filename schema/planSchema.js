const mongoose = require('mongoose');

const planSchema = new mongoose.Schema({
  guildId: { type: String, required: true },
  planId: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  description: { type: String, default: "" },
  eggId: { type: Number, required: true },
  eggName: { type: String, default: "" },
  // مواصفات السيرفر
  memory: { type: Number, required: true },
  disk: { type: Number, required: true },
  cpu: { type: Number, required: true },
  databases: { type: Number, default: 0 },
  backups: { type: Number, default: 2 },
  nodeId: { type: Number, default: 1 },
  // الأسعار والمدد
  weeklyPrice: { type: Number, required: true },
  monthlyPrice: { type: Number, required: true },
  weeklyDuration: { type: Number, default: 7 },
  monthlyDuration: { type: Number, default: 30 },
  isActive: { type: Boolean, default: true },
  createdAt: { type: Date, default: Date.now },
});

module.exports = mongoose.model('Plan', planSchema);
