const mongoose = require('mongoose');

const purchaseItemSchema = new mongoose.Schema(
  {
    buyerDiscordId: { type: String, required: true, index: true },
    buyerEmail: { type: String, default: '' },

    itemType: {
      type: String,
      enum: ['product', 'server', 'gift'],
      required: true
    },

    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', default: null },
    productTitle: { type: String, default: '' },
    category: { type: String, default: '' },

    priceCoins: { type: Number, default: 0 },
    content: { type: String, default: '' },
    fileName: { type: String, default: '' },
    fileUrl: { type: String, default: '' },
    metadata: { type: Object, default: {} }
  },
  { timestamps: true }
);

module.exports = mongoose.model('PurchaseItem', purchaseItemSchema);