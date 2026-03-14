const mongoose = require('mongoose');

const giftSchema = new mongoose.Schema({
  guildId: { type: String, required: true },
  code: { type: String, required: true, unique: true },
  planId: { type: String, required: true },
  durationType: { type: String, enum: ['weekly', 'monthly'], required: true },
  usedBy: { type: String, default: null },
  isUsed: { type: Boolean, default: false },
  createdBy: { type: String, required: true },
  createdAt: { type: Date, default: Date.now },
});

module.exports = mongoose.model('Gift', giftSchema);