(() => {
  const config = window.VEERSEEM_SUPABASE || {};
  const url = String(config.url || '').replace(/\/+$/, '');
  const publishableKey = String(config.publishableKey || '');
  const sessionKey = 'veerseem_supabase_session';
  const syncQueues = new Map();
  let session = readSession();
  let refreshPromise = null;

  function isConfigured() {
    return /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url) && publishableKey.startsWith('sb_publishable_');
  }

  function readSession() {
    try { return normalizeSession(JSON.parse(localStorage.getItem(sessionKey) || 'null')); }
    catch { return null; }
  }

  function normalizeSession(value) {
    if (!value || typeof value !== 'object') return null;
    const expiresAt = Number(value.expires_at);
    return {
      ...value,
      expires_at: expiresAt
        ? (expiresAt < 1e12 ? expiresAt * 1000 : expiresAt)
        : Date.now() + (Number(value.expires_in) || 3600) * 1000
    };
  }

  function saveSession(value) {
    session = normalizeSession(value);
    try {
      if (session) localStorage.setItem(sessionKey, JSON.stringify(session));
      else localStorage.removeItem(sessionKey);
    } catch (error) {
      throw new Error('Could not save your sign-in session in this browser.');
    }
  }

  function clearSession() {
    session = null;
    try { localStorage.removeItem(sessionKey); } catch { /* Storage may be disabled. */ }
  }

  function authorizationHeaders(useSession = true) {
    return {
      apikey: publishableKey,
      Authorization: `Bearer ${useSession && session?.access_token ? session.access_token : publishableKey}`,
      'Content-Type': 'application/json'
    };
  }

  async function send(path, options = {}, useSession = true) {
    if (!isConfigured()) throw new Error('Supabase is not configured for this site.');
    const response = await fetch(url + path, {
      ...options,
      headers: { ...authorizationHeaders(useSession), ...(options.headers || {}) }
    });
    const text = await response.text();
    let result = null;
    try { result = text ? JSON.parse(text) : null; } catch { result = text; }
    if (!response.ok) {
      const message = result?.msg || result?.message || result?.error_description || result?.error || `Supabase request failed (${response.status}).`;
      throw new Error(message);
    }
    return result;
  }

  async function refreshSession() {
    if (!session?.refresh_token) return false;
    if (refreshPromise) return refreshPromise;
    refreshPromise = (async () => {
      try {
        const refreshed = await send('/auth/v1/token?grant_type=refresh_token', {
          method: 'POST',
          body: JSON.stringify({ refresh_token: session.refresh_token })
        }, false);
        saveSession(refreshed);
        return true;
      } catch {
        clearSession();
        return false;
      } finally {
        refreshPromise = null;
      }
    })();
    return refreshPromise;
  }

  async function request(path, options = {}) {
    if (session?.expires_at && Date.now() >= session.expires_at - 60000) await refreshSession();
    try {
      return await send(path, options, true);
    } catch (error) {
      if (session?.refresh_token && /401|invalid jwt|expired/i.test(error.message) && await refreshSession()) {
        return send(path, options, true);
      }
      throw error;
    }
  }

  async function getProfile(userId) {
    const rows = await request(`/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}&select=id,email,display_name,role,created_at`);
    if (!Array.isArray(rows) || !rows[0]) throw new Error('Your account profile is missing. Run supabase-schema.sql in the Supabase SQL Editor.');
    return rows[0];
  }

  async function signUp(name, email, password) {
    const result = await send('/auth/v1/signup', {
      method: 'POST',
      body: JSON.stringify({ email, password, data: { display_name: name } })
    }, false);
    if (!result?.access_token) return { confirmationRequired: true };
    saveSession(result);
    try {
      return { profile: await getProfile(result.user.id) };
    } catch (error) {
      clearSession();
      throw error;
    }
  }

  async function signIn(email, password) {
    const result = await send('/auth/v1/token?grant_type=password', {
      method: 'POST',
      body: JSON.stringify({ email, password })
    }, false);
    saveSession(result);
    try {
      return await getProfile(result.user.id);
    } catch (error) {
      clearSession();
      throw error;
    }
  }

  async function restore() {
    if (!session?.access_token) return null;
    if (session.expires_at && Date.now() >= session.expires_at - 60000 && !(await refreshSession())) return null;
    try {
      const user = await request('/auth/v1/user');
      return await getProfile(user.id);
    } catch (error) {
      clearSession();
      throw error;
    }
  }

  async function signOut() {
    try { if (session?.access_token) await request('/auth/v1/logout', { method: 'POST' }); }
    finally { clearSession(); }
  }

  async function loadPersonalData() {
    const [noteRows, doubtRows] = await Promise.all([
      request('/rest/v1/visitor_notes?select=id,payload,created_at&order=updated_at.desc'),
      request('/rest/v1/visitor_doubts?select=id,payload,admin_reply,status,created_at&order=updated_at.desc')
    ]);
    return {
      notes: (noteRows || []).map(row => ({ ...row.payload, id: row.id, createdAt: row.payload?.createdAt || Date.parse(row.created_at) })),
      doubts: (doubtRows || []).map(row => ({
        ...row.payload,
        id: row.id,
        adminReply: row.admin_reply || '',
        status: row.status || 'open',
        createdAt: row.payload?.createdAt || Date.parse(row.created_at)
      }))
    };
  }

  async function syncRows(table, rows, payloadForRow, userId) {
    if (!userId || session?.user?.id !== userId) throw new Error('Your sign-in changed before data could sync. Sign in again and retry.');
    const existing = await request(`/rest/v1/${table}?select=id`);
    const ids = new Set(rows.map(row => row.id));
    for (const row of existing || []) {
      if (!ids.has(row.id)) {
        await request(`/rest/v1/${table}?user_id=eq.${encodeURIComponent(userId)}&id=eq.${encodeURIComponent(row.id)}`, { method: 'DELETE' });
      }
    }
    if (!rows.length) return;
    if (session?.user?.id !== userId) throw new Error('Your sign-in changed before data could sync. Sign in again and retry.');
    const body = rows.map(row => payloadForRow(row, userId));
    await request(`/rest/v1/${table}?on_conflict=user_id,id`, {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify(body)
    });
  }

  function queueSync(table, userId, rows, payloadForRow) {
    if (!userId) return Promise.reject(new Error('Sign in before saving online.'));
    const previous = syncQueues.get(table) || Promise.resolve();
    const next = previous.catch(() => {}).then(() => syncRows(table, rows, payloadForRow, userId));
    syncQueues.set(table, next);
    return next.finally(() => {
      if (syncQueues.get(table) === next) syncQueues.delete(table);
    });
  }

  function syncNotes(notes) {
    return queueSync('visitor_notes', session?.user?.id, notes, (note, userId) => ({
      user_id: userId, id: note.id, payload: note, created_at: new Date(note.createdAt || Date.now()).toISOString()
    }));
  }

  function syncDoubts(doubts) {
    return queueSync('visitor_doubts', session?.user?.id, doubts, (doubt, userId) => {
      const payload = { ...doubt };
      delete payload.adminReply;
      return { user_id: userId, id: doubt.id, payload, created_at: new Date(doubt.createdAt || Date.now()).toISOString() };
    });
  }

  async function trackVisit(pagePath) {
    const userId = session?.user?.id;
    if (!userId) return;
    await request('/rest/v1/visitor_events', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ user_id: userId, page_path: String(pagePath || '/').slice(0, 300) })
    });
  }

  async function getAnnouncement() {
    const rows = await send('/rest/v1/site_content?key=eq.announcement&select=value', {}, false);
    return rows?.[0]?.value || '';
  }

  async function getAdminData() {
    const [profiles, visits, doubts, content] = await Promise.all([
      request('/rest/v1/profiles?select=id,email,display_name,role,created_at&order=created_at.desc'),
      request('/rest/v1/visitor_events?select=id,user_id,page_path,visited_at&order=visited_at.desc&limit=100'),
      request('/rest/v1/visitor_doubts?select=user_id,id,payload,admin_reply,status,created_at&order=created_at.desc&limit=100'),
      request('/rest/v1/site_content?key=eq.announcement&select=value')
    ]);
    return { profiles: profiles || [], visits: visits || [], doubts: doubts || [], announcement: content?.[0]?.value || '' };
  }

  async function replyToDoubt(userId, doubtId, reply, status) {
    await request(`/rest/v1/visitor_doubts?user_id=eq.${encodeURIComponent(userId)}&id=eq.${encodeURIComponent(doubtId)}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ admin_reply: reply, status })
    });
  }

  async function saveAnnouncement(value) {
    await request('/rest/v1/site_content?on_conflict=key', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({ key: 'announcement', value, updated_by: session?.user?.id })
    });
  }

  window.VeerSeemCloud = Object.freeze({
    isConfigured, signUp, signIn, restore, signOut, loadPersonalData, syncNotes, syncDoubts,
    trackVisit, getAnnouncement, getAdminData, replyToDoubt, saveAnnouncement
  });
})();
