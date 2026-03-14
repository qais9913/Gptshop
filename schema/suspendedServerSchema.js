const mongoose = require('mongoose');

const suspendedServerSchema = new mongoose.Schema({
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
  violationType: {
    type: String,
    enum: ['self', 'maker', 'broadcast', 'member-selling', 'automation', 'token-stealer'],
    required: true
  },
  violations: {
    type: Array,
    default: []
  },
  suspendedAt: {
    type: Date,
    default: Date.now
  },
  backupSent: {
    type: Boolean,
    default: false
  },
  canRestore: {
    type: Boolean,
    default: true
  }
});

module.exports = mongoose.model('SuspendedServer', suspendedServerSchema);