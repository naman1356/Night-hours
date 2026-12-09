const API_BASE = import.meta.env.VITE_API_URL || '/api';
const LOCAL_USERS_KEY = 'nh_local_users';
const LOCAL_CURRENT_USER_KEY = 'nh_local_current_user';

let authToken = null;

export function setAuthToken(token) {
  authToken = token;
  if (token) {
    localStorage.setItem('nh_token', token);
  } else {
    localStorage.removeItem('nh_token');
    localStorage.removeItem(LOCAL_CURRENT_USER_KEY);
  }
}

export function getAuthToken() {
  if (!authToken) {
    authToken = localStorage.getItem('nh_token');
  }
  return authToken;
}

function getLocalUsers() {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_USERS_KEY) || '[]');
  } catch {
    return [];
  }
}

function saveLocalUsers(users) {
  localStorage.setItem(LOCAL_USERS_KEY, JSON.stringify(users));
}

function handleOfflineFallback(endpoint, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const body = options.body && typeof options.body === 'string' ? JSON.parse(options.body) : {};

  if (endpoint === '/auth/register' && method === 'POST') {
    const { email, password, name } = body;
    if (!email || !password || !name) {
      throw new Error('Email, password, and name are required');
    }
    if (password.length < 6) {
      throw new Error('Password must be at least 6 characters');
    }
    const users = getLocalUsers();
    const cleanEmail = email.trim().toLowerCase();
    if (users.some((u) => u.email === cleanEmail)) {
      throw new Error('Email already registered');
    }
    const avatarOptions = ['🌙', '⭐', '🎮', '⚡', '🚀', '🧩', '🌟', '💫', '🎯', '🏆', '🧠', '👑'];
    const avatar = avatarOptions[Math.floor(Math.random() * avatarOptions.length)];
    const newUser = {
      id: Date.now(),
      email: cleanEmail,
      password,
      name: name.trim(),
      avatar,
      createdAt: new Date().toISOString(),
    };
    users.push(newUser);
    saveLocalUsers(users);
    const { password: _, ...safeUser } = newUser;
    localStorage.setItem(LOCAL_CURRENT_USER_KEY, JSON.stringify(safeUser));
    return { user: safeUser, token: `local-token-${safeUser.id}` };
  }

  if (endpoint === '/auth/login' && method === 'POST') {
    const { email, password } = body;
    const cleanEmail = (email || '').trim().toLowerCase();
    const users = getLocalUsers();
    const user = users.find((u) => u.email === cleanEmail && u.password === password);
    if (!user) {
      throw new Error('Invalid credentials (backend server on port 3001 is offline)');
    }
    const { password: _, ...safeUser } = user;
    localStorage.setItem(LOCAL_CURRENT_USER_KEY, JSON.stringify(safeUser));
    return { user: safeUser, token: `local-token-${safeUser.id}` };
  }

  if (endpoint === '/auth/me' && method === 'GET') {
    const saved = localStorage.getItem(LOCAL_CURRENT_USER_KEY);
    if (!saved) throw new Error('Session expired');
    return { user: JSON.parse(saved) };
  }

  if (endpoint === '/auth/profile' && method === 'PUT') {
    const saved = localStorage.getItem(LOCAL_CURRENT_USER_KEY);
    if (!saved) throw new Error('User not found');
    const current = JSON.parse(saved);
    const updated = {
      ...current,
      ...(body.name !== undefined && { name: body.name.trim() }),
      ...(body.avatar !== undefined && { avatar: body.avatar }),
    };
    localStorage.setItem(LOCAL_CURRENT_USER_KEY, JSON.stringify(updated));
    const users = getLocalUsers().map((u) => (u.id === updated.id ? { ...u, ...updated } : u));
    saveLocalUsers(users);
    return { user: updated };
  }

  if (endpoint === '/stats' && method === 'GET') {
    const stats = JSON.parse(localStorage.getItem('night-hours-stats') || '{}');
    return { stats, badges: [] };
  }

  if (endpoint.startsWith('/stats/game/') && method === 'POST') {
    const stats = JSON.parse(localStorage.getItem('night-hours-stats') || '{}');
    return { stats, badges: [] };
  }

  if (endpoint.startsWith('/stats/leaderboard/')) {
    return { leaderboard: [] };
  }

  if (endpoint === '/sessions/vm/status' && method === 'GET') {
    return {
      online: false,
      offline: true,
      telemetry: {
        nodeId: 'BACKEND-OFFLINE',
        bluestacksRunning: false,
        bluestacksPort: 5555,
        activeSerial: null,
        cores: 0,
        cpuLoadPercent: 0,
        ramUsedGb: 0,
        ramTotalGb: 0,
        activeSessions: 0,
      },
      inventory: null,
      servers: [],
      sessions: [],
    };
  }

  if (endpoint === '/sessions/vm/terminate' && method === 'POST') {
    return { terminated: true };
  }

  throw new Error('Backend server is unreachable on port 3001. Start it with: npm run dev');
}

async function request(endpoint, options = {}) {
  const token = getAuthToken();

  if (
    token &&
    token.startsWith('local-token-') &&
    !endpoint.startsWith('/sessions/vm') &&
    endpoint !== '/auth/login' &&
    endpoint !== '/auth/register'
  ) {
    return handleOfflineFallback(endpoint, options);
  }

  const isBinary = options.rawBody;
  const headers = {
    ...(!isBinary && { 'Content-Type': 'application/json' }),
    ...(token && { Authorization: `Bearer ${token}` }),
    ...options.headers,
  };

  const fetchOpts = { ...options, headers };
  delete fetchOpts.rawBody;

  let res;
  try {
    res = await fetch(`${API_BASE}${endpoint}`, fetchOpts);
  } catch {
    return handleOfflineFallback(endpoint, options);
  }

  const data = await res.json().catch(() => null);

  if (!res.ok) {
    if (res.status >= 500 && (!data || !data.error)) {
      return handleOfflineFallback(endpoint, options);
    }
    throw new Error(data?.error || `Request failed: ${res.status}`);
  }

  return data || {};
}

export const authApi = {
  register: (email, password, name) =>
    request('/auth/register', { method: 'POST', body: JSON.stringify({ email, password, name }) }),

  login: (email, password) =>
    request('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }),

  me: () => request('/auth/me'),

  updateProfile: (data) =>
    request('/auth/profile', { method: 'PUT', body: JSON.stringify(data) }),
};

export const statsApi = {
  getAll: () => request('/stats'),

  updateGame: (gameKey, { score, streak, highScore }) =>
    request(`/stats/game/${gameKey}`, {
      method: 'POST',
      body: JSON.stringify({ score, streak, highScore }),
    }),

  getLeaderboard: (gameKey, limit = 10) =>
    request(`/stats/leaderboard/${gameKey}?limit=${limit}`),
};

export const sessionsApi = {
  requestSession: (game, playerName, email, note) =>
    request('/sessions/request', {
      method: 'POST',
      body: JSON.stringify({ game, playerName, email, note }),
    }),

  getMyRequests: () => request('/sessions/requests'),

  getAllRequests: () => request('/sessions/admin/requests'),

  updateRequestStatus: (id, status) =>
    request(`/sessions/admin/requests/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ status }),
    }),

  getVmStatus: () => request('/sessions/vm/status'),

  getServersStatus: () => request('/sessions/servers/status'),

  bootVm: (payload) =>
    request('/sessions/vm/boot', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  stopVm: (serial) =>
    request('/sessions/vm/stop', {
      method: 'POST',
      body: JSON.stringify({ serial }),
    }),

  getVmApps: (serial = '') =>
    request(`/sessions/vm/apps${serial ? `?serial=${encodeURIComponent(serial)}` : ''}`),

  provisionVm: (payloadOrGame, androidPackage = 'com.pubg.imobile', quality = '1080p60', provider = 'bluestacks') => {
    const body =
      typeof payloadOrGame === 'object' && payloadOrGame !== null
        ? payloadOrGame
        : { game: payloadOrGame, androidPackage, quality, provider };
    return request('/sessions/vm/provision', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  terminateVm: (sessionId, serial = '') =>
    request('/sessions/vm/terminate', {
      method: 'POST',
      body: JSON.stringify({ sessionId, serial }),
    }),

  installApk: async (serial, file) => {
    const buffer = await file.arrayBuffer();
    return request(
      `/sessions/vm/install-apk?serial=${encodeURIComponent(serial || '')}&filename=${encodeURIComponent(file.name || 'app.apk')}`,
      {
        method: 'POST',
        rawBody: true,
        headers: { 'Content-Type': 'application/octet-stream' },
        body: buffer,
      }
    );
  },
};

export function initAuth() {
  const token = localStorage.getItem('nh_token');
  if (token) {
    authToken = token;
  }
}
