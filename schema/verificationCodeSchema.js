const mongoose = require('mongoose');

const verificationCodeSchema = new mongoose.Schema(
  {
    discordId: { type: String, required: true },
    type: { type: String, enum: ['register', 'forgot'], required: true },
    code: { type: String, required: true },
    payload: { type: Object, default: {} },
    expiresAt: { type: Date, required: true }
  },
  { timestamps: true }
);

module.exports = mongoose.model('VerificationCode', verificationCodeSchema);