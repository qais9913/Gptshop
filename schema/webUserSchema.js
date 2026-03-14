const mongoose = require('mongoose');

const webUserSchema = new mongoose.Schema(
  {
    discordId: { type: String, required: true, unique: true },
    email: { type: String, required: true, unique: true },
    password: { type: String, required: true },
    coins: { type: Number, default: 0 },
    pteroUserId: { type: Number, default: null },
    sessionToken: { type: String, default: null },
    adminRoles: { type: [String], default: [] }
  },
  { timestamps: true }
);

module.exports = mongoose.model('WebUser', webUserSchema);