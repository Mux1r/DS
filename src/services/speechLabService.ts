import {
  isClusterBaseUrl,
  loadHisConfig,
  resolveHisClusterNode,
} from './hisService';

const FLAG_KEY = 'enable_speechlab';
const TOKEN_KEY = 'ds_speech_token';
const REFRESH_KEY = 'ds_speech_refresh';
const USER_KEY = 'ds_speech_user';
const DEVICE_KEY = 'ds_speech_device_id';

function syncSpeechLabFlagFromUrl(): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    const q = url.searchParams.get('speech');
    if (q === '1' || q === 'true') {
      localStorage.setItem(FLAG_KEY, '1');
      url.searchParams.delete('speech');
      window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    } else if (q === '0' || q === 'false') {
      localStorage.removeItem(FLAG_KEY);
      url.searchParams.delete('speech');
      window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    }
  } catch { /* ignore */ }
}
syncSpeechLabFlagFromUrl();

export function isSpeechLabEnabled(): boolean {
  try { return localStorage.getItem(FLAG_KEY) === '1'; } catch { return false; }
}

export interface SpeechLabUser {
  id?: string;
  display_name?: string;
  user_role?: string;
}

export class SpeechAuthError extends Error {
  signedInElsewhere: boolean;
  constructor(message: string, signedInElsewhere = false) {
    super(message);
    this.signedInElsewhere = signedInElsewhere;
  }
}

function getDeviceId(): string {
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) {
      id = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `ds-${Math.random().toString(36).slice(2)}${Date.now()}`;
      localStorage.setItem(DEVICE_KEY, id);
    }
    return id;
  } catch {
    return `ds-${Date.now()}`;
  }
}

function getDeviceType(): 'mobile' | 'computer' {
  if (typeof navigator === 'undefined') return 'computer';
  return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ? 'mobile' : 'computer';
}

export function getSpeechLabToken(): string {
  try { return localStorage.getItem(TOKEN_KEY) || ''; } catch { return ''; }
}

export function getSpeechLabRefreshToken(): string {
  try { return localStorage.getItem(REFRESH_KEY) || ''; } catch { return ''; }
}

export function getSpeechLabUser(): SpeechLabUser | null {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function isSpeechLabLoggedIn(): boolean {
  return Boolean(getSpeechLabToken());
}

function saveAuth(accessToken: string, refreshToken?: string, user?: SpeechLabUser | null) {
  try {
    if (accessToken) localStorage.setItem(TOKEN_KEY, accessToken);
    if (refreshToken) localStorage.setItem(REFRESH_KEY, refreshToken);
    if (user !== undefined) localStorage.setItem(USER_KEY, JSON.stringify(user));
  } catch { /* ignore */ }
}

export function clearSpeechLabAuth() {
  try {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(REFRESH_KEY);
    localStorage.removeItem(USER_KEY);
  } catch { /* ignore */ }
}

async function resolveNodeAndPin(): Promise<{ node: string; pin: string }> {
  const cfg = loadHisConfig();
  const pin = (cfg.pin || '').trim();
  const base = (cfg.baseUrl || '').trim().replace(/\/+$/, '');
  const node = isClusterBaseUrl(base) ? await resolveHisClusterNode(pin) : base;
  return { node, pin };
}

function buildHeaders(pin: string, token?: string): Record<string, string> {
  const h: Record<string, string> = {};
  if (pin) h['X-OR-PIN'] = pin;
  if (token) h['X-SpeechLab-Token'] = token;
  return h;
}

export async function loginSpeechLab(username: string, password: string): Promise<{ access_token: string; user: SpeechLabUser | null }> {
  const { node, pin } = await resolveNodeAndPin();
  const res = await fetch(`${node}/api/speech/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...buildHeaders(pin) },
    body: JSON.stringify({
      username: username.trim(),
      password,
      device_id: getDeviceId(),
      device_type: getDeviceType(),
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.access_token) throw new Error(data?.error || 'SpeechLab 登入失敗');
  const user: SpeechLabUser | null = data.user || null;
  saveAuth(data.access_token, data.refresh_token || '', user);
  return { access_token: data.access_token, user };
}

async function refreshToken(node: string, pin: string): Promise<string | null> {
  const rt = getSpeechLabRefreshToken();
  if (!rt) return null;
  try {
    const res = await fetch(`${node}/api/speech/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...buildHeaders(pin) },
      body: JSON.stringify({ refresh_token: rt }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.access_token) {
      clearSpeechLabAuth();
      return null;
    }
    saveAuth(data.access_token, data.refresh_token || rt);
    return data.access_token;
  } catch {
    return null;
  }
}

export async function transcribeSpeechAudio(audioBlob: Blob, filename = 'recording.webm'): Promise<string> {
  const token = getSpeechLabToken();
  if (!token) throw new SpeechAuthError('請先登入 SpeechLab');
  const { node, pin } = await resolveNodeAndPin();
  const qs = new URLSearchParams({ filename, delete_audio: '1' });

  const exec = async (tok: string) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 180000);
    try {
      const res = await fetch(`${node}/api/speech/transcribe?${qs.toString()}`, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          ...buildHeaders(pin, tok),
          'Content-Type': audioBlob.type || 'audio/webm',
        },
        body: audioBlob,
      });
      const data = await res.json().catch(() => ({}));
      return { res, data };
    } catch (err: any) {
      if (err?.name === 'AbortError') throw new Error('語音辨識逾時');
      throw err;
    } finally {
      clearTimeout(timer);
    }
  };

  let { res, data } = await exec(token);
  if (res.status === 401 && data?.speechAuthError) {
    if (!data?.signedInElsewhere) {
      const nextTok = await refreshToken(node, pin);
      if (nextTok) ({ res, data } = await exec(nextTok));
    } else {
      clearSpeechLabAuth();
    }
    if (res.status === 401 && data?.speechAuthError) {
      clearSpeechLabAuth();
      throw new SpeechAuthError(data?.error || '登入逾時，請重新登入', Boolean(data?.signedInElsewhere));
    }
  }
  if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
  return String(data?.transcript || '').trim();
}

export function pickSupportedAudioMime(): { mimeType: string; ext: string } {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return { mimeType: '', ext: '.m4a' };
  }
  const candidates = [
    { mimeType: 'audio/webm;codecs=opus', ext: '.webm' },
    { mimeType: 'audio/webm', ext: '.webm' },
    { mimeType: 'audio/mp4', ext: '.m4a' },
    { mimeType: 'audio/ogg;codecs=opus', ext: '.ogg' },
  ];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.mimeType)) return c;
  }
  return { mimeType: '', ext: '.webm' };
}
