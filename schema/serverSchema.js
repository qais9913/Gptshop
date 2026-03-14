const mongoose = require('mongoose');

const serverSchema = new mongoose.Schema(
  {
    ownerDiscordId: { type: String, required: true, index: true },
    sharedWith: { type: [String], default: [] },

    planId: { type: String, required: true },
    planName: { type: String, required: true },

    serverName: { type: String, required: true },

    pteroServerId: { type: Number, required: true },
    pteroIdentifier: { type: String, required: true },
    pteroUuid: { type: String, required: true },

    memory: { type: Number, required: true },
    disk: { type: Number, required: true },
    cpu: { type: Number, required: true },

    databases: { type: Number, default: 1 },
    backups: { type: Number, default: 1 },
    allocations: { type: Number, default: 1 },

    priceCoins: { type: Number, default: 0 },
    durationDays: { type: Number, default: 7 },

    expiresAt: { type: Date, required: true },
    renewGraceUntil: { type: Date, required: true },
    suspendedAt: { type: Date, default: null },
    lastReminderAt: { type: Date, default: null },

    status: {
      type: String,
      enum: ['active', 'grace', 'deleted'],
      default: 'active'
    }
  },
  { timestamps: true }
);

module.exports = mongoose.model('Server', serverSchema);