const mongoose = require('mongoose');

const adminLogSchema = new mongoose.Schema(
  {
    actorDiscordId: { type: String, required: true },
    action: { type: String, required: true },
    targetDiscordId: { type: String, default: '' },
    payload: { type: Object, default: {} }
  },
  { timestamps: true }
);

module.exports = mongoose.model('AdminLog', adminLogSchema);