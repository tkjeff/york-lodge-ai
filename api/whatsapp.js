// api/whatsapp.js - FREE DEMO - No OpenAI needed, uses rule-based logic
export default async function handler(req, res) {
  if (req.method === 'GET') {
    if (req.query['hub.mode'] === 'subscribe' && (req.query['hub.verify_token'] === process.env.WHATSAPP_VERIFY_TOKEN || req.query['hub.verify_token'] === process.env.WHATSAPP_VERIFY || req.query['hub.verify_token'] === 'york123')) { {
      return res.status(200).send(req.query['hub.challenge']);
    }
    return res.status(403).send('Forbidden');
  }
  if (req.method !== 'POST') return res.status(405).send('OK');

  try {
    const msg = req.body.entry?.[0]?.changes?.[0]?.value?.messages?.[0];
    if (!msg || msg.type !== 'text') return res.status(200).send('OK');
    const from = msg.from;
    const text = msg.text.body.toLowerCase();

    let reply = "";
    if (text.includes('price') || text.includes('cost') || text.includes('how much') || text.includes('room')) {
      reply = "Welcome to York Lodge, Harare! 🌿\n\nOur rooms (breakfast included):\n• Standard Double - $140/night\n• Deluxe / Signature Double - $180/night\n• Family Suite - $250/night\n\nPool, garden, free WiFi. Check-in 2PM.\n\nWhich room do you like? And what dates?";
    } else if (text.includes('book') || text.includes('reserve') || text.includes('available')) {
      reply = "Great! I can help you book. 😊\n\nPlease send:\n1. Check-in date? (e.g. 30 Dec)\n2. Check-out date?\n3. How many guests?\n\nI'll calculate your total for you.";
    } else if (text.includes('pool') || text.includes('breakfast') || text.includes('wifi')) {
      reply = "Yes! We have a pool, garden, free WiFi and breakfast included in all rooms. Restaurant & Bar also available. Would you like to see room prices?";
    } else if (text.includes('hi') || text.includes('hello') || text.includes('hey')) {
      reply = "Hello! Welcome to York Lodge, Harare! 🌿\n\nI'm your online receptionist. I can show you rooms, prices and help you book.\n\nAre you looking for a room for this weekend, or just checking prices?";
    } else {
      reply = "Thanks for messaging York Lodge! For prices, type 'prices'. To book, type 'book'. Or call reception on +263 719 411541. How can I help?";
    }

    await fetch(`https://graph.facebook.com/v22.0/${process.env.WHATSAPP_PHONE_ID}/messages`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${process.env.WHATSAPP_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', to: from, type: 'text', text: { body: reply } })
    });
    return res.status(200).send('OK');
  } catch (e) { console.error(e); return res.status(200).send('OK'); }
}
