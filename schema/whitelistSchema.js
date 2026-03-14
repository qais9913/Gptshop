const mongoose = require('mongoose');

const whitelistSchema = new mongoose.Schema({
  serverId: {
    type: Number,
    required: true,
    unique: true
  },
  serverName: {
    type: String,
    required: true
  },
  ownerId: {
    type: String,
    required: true
  },
  allowedTypes: {
    type: [String],
    enum: ['self', 'maker', 'both'],
    default: ['both']
  },
  expiresAt: {
    type: Date,
    default: null // null = دائم
  },
  addedBy: {
    type: String,
    required: true
  },
  addedAt: {
    type: Date,
    default: Date.now
  },
  reason: {
    type: String,
    default: 'لا يوجد'
  }
});

module.exports = mongoose.model('Whitelist', whitelistSchema);