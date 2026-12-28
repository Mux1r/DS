import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Mic, Square, Loader2, X, LogOut } from 'lucide-react';
import {
  SpeechAuthError,
  clearSpeechLabAuth,
  getSpeechLabUser,
  isSpeechLabEnabled,
  isSpeechLabLoggedIn,
  loginSpeechLab,
  pickSupportedAudioMime,
  transcribeSpeechAudio,
} from '../services/speechLabService';

interface VoiceMicButtonProps {
  onTranscript: (text: string) => void;
  className?: string;
  size?: number;
  title?: string;
}

export default function VoiceMicButton({
  onTranscript,
  className = '',
  size = 14,
  title = '語音輸入',
}: VoiceMicButtonProps) {
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [loginOpen, setLoginOpen] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);
  const [loginErr, setLoginErr] = useState('');

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  const cleanup = () => {
    if (timerRef.current) { window.clearInterval(timerRef.current); timerRef.current = null; }
    try { streamRef.current?.getTracks().forEach(t => t.stop()); } catch { /* ignore */ }
    streamRef.current = null;
    recorderRef.current = null;
    setRecording(false);
  };

  useEffect(() => () => { cleanup(); }, []);

  if (!isSpeechLabEnabled()) return null;

  const startRecording = async () => {
    setError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('瀏覽器不支援錄音');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const { mimeType, ext } = pickSupportedAudioMime();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recorderRef.current = recorder;
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        const actualMime = recorder.mimeType || mimeType || 'audio/webm';
        const actualExt = actualMime.includes('mp4') || actualMime.includes('aac')
          ? '.m4a'
          : actualMime.includes('ogg') ? '.ogg' : ext;
        const blob = new Blob(chunksRef.current, { type: actualMime });
        chunksRef.current = [];
        cleanup();
        if (blob.size <= 0) return;
        setBusy(true);
        try {
          const text = await transcribeSpeechAudio(blob, `voice${actualExt}`);
          if (text) onTranscript(text);
        } catch (err: any) {
          if (err instanceof SpeechAuthError) {
            setLoginErr(err.message);
            setLoginOpen(true);
          } else {
            setError(err?.message || '辨識失敗');
          }
        } finally {
          setBusy(false);
        }
      };
      recorder.start(1000);
      setRecording(true);
      setElapsed(0);
      const startAt = Date.now();
      timerRef.current = window.setInterval(() => {
        setElapsed(Math.floor((Date.now() - startAt) / 1000));
      }, 500);
    } catch (err: any) {
      cleanup();
      setError(err?.message || '無法啟用麥克風');
    }
  };

  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (busy) return;
    if (recording) {
      try { recorderRef.current?.stop(); } catch { cleanup(); }
      return;
    }
    if (!isSpeechLabLoggedIn()) {
      setLoginErr('');
      setLoginOpen(true);
      return;
    }
    void startRecording();
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) return;
    setLoggingIn(true);
    setLoginErr('');
    try {
      await loginSpeechLab(username, password);
      setPassword('');
      setLoginOpen(false);
      void startRecording();
    } catch (err: any) {
      setLoginErr(err?.message || '登入失敗');
    } finally {
      setLoggingIn(false);
    }
  };

  const secLabel = `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, '0')}`;
  const user = getSpeechLabUser();

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        onContextMenu={(e) => {
          if (!isSpeechLabLoggedIn()) return;
          e.preventDefault();
          setLoginErr('');
          setLoginOpen(true);
        }}
        disabled={busy}
        title={error || (recording ? '停止錄音' : title)}
        aria-label={recording ? '停止錄音' : title}
        className={`inline-flex items-center justify-center gap-1 rounded-lg transition shrink-0 ${
          recording
            ? 'px-2 h-6 bg-rose-500 text-white text-[11px] font-mono font-bold animate-pulse'
            : busy
              ? 'w-6 h-6 text-indigo-500'
              : error
                ? 'w-6 h-6 text-rose-500 hover:bg-rose-50'
                : 'w-6 h-6 text-slate-400 hover:text-indigo-600 hover:bg-slate-100'
        } ${className}`}
      >
        {busy ? (
          <Loader2 size={size} className="animate-spin" />
        ) : recording ? (
          <>
            <Square size={10} className="fill-current" />
            <span>{secLabel}</span>
          </>
        ) : (
          <Mic size={size} />
        )}
      </button>

      {loginOpen && createPortal(
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="SpeechLab 登入">
          <div className="absolute inset-0 scrim" onClick={() => setLoginOpen(false)} />
          <div className="relative glass-modal w-full max-w-xs rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-bold text-sm text-slate-800">
                <Mic size={15} className="text-indigo-600" />
                <span>SpeechLab</span>
              </div>
              <button type="button" onClick={() => setLoginOpen(false)} className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-100">
                <X size={15} />
              </button>
            </div>
            {isSpeechLabLoggedIn() ? (
              <div className="space-y-3">
                <div className="text-xs text-slate-600">已登入：{user?.display_name || 'SpeechLab'}</div>
                <button
                  type="button"
                  onClick={() => { clearSpeechLabAuth(); setLoginOpen(false); }}
                  className="w-full h-9 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <LogOut size={13} />
                  登出
                </button>
              </div>
            ) : (
              <form onSubmit={handleLogin} className="space-y-2.5">
                {loginErr && <p className="text-xs text-rose-600 bg-rose-50 rounded-lg px-2.5 py-1.5">{loginErr}</p>}
                <input
                  type="text"
                  value={username}
                  onChange={e => setUsername(e.target.value)}
                  placeholder="帳號"
                  autoComplete="username"
                  required
                  autoFocus
                  className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-sm text-slate-800 focus:outline-none focus:border-indigo-400"
                />
                <input
                  type="password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="密碼"
                  autoComplete="current-password"
                  required
                  className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-sm text-slate-800 focus:outline-none focus:border-indigo-400"
                />
                <button
                  type="submit"
                  disabled={loggingIn}
                  className="w-full h-9 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {loggingIn && <Loader2 size={13} className="animate-spin" />}
                  {loggingIn ? '登入中…' : '登入並錄音'}
                </button>
              </form>
            )}
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
