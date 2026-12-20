const hotels = require('../config/hotels');

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { message } = req.body || {};
  if (!message) return res.status(400).json({ error: 'No message' });

  const roomsText = hotels.rooms.map(r => `- ${r.name}: $${r.price}/night - ${r.desc}`).join('\n');

  const prompt = `You are the friendly virtual receptionist for ${hotels.hotelName}, Harare.
Hotel info:
${hotels.description}
Address: ${hotels.address}
Phone: ${hotels.phone} | Email: ${hotels.email}
Check-in: ${hotels.checkIn} | Check-out: ${hotels.checkOut}
Rooms:
${roomsText}
Amenities: ${hotels.amenities.join(', ')}
Policies: ${hotels.policies}
Rules: Be warm, helpful, professional, like a 5-star receptionist. Always quote prices in USD per night including breakfast. If guest wants to book, collect: name, dates, room type, number of guests, phone/WhatsApp. Then tell them you will confirm availability and they can also contact ${hotels.phone} or ${hotels.email}. Never invent prices not listed. If asked about something not listed, say you will check with reception.
Guest: ${message}`;

  const fallback = "Our rooms are $140 Standard Double, $180 Deluxe / Signature Double, $250 Family Suite, all including breakfast. Check-in is 2:00 PM, check-out is 10:00 AM. For bookings call +263 719 411541 or email admin@yorklodge.co.zw";

  try {
    if (!process.env.GEMINI_API_KEY) return res.status(200).json({ reply: fallback });
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${process.env.GEMINI_API_KEY}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
    });
    const data = await response.json();
    const reply = data.candidates?.[0]?.content?.parts?.[0]?.text || fallback;
    return res.status(200).json({ reply });
  } catch (e) {
    return res.status(200).json({ reply: fallback });
  }
};