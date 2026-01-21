require('dotenv').config();
const express = require('express');
const bodyParser = require('body-parser');
const mongoose = require('mongoose');
const axios = require('axios');
const BotConfig = require('./models/BotConfig');

const app = express();
app.set('view engine', 'ejs');
app.use(bodyParser.urlencoded({ extended: true }));
app.use(bodyParser.json());

// --- ১. ডাটাবেস কানেকশন ---
// এটি আপনাকে ম্যানুয়ালি বসাতে হবে (নিচে বিস্তারিত বলা আছে)
const MONGODB_URI = process.env.MONGODB_URI || 'আপনার_মঙ্গোডিবি_কানেকশন_স্ট্রিং_এখানে_দিন';
mongoose.connect(MONGODB_URI)
    .then(() => console.log('MongoDB Connected'))
    .catch(err => console.log('DB Error:', err));

// --- ২. ফ্রন্টএন্ড রুটস ---
app.get('/', (req, res) => {
    res.render('index');
});

// কনফিগারেশন সেভ করার ফাংশন
app.post('/save-config', async (req, res) => {
    const { pageId, accessToken, triggers, replyTexts, replyImages } = req.body;

    // ডাটা সাজানো
    let keywords = [];
    // যদি একটি কিওয়ার্ড থাকে তবে স্ট্রিং হিসেবে আসে, তাই অ্যারে বানাতে হবে
    const triggerArr = Array.isArray(triggers) ? triggers : [triggers];
    const textArr = Array.isArray(replyTexts) ? replyTexts : [replyTexts];
    const imgArr = Array.isArray(replyImages) ? replyImages : [replyImages];

    for (let i = 0; i < triggerArr.length; i++) {
        keywords.push({
            trigger: triggerArr[i].trim().toLowerCase(),
            replyText: textArr[i],
            replyImage: imgArr[i]
        });
    }

    // ডাটাবেসে সেভ বা আপডেট করা (Upsert)
    await BotConfig.findOneAndUpdate(
        { pageId: pageId },
        { pageId, accessToken, keywords },
        { upsert: true, new: true }
    );

    res.send('<h1>Setup Saved Successfully! You can close this page.</h1>');
});

// --- ৩. ফেসবুক ওয়েবহুক (Webhook) ---

// ভেরিফিকেশন স্টেপ (ফেসবুক কানেক্ট করার সময় এটা চেক করে)
app.get('/webhook', (req, res) => {
    // এই টোকেনটি আপনি ফেসবুকে যা দিবেন, এখানেও তাই হতে হবে
    const VERIFY_TOKEN = process.env.VERIFY_TOKEN || 'my_secret_password';

    let mode = req.query['hub.mode'];
    let token = req.query['hub.verify_token'];
    let challenge = req.query['hub.challenge'];

    if (mode && token) {
        if (mode === 'subscribe' && token === VERIFY_TOKEN) {
            console.log('WEBHOOK_VERIFIED');
            res.status(200).send(challenge);
        } else {
            res.sendStatus(403);
        }
    }
});

// মেসেজ রিসিভ এবং রিপ্লাই স্টেপ
app.post('/webhook', async (req, res) => {
    let body = req.body;

    if (body.object === 'page') {
        for (const entry of body.entry) {
            let webhook_event = entry.messaging[0];
            let sender_psid = webhook_event.sender.id;
            let page_id = entry.id;

            // শুধুমাত্র টেক্সট মেসেজ আসলে প্রসেস করব
            if (webhook_event.message && webhook_event.message.text) {
                let userMessage = webhook_event.message.text.trim().toLowerCase();

                // ডাটাবেস থেকে ওই পেজের কনফিগ খোজা
                let config = await BotConfig.findOne({ pageId: page_id });

                if (config) {
                    // কিওয়ার্ড ম্যাচিং
                    let match = config.keywords.find(k => userMessage.includes(k.trigger));

                    if (match) {
                        await sendReply(sender_psid, match, config.accessToken);
                    }
                }
            }
        }
        res.status(200).send('EVENT_RECEIVED');
    } else {
        res.sendStatus(404);
    }
});

// রিপ্লাই পাঠানোর ফাংশন
async function sendReply(sender_psid, keywordData, token) {
    try {
        // ১. টেক্সট পাঠানো
        if (keywordData.replyText) {
            await axios.post(`https://graph.facebook.com/v18.0/me/messages?access_token=${token}`, {
                recipient: { id: sender_psid },
                message: { text: keywordData.replyText }
            });
        }

        // ২. ছবি পাঠানো (যদি থাকে)
        if (keywordData.replyImage && keywordData.replyImage.startsWith('http')) {
            await axios.post(`https://graph.facebook.com/v18.0/me/messages?access_token=${token}`, {
                recipient: { id: sender_psid },
                message: {
                    attachment: {
                        type: "image",
                        payload: {
                            url: keywordData.replyImage,
                            is_reusable: true
                        }
                    }
                }
            });
        }
    } catch (error) {
        console.error('Error sending message:', error.response ? error.response.data : error.message);
    }
}

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server started on port ${PORT}`));