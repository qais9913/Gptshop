const mongoose = require('mongoose');

const purchaseRequestSchema = new mongoose.Schema(
  {
    discordId: { type: String, required: true },
    requestType: { type: String, enum: ['topup'], default: 'topup' },
    requestedCoins: { type: Number, default: 0 },
    requiredCredit: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ['pending', 'paid', 'cancelled'],
      default: 'pending'
    },
    paidAt: { type: Date, default: null },
    expiresAt: { type: Date, required: true }
  },
  { timestamps: true }
);

module.exports = mongoose.model('PurchaseRequest', purchaseRequestSchema);