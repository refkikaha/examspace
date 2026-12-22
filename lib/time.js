/**
 * Waktu "sekarang" menurut zona waktu aplikasi (default WITA / Asia/Makassar), BUKAN zona waktu server.
 * Server LXC jalan di UTC, sedangkan jam ujian yang diisi dosen itu WITA — kalau dibandingkan
 * langsung, ujian baru dianggap lewat 8 jam terlambat. Bisa diganti lewat APP_TIMEZONE di .env.
 */
const DEFAULT_TZ = 'Asia/Makassar';

function format(now, tz) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(now);
  const get = (t) => parts.find((p) => p.type === t).value;
  return { date: `${get('year')}-${get('month')}-${get('day')}`, time: `${get('hour')}:${get('minute')}` };
}

function nowInAppTz(now = new Date()) {
  try {
    return format(now, process.env.APP_TIMEZONE || DEFAULT_TZ);
  } catch (err) {
    return format(now, DEFAULT_TZ); // APP_TIMEZONE salah ketik -> jangan bikin halaman error
  }
}

module.exports = { nowInAppTz };
