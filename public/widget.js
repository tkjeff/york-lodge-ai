(function() {
  if (document.getElementById('york-chat-btn')) return;
  var style = document.createElement('style');
  style.innerHTML = `#york-chat-btn{position:fixed;bottom:20px;right:20px;background:#1A3C34;color:#fff;border:2px solid #C5A572;border-radius:50px;padding:14px 22px;font-family:Georgia,serif;font-size:16px;cursor:pointer;z-index:9999;box-shadow:0 4px 20px rgba(0,0,0,0.3)} #york-chat-box{display:none;position:fixed;bottom:85px;right:20px;width:360px;max-width:92vw;height:520px;max-height:78vh;background:#F7F3E8;border:1px solid #C5A572;border-radius:16px;overflow:hidden;flex-direction:column;z-index:9999;box-shadow:0 8px 30px rgba(0,0,0,0.25);font-family:Georgia,serif} #york-chat-box.open{display:flex} #york-chat-head{background:#1A3C34;color:#F7F3E8;padding:14px 16px;font-weight:bold;display:flex;justify-content:space-between;align-items:flex-start} #york-chat-head span{display:block;font-weight:normal;font-size:12px;color:#C5A572;margin-top:2px} #york-close{background:none;border:none;color:#F7F3E8;font-size:20px;cursor:pointer;line-height:1} #york-chat-msgs{flex:1;overflow-y:auto;padding:12px;display:flex;flex-direction:column;gap:10px;background:#F7F3E8} .york-msg{max-width:88%;padding:10px 12px;border-radius:12px;font-size:14px;line-height:1.5;white-space:pre-wrap} .york-msg.bot{background:#fff;border:1px solid #E5DDC8;color:#1A3C34;align-self:flex-start} .york-msg.user{background:#1A3C34;color:#fff;align-self:flex-end} #york-chat-input-row{display:flex;padding:10px;background:#fff;border-top:1px solid #E5DDC8} #york-chat-input{flex:1;padding:10px;border:1px solid #C5A572;border-radius:20px;outline:none;font-size:14px;min-width:0} #york-chat-send{background:#1A3C34;color:#fff;border:none;border-radius:20px;padding:10px 16px;margin-left:8px;cursor:pointer;white-space:nowrap} .york-quick{display:flex;gap:6px;flex-wrap:wrap;padding:0 10px 10px;background:#fff} .york-quick button{background:#fff;border:1px solid #C5A572;color:#1A3C34;border-radius:20px;padding:6px 10px;font-size:12px;cursor:pointer} .york-book-btn{background:#C5A572;color:#1A3C34;border:none;border-radius:20px;padding:10px 16px;font-weight:bold;cursor:pointer;width:100%;margin-top:8px}`;
  document.head.appendChild(style);
  var btn = document.createElement('button');
  btn.id = 'york-chat-btn';
  btn.innerText = '💬 York Lodge Receptionist';
  document.body.appendChild(btn);
  var box = document.createElement('div');
  box.id = 'york-chat-box';
  box.innerHTML = `<div id="york-chat-head"><div>York Lodge<span>Old World Charm • Online • Replies instantly</span></div><button id="york-close">×</button></div><div id="york-chat-msgs"><div class="york-msg bot">Welcome to York Lodge, Harare! 🌿\n\nI can help with prices and finish your booking here.\n\nWhat dates are you looking at?</div></div><div class="york-quick"><button data-q="What are your room prices?">Room Prices</button><button data-q="I want to book a room">Book a Room</button><button data-q="Do you have a pool and breakfast?">Pool & Breakfast</button></div><div id="york-chat-input-row"><input id="york-chat-input" placeholder="Ask about rooms, prices..." autocomplete="off" /><button id="york-chat-send">Send</button></div>`;
  document.body.appendChild(box);
  var msgs = box.querySelector('#york-chat-msgs');
  var input = box.querySelector('#york-chat-input');
  var isSending = false;
  var history = [{ role: 'bot', text: 'Welcome to York Lodge' }];
  function addMsg(text, who) {
    var d = document.createElement('div');
    d.className = 'york-msg ' + who;
    d.innerText = text;
    msgs.appendChild(d);
    msgs.scrollTop = msgs.scrollHeight;
    return d;
  }
  function showBookingButtons(summaryText) {
    var wrap = document.createElement('div');
    wrap.style.width = '100%';
    var wa = document.createElement('button');
    wa.className = 'york-book-btn';
    wa.innerText = '📱 Send Booking to Reception on WhatsApp';
    wa.onclick = function() { window.open('https://wa.me/263719411541?text=' + encodeURIComponent('NEW BOOKING - York Lodge\n\n' + summaryText), '_blank'); };
    var em = document.createElement('button');
    em.className = 'york-book-btn';
    em.style.background = '#1A3C34'; em.style.color = '#fff';
    em.innerText = '✉️ Send Booking via Email';
    em.onclick = function() { window.location.href = 'mailto:admin@yorklodge.co.zw?subject=' + encodeURIComponent('New Booking - York Lodge') + '&body=' + encodeURIComponent(summaryText); };
    wrap.appendChild(wa); wrap.appendChild(em);
    msgs.appendChild(wrap);
    msgs.scrollTop = msgs.scrollHeight;
  }
  async function sendMsg(text) {
    text = (text || '').trim();
    if (!text || isSending) return;
    isSending = true;
    addMsg(text, 'user');
    history.push({ role: 'user', text: text });
    input.value = '';
    var thinking = addMsg('Typing...', 'bot');
    try {
      var res = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: text, history: history }) });
      var data = await res.json();
      thinking.innerText = data.reply || 'Sorry, let me check with reception. Call +263 719 411541';
      history.push({ role: 'bot', text: data.reply });
      if (data.bookingConfirmed) showBookingButtons(data.reply);
    } catch (e) { thinking.innerText = 'Sorry, connection issue. Please call +263 719 411541'; }
    isSending = false;
    msgs.scrollTop = msgs.scrollHeight;
    input.focus();
  }
  btn.onclick = function() { box.classList.toggle('open'); if (box.classList.contains('open')) input.focus(); };
  box.querySelector('#york-close').onclick = function() { box.classList.remove('open'); };
  box.querySelector('#york-chat-send').onclick = function() { sendMsg(input.value); };
  input.addEventListener('keydown', function(e) { if (e.key === 'Enter') sendMsg(input.value); });
  box.querySelectorAll('.york-quick button').forEach(function(b) { b.onclick = function() { sendMsg(b.getAttribute('data-q')); }; });
})();
