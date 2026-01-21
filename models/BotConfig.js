const mongoose = require('mongoose');

const botConfigSchema = new mongoose.Schema({
    pageId: { type: String, required: true, unique: true }, // ফেসবুক পেজ আইডি
    accessToken: { type: String, required: true },          // পেজ এক্সেস টোকেন
    keywords: [
        {
            trigger: String,    // যেমন: "hi", "price"
            replyText: String,  // রিপ্লাই টেক্সট
            replyImage: String  // ছবির লিংক (URL)
        }
    ]
});

module.exports = mongoose.model('BotConfig', botConfigSchema);