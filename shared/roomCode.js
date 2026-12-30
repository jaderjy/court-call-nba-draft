// Pure 4-character room code and HoopDuel invite URL parser.

function isAllowedHoopDuelHost(hostname, currentHostname = '') {
  const h = String(hostname || '').toLowerCase();
  if (!h) return false;
  if (h === 'hoopduel.app' || h.endsWith('.hoopduel.app')) return true;
  if (h === 'localhost' || h === '127.0.0.1') return true;
  if (h.includes('hoopduel') || h.includes('court-call-nba-draft')) return true;
  const cur = String(currentHostname || '').toLowerCase();
  if (cur && h === cur) return true;
  return false;
}

export function parseRoomCodeInput(raw, currentHostname = '') {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) {
    return { ok: false, error: 'Enter a 4-character room code.' };
  }

  const looksLikeUrl =
    /^https?:\/\//i.test(trimmed) ||
    trimmed.includes('://') ||
    trimmed.includes('/') ||
    trimmed.includes('?') ||
    trimmed.includes('.');

  if (looksLikeUrl) {
    let url;
    try {
      url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    } catch {
      return { ok: false, error: 'Paste a HoopDuel invite link (?room=XXXX) or a 4-character code.' };
    }
    if (!isAllowedHoopDuelHost(url.hostname, currentHostname)) {
      return { ok: false, error: 'Paste a HoopDuel invite link (?room=XXXX) or a 4-character code.' };
    }
    const roomParam = url.searchParams.get('room');
    if (!roomParam) {
      return { ok: false, error: 'Paste a HoopDuel invite link (?room=XXXX) or a 4-character code.' };
    }
    const cleanedParam = roomParam.replace(/\s+/g, '').toUpperCase();
    if (!/^[A-Z0-9]{4}$/.test(cleanedParam)) {
      return { ok: false, error: 'Invite link must contain a 4-character room code.' };
    }
    return { ok: true, code: cleanedParam };
  }

  const compact = trimmed.replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z0-9]+$/.test(compact)) {
    return { ok: false, error: 'Room codes use 4 letters or numbers only.' };
  }
  if (compact.length !== 4) {
    return { ok: false, error: `Room codes are 4 characters (you entered ${compact.length}).` };
  }
  return { ok: true, code: compact };
}
