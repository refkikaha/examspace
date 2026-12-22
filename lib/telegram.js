require('dotenv').config();

function isConfigured() {
  return Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID);
}

/**
 * Kirim pesan ke Telegram lewat Bot API (bukan webhook Apps Script — ini API resmi Telegram).
 * Dipanggil fire-and-forget dari server.js/routes, jangan di-await di request cycle utama.
 */
async function sendMessage(text) {
  const url = `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: process.env.TELEGRAM_CHAT_ID,
      text,
      parse_mode: 'Markdown',
      disable_web_page_preview: true
    })
  });
  const data = await res.json();
  if (!data.ok) {
    throw new Error(data.description || 'Telegram API mengembalikan ok:false');
  }
  return data;
}

module.exports = { isConfigured, sendMessage };
