const mongoose = require('mongoose');

const serverSchema = new mongoose.Schema({
  serverId: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  serverName: { type: String },
  planId: { type: String, default: null },
  planName: { type: String, default: null },
  ownerId: { type: String, required: true },
  pterodactylUserId: { type: String, required: true },
  pterodactylEmail: { type: String },
  createdAt: { type: Date, default: Date.now },
  expiresAt: { type: Date },
  expiryDate: { type: Date },
  status: {
    type: String,
    enum: ['active', 'suspended', 'expired'],
    default: 'active'
  },
  enableProtection: { type: Boolean, default: true }
});

serverSchema.pre('save', function() {
  if (!this.expiresAt && !this.expiryDate) {
    this.expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  }
  if (this.expiryDate && !this.expiresAt) {
    this.expiresAt = this.expiryDate;
  }
  if (this.expiresAt && !this.expiryDate) {
    this.expiryDate = this.expiresAt;
  }
});

serverSchema.methods.renew = async function(duration) {
  const now = new Date();
  const currentExpiry = this.expiresAt > now ? this.expiresAt : now;
  this.expiresAt = new Date(currentExpiry.getTime() + duration * 24 * 60 * 60 * 1000);
  this.expiryDate = this.expiresAt;
  this.status = 'active';
  await this.save();
};

const Server = mongoose.model('Serverskkss', serverSchema);
module.exports = Server;
