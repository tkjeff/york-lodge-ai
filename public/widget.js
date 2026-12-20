(function () {
  'use strict';

  // =========================================================
  // YORK LODGE - WEBSITE RECEPTIONIST
  // Production-oriented frontend widget
  // API: /api/chat
  // =========================================================

  if (window.YorkLodgeChatLoaded) return;
  window.YorkLodgeChatLoaded = true;

  const CONFIG = {
    apiUrl: '/api/chat',
    phone: '263719411541',
    email: 'admin@yorklodge.co.zw',
    lodgeName: 'York Lodge',
    maxMessages: 100,
    requestTimeout: 30000
  };

  const COLORS = {
    green: '#1A3C34',
    gold: '#C5A572',
    cream: '#F7F3E8',
    white: '#FFFFFF',
    text: '#1A1A1A',
    border: '#E5DDC8'
  };

  let bookingState = {
    checkIn: '',
    checkOut: '',
    room: '',
    guests: '',
    name: '',
    phone: '',
    stage: 'start',
    requestSubmitted: false,
    _summaryShown: false
  };

  let isSending = false;
  let isMaximised = false;
  let hasGreeted = false;
  let bookingActionsShown = false;
  let messageCount = 0;
  let previousFocus = null;

  const style = document.createElement('style');
  style.textContent = `
    #york-chat-btn, #york-chat-box, #york-chat-box * { box-sizing: border-box; }
    #york-chat-btn {
      position: fixed; bottom: 22px; right: 22px; z-index: 99999;
      display: flex; align-items: center; justify-content: center; gap: 10px;
      padding: 15px 22px; background: ${COLORS.green}; color: white;
      border: 2px solid ${COLORS.gold}; border-radius: 50px;
      font-family: Georgia, serif; font-size: 15px; font-weight: 600; cursor: pointer;
      box-shadow: 0 5px 25px rgba(0,0,0,.25);
      transition: transform .2s ease, box-shadow .2s ease, background .2s ease;
    }
    #york-chat-btn:hover { transform: translateY(-3px); box-shadow: 0 8px 30px rgba(0,0,0,.3); }
    #york-chat-btn:focus-visible, #york-chat-box button:focus-visible, #york-chat-input:focus-visible { outline: 3px solid ${COLORS.gold}; outline-offset: 3px; }
    .york-dot { width: 10px; height: 10px; flex-shrink: 0; background: #25D366; border-radius: 50%; animation: yorkPulse 1.8s infinite; }
    @keyframes yorkPulse { 0% { box-shadow: 0 0 0 0 rgba(37,211,102,.6); } 70% { box-shadow: 0 0 0 8px rgba(37,211,102,0); } 100% { box-shadow: 0 0 0 0 rgba(37,211,102,0); } }
    #york-chat-box {
      display: none; position: fixed; bottom: 90px; right: 22px;
      width: 390px; max-width: calc(100vw - 32px); height: 570px; max-height: calc(100dvh - 120px);
      background: ${COLORS.cream}; border: 1px solid ${COLORS.gold}; border-radius: 17px;
      overflow: hidden; flex-direction: column; z-index: 99999;
      box-shadow: 0 12px 45px rgba(0,0,0,.25); font-family: Arial, sans-serif;
    }
    #york-chat-box.open { display: flex; animation: yorkOpen .2s ease; }
    @keyframes yorkOpen { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }
    #york-chat-box.max { width: calc(100vw - 24px); height: calc(100dvh - 24px); max-width: none; max-height: none; bottom: 12px; right: 12px; left: 12px; border-radius: 17px; }
    #york-chat-head { flex-shrink: 0; background: ${COLORS.green}; color: ${COLORS.cream}; padding: 15px 16px; display: flex; justify-content: space-between; align-items: center; gap: 10px; }
    .york-head-title { font-family: Georgia, serif; font-size: 17px; font-weight: bold; }
    .york-head-subtitle { display: block; margin-top: 4px; font-size: 11px; font-weight: normal; color: ${COLORS.gold}; }
    #york-head-btns { display: flex; gap: 6px; flex-shrink: 0; }
    #york-head-btns button { width: 34px; height: 34px; background: rgba(255,255,255,.12); color: white; border: none; border-radius: 8px; font-size: 19px; cursor: pointer; }
    #york-head-btns button:hover { background: rgba(255,255,255,.25); }
    #york-chat-msgs { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 15px; display: flex; flex-direction: column; gap: 11px; background: ${COLORS.cream}; scroll-behavior: smooth; }
    .york-msg { max-width: 88%; padding: 11px 13px; border-radius: 13px; font-size: 14px; line-height: 1.55; white-space: pre-wrap; overflow-wrap: anywhere; }
    .york-msg.bot { align-self: flex-start; background: white; color: ${COLORS.green}; border: 1px solid ${COLORS.border}; border-bottom-left-radius: 4px; }
    .york-msg.user { align-self: flex-end; background: ${COLORS.green}; color: white; border-bottom-right-radius: 4px; }
    .york-msg.typing { opacity: .65; font-style: italic; }
    .york-msg.error { border-color: #d97757; color: #8b2e19; }
    .york-quick { flex-shrink: 0; display: flex; flex-wrap: wrap; gap: 7px; padding: 10px 12px; background: white; border-top: 1px solid ${COLORS.border}; }
    .york-quick button { background: ${COLORS.cream}; color: ${COLORS.green}; border: 1px solid ${COLORS.gold}; border-radius: 20px; padding: 7px 11px; font-size: 12px; cursor: pointer; transition: background .2s ease; }
    .york-quick button:hover { background: #eee5d2; }
    #york-chat-input-row { flex-shrink: 0; display: flex; align-items: center; gap: 8px; padding: 12px; background: white; border-top: 1px solid ${COLORS.border}; }
    #york-chat-input { flex: 1; min-width: 0; padding: 12px 14px; border: 1px solid ${COLORS.gold}; border-radius: 25px; font-size: 14px; color: ${COLORS.text}; outline: none; }
    #york-chat-input:focus { border-color: ${COLORS.green}; box-shadow: 0 0 0 2px rgba(26,60,52,.1); }
    #york-chat-send { flex-shrink: 0; background: ${COLORS.green}; color: white; border: none; border-radius: 25px; padding: 12px 17px; font-weight: bold; cursor: pointer; }
    #york-chat-send:disabled { opacity: .55; cursor: not-allowed; }
    .york-booking-actions { width: 100%; max-width: 95%; display: flex; flex-direction: column; gap: 9px; align-self: flex-start; }
    .york-book-btn { width: 100%; padding: 12px; background: ${COLORS.gold}; color: ${COLORS.green}; border: none; border-radius: 9px; font-size: 13px; font-weight: bold; cursor: pointer; }
    .york-book-btn.secondary { background: ${COLORS.green}; color: white; }
    .york-booking-note { font-size: 11px; line-height: 1.5; color: #665b48; padding: 2px 4px; }
    .york-status { font-size: 11px; color: #777; padding: 0 12px 8px; background: white; }
    @media(max-width: 480px) {
      #york-chat-btn { right: 14px; bottom: 14px; padding: 13px 17px; font-size: 14px; }
      #york-chat-box { width: calc(100vw - 20px); max-width: none; height: calc(100dvh - 100px); max-height: 680px; right: 10px; bottom: 76px; border-radius: 15px; }
      #york-chat-box.max { width: calc(100vw - 12px); height: calc(100dvh - 12px); bottom: 6px; right: 6px; left: 6px; }
      .york-msg { max-width: 92%; }
    }
    @media(prefers-reduced-motion: reduce) {
      #york-chat-btn, #york-chat-box, .york-dot, .york-msg { animation: none !important; transition: none !important; }
      #york-chat-msgs { scroll-behavior: auto; }
    }
  `;
  document.head.appendChild(style);

  const launchButton = document.createElement('button');
  launchButton.id = 'york-chat-btn';
  launchButton.type = 'button';
  launchButton.setAttribute('aria-label', 'Open York Lodge receptionist');
  launchButton.setAttribute('aria-expanded', 'false');
  launchButton.innerHTML = `<span class="york-dot" aria-hidden="true"></span><span>York Lodge Receptionist</span>`;
  document.body.appendChild(launchButton);

  const chatBox = document.createElement('section');
  chatBox.id = 'york-chat-box';
  chatBox.setAttribute('role', 'dialog');
  chatBox.setAttribute('aria-modal', 'false');
  chatBox.setAttribute('aria-label', 'York Lodge Receptionist');
  chatBox.innerHTML = `
    <div id="york-chat-head">
      <div><div class="york-head-title">York Lodge</div><span class="york-head-subtitle">Your online receptionist</span></div>
      <div id="york-head-btns">
        <button id="york-max" type="button" aria-label="Maximise chat" title="Maximise">⛶</button>
        <button id="york-close" type="button" aria-label="Close chat" title="Close">×</button>
      </div>
    </div>
    <div id="york-chat-msgs" role="log" aria-live="polite" aria-relevant="additions text" aria-label="Conversation"></div>
    <div class="york-quick" aria-label="Quick questions">
      <button type="button" data-q="What are your room prices?">Room Prices</button>
      <button type="button" data-q="I want to book a room">Book a Room</button>
      <button type="button" data-q="Do you have a pool and breakfast?">Pool & Breakfast</button>
    </div>
    <div class="york-status" id="york-status" aria-live="polite">Ask us anything about York Lodge.</div>
    <div id="york-chat-input-row">
      <input id="york-chat-input" type="text" placeholder="Ask about rooms, prices..." autocomplete="off" maxlength="1000" aria-label="Type your message" />
      <button id="york-chat-send" type="button">Send</button>
    </div>
  `;
  document.body.appendChild(chatBox);

  const messages = chatBox.querySelector('#york-chat-msgs');
  const input = chatBox.querySelector('#york-chat-input');
  const sendButton = chatBox.querySelector('#york-chat-send');
  const closeButton = chatBox.querySelector('#york-close');
  const maxButton = chatBox.querySelector('#york-max');
  const status = chatBox.querySelector('#york-status');

  function addMessage(text, sender, typing = false) {
    const message = document.createElement('div');
    message.className = 'york-msg ' + sender + (typing ? ' typing' : '');
    message.textContent = String(text || '');
    messages.appendChild(message);
    messageCount++;
    while (messages.children.length > CONFIG.maxMessages) messages.removeChild(messages.firstChild);
    scrollToBottom();
    return message;
  }
  function scrollToBottom() { messages.scrollTop = messages.scrollHeight; }
  function setStatus(text) { status.textContent = text; }
  function setSending(value) {
    isSending = value;
    sendButton.disabled = value;
    input.disabled = value;
    sendButton.textContent = value ? 'Sending...' : 'Send';
    setStatus(value ? 'York Lodge receptionist is responding...' : 'Ask us anything about York Lodge.');
  }

  function getBookingSummary() {
    const roomNames = { standard: 'Standard Double', deluxe: 'Deluxe / Signature Double', family: 'Family Suite' };
    const room = roomNames[bookingState.room] || bookingState.room || 'Not provided';
    return ['NEW BOOKING REQUEST - YORK LODGE', '', 'Customer: ' + (bookingState.name || 'Not provided'), 'Phone: ' + (bookingState.phone || 'Not provided'), 'Check-in: ' + (bookingState.checkIn || 'Not provided'), 'Check-out: ' + (bookingState.checkOut || 'Not provided'), 'Room: ' + room, 'Guests: ' + (bookingState.guests || 'Not provided'), '', 'Status: Booking request submitted.', 'Reservation confirmation must be provided by York Lodge reception.'].join('\n');
  }

  function showBookingActions() {
    if (bookingActionsShown) return;
    bookingActionsShown = true;
    const wrap = document.createElement('div');
    wrap.className = 'york-booking-actions';
    const note = document.createElement('div');
    note.className = 'york-booking-note';
    note.textContent = 'Your booking request has been submitted. Please contact reception if you need assistance. Your reservation is not confirmed until York Lodge confirms it.';
    const whatsappButton = document.createElement('button');
    whatsappButton.className = 'york-book-btn';
    whatsappButton.type = 'button';
    whatsappButton.textContent = '📱 Contact Reception on WhatsApp';
    whatsappButton.addEventListener('click', function () {
      const url = 'https://wa.me/' + CONFIG.phone + '?text=' + encodeURIComponent(getBookingSummary());
      window.open(url, '_blank', 'noopener,noreferrer');
    });
    const emailButton = document.createElement('button');
    emailButton.className = 'york-book-btn secondary';
    emailButton.type = 'button';
    emailButton.textContent = '✉️ Contact Reception by Email';
    emailButton.addEventListener('click', function () {
      const subject = encodeURIComponent('York Lodge Booking Request');
      const body = encodeURIComponent(getBookingSummary());
      window.location.href = 'mailto:' + CONFIG.email + '?subject=' + subject + '&body=' + body;
    });
    wrap.appendChild(note); wrap.appendChild(whatsappButton); wrap.appendChild(emailButton);
    messages.appendChild(wrap);
    scrollToBottom();
  }

  function updateBookingState(newState) {
    if (!newState || typeof newState !== 'object' || Array.isArray(newState)) return;
    const allowedFields = ['checkIn', 'checkOut', 'room', 'guests', 'name', 'phone', 'stage', 'requestSubmitted', '_summaryShown'];
    allowedFields.forEach(function (field) {
      if (Object.prototype.hasOwnProperty.call(newState, field)) bookingState[field] = newState[field];
    });
  }

  async function sendMessage(text) {
    text = String(text || '').trim();
    if (!text || isSending) return;
    if (text.length > 1000) { addMessage('Please keep your message below 1,000 characters.', 'bot'); return; }
    addMessage(text, 'user');
    input.value = '';
    setSending(true);
    const typingMessage = addMessage('Typing...', 'bot', true);
    const controller = new AbortController();
    const timeout = setTimeout(function () { controller.abort(); }, CONFIG.requestTimeout);
    try {
      const response = await fetch(CONFIG.apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({ message: text, bookingState: bookingState }),
        signal: controller.signal
      });
      const contentType = response.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) throw new Error('The server returned an unexpected response.');
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || data.message || 'The receptionist is temporarily unavailable.');
      if (!data || typeof data.reply !== 'string' || !data.reply.trim()) throw new Error('The receptionist returned an invalid response.');
      updateBookingState(data.bookingState);
      typingMessage.textContent = data.reply;
      typingMessage.classList.remove('typing');
      if (data.requestSubmitted === true || bookingState.requestSubmitted === true) showBookingActions();
      if (data.reservationConfirmed === true) addMessage('York Lodge has confirmed your reservation.', 'bot');
    } catch (error) {
      typingMessage.classList.remove('typing');
      typingMessage.classList.add('error');
      if (error.name === 'AbortError') typingMessage.textContent = 'The request took too long. Please try again or contact reception on +263 719 411541.';
      else typingMessage.textContent = 'Sorry, we could not connect to the receptionist. Please try again or call +263 719 411541.';
      console.error('[York Lodge Chat]', error);
    } finally {
      clearTimeout(timeout);
      setSending(false);
      scrollToBottom();
      if (chatBox.classList.contains('open')) input.focus();
    }
  }

  function openChat() {
    previousFocus = document.activeElement;
    chatBox.classList.add('open');
    launchButton.setAttribute('aria-expanded', 'true');
    input.focus();
    if (!hasGreeted) {
      hasGreeted = true;
      addMessage('Welcome to York Lodge, Harare! 🌿\n\nI am your online receptionist. I can help you explore our rooms, check prices and submit a booking request.\n\nHow may I assist you today?', 'bot');
    }
  }

  function closeChat() {
    chatBox.classList.remove('open');
    launchButton.setAttribute('aria-expanded', 'false');
    if (previousFocus && typeof previousFocus.focus === 'function') previousFocus.focus();
    else launchButton.focus();
  }

  function toggleMaximise() {
    isMaximised = !isMaximised;
    chatBox.classList.toggle('max', isMaximised);
    maxButton.title = isMaximised ? 'Restore chat' : 'Maximise chat';
    maxButton.setAttribute('aria-label', isMaximised ? 'Restore chat' : 'Maximise chat');
    maxButton.textContent = isMaximised ? '❐' : '⛶';
    scrollToBottom();
  }

  launchButton.addEventListener('click', function () {
    if (chatBox.classList.contains('open')) closeChat();
    else openChat();
  });
  closeButton.addEventListener('click', closeChat);
  maxButton.addEventListener('click', toggleMaximise);
  sendButton.addEventListener('click', function () { sendMessage(input.value); });
  input.addEventListener('keydown', function (event) {
    if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); sendMessage(input.value); }
  });
  chatBox.querySelectorAll('.york-quick button').forEach(function (button) {
    button.addEventListener('click', function () { sendMessage(button.getAttribute('data-q')); });
  });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && chatBox.classList.contains('open')) closeChat();
  });

  console.log('[York Lodge] Receptionist widget loaded.');

  // ===== ADDED: AUTO-GREET - auto-open + ask when client arrives =====
  // Opens once per visit, 2.5s after page load, so hero loads first
  setTimeout(function () {
    try {
      if (sessionStorage.getItem('york_greeted')) return;
      sessionStorage.setItem('york_greeted', '1');
    } catch (e) {}
    openChat();
    setTimeout(function () {
      addMessage('Are you looking for a room for this weekend, or just checking prices?', 'bot');
    }, 600);
  }, 2500);

})();
