const mongoose = require('mongoose');

const eggSchema = new mongoose.Schema({
  guildId: { type: String, required: true },
  eggId: { type: Number, required: true },
  nestId: { type: Number, required: true },
  displayName: { type: String, required: true },
  dockerImage: { type: String, required: true },
  startup: { type: String, required: true },
  environment: { type: Map, of: String, default: {} },
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('Egg', eggSchema);
