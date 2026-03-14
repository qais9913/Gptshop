const mongoose = require('mongoose');

const userAccountSchema = new mongoose.Schema({
  userId: { type: String }, // Discord User ID
  discordUserId: { type: String, unique: true, sparse: true },
  pterodactylUserId: { type: Number },
  username: { type: String },
  email: { type: String },
  guildId: { type: String },
  clientApiKey: { type: String, default: null },
  createdAt: { type: Date, default: Date.now },
});

module.exports = mongoose.model('UserAccount', userAccountSchema);
