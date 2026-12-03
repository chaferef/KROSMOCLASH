import { useEffect, useState } from 'react';
import { Bot, Check, Copy, EyeOff, Link2, MonitorPlay, Radio, Unplug, X } from 'lucide-react';
import { isPrivatePreviewHost } from '../utils/obsExport';
import { normalizeTwitchChannel, type TwitchConnectionStatus } from '../utils/twitchIrc';

interface StreamSetupModalProps {
  isOpen: boolean;
  twitchChannel: string;
  twitchStatus: TwitchConnectionStatus;
  twitchError: string | null;
  autoHideSidebar: boolean;
  onClose: () => void;
  onConnectTwitch: (channel: string) => void;
  onDisconnectTwitch: () => void;
  onToggleAutoHideSidebar: () => void;
  onEnterStreamMode: () => void;
}

export function StreamSetupModal({
  isOpen,
  twitchChannel,
  twitchStatus,
  twitchError,
  autoHideSidebar,
  onClose,
  onConnectTwitch,
  onDisconnectTwitch,
  onToggleAutoHideSidebar,
  onEnterStreamMode,
}: StreamSetupModalProps) {
  const [channelInput, setChannelInput] = useState(twitchChannel);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedBotMsg, setCopiedBotMsg] = useState(false);

  const botWelcomeTemplate =
    '¡Inicia KROSMOCLASH PvP! Para entrar escribe !pvp <clase> <elemento> (ej: !pvp pandawa agua · elementos: multi, fuego, agua, tierra, aire). ¡10 victorias seguidas = título único!';

  useEffect(() => {
    setChannelInput(twitchChannel);
  }, [twitchChannel]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const cleanChannel = normalizeTwitchChannel(channelInput || twitchChannel);
  const isPreviewUrl =
    typeof window !== 'undefined' && isPrivatePreviewHost(window.location.hostname);
  const baseOrigin =
    typeof window !== 'undefined'
      ? window.location.origin + window.location.pathname
      : '';
  const obsUrl = cleanChannel ? `${baseOrigin}?obs=1&channel=${encodeURIComponent(cleanChannel)}` : `${baseOrigin}?obs=1`;

  const handleCopyObsUrl = async () => {
    try {
      await navigator.clipboard.writeText(obsUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const handleConnectSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!channelInput.trim()) return;
    onConnectTwitch(channelInput);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="stream-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/75 p-3 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-indigo-400/35 bg-[#101426] p-4 text-slate-100 shadow-2xl sm:p-5">
        <div className="flex items-center justify-between border-b border-slate-700/70 pb-3">
          <div className="flex items-center gap-2">
            <Radio className="h-4 w-4 text-purple-400" />
            <h2 id="stream-modal-title" className="font-display text-base font-bold text-amber-200">
              KROSMOCLASH · Twitch & OBS
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar configuración de stream"
            className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 flex flex-col gap-4 text-xs">
          {/* Live Twitch IRC Reader */}
          <div className="rounded-lg border border-purple-500/35 bg-[#161B30] p-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-purple-200">1. Leer chat de Twitch en directo</span>
              <span
                className={`font-mono-num rounded px-1.5 py-0.5 text-[11px] font-semibold ${
                  twitchStatus === 'connected'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : twitchStatus === 'connecting'
                      ? 'bg-amber-500/20 text-amber-300'
                      : twitchStatus === 'error'
                        ? 'bg-rose-500/20 text-rose-300'
                        : 'bg-slate-700 text-slate-300'
                }`}
              >
                {twitchStatus === 'connected'
                  ? `Conectado: #${twitchChannel}`
                  : twitchStatus === 'connecting'
                    ? 'Conectando...'
                    : twitchStatus === 'error'
                      ? 'Error'
                      : 'Desconectado'}
              </span>
            </div>
            <p className="mt-1 text-slate-400">
              Conecta tu canal sin claves ni API keys: los mensajes{' '}
              <code className="text-amber-300">!pvp &lt;clase&gt; &lt;elemento&gt;</code> del chat entrarán automáticamente a la cola.
            </p>

            <form onSubmit={handleConnectSubmit} className="mt-2.5 flex items-center gap-2">
              <input
                type="text"
                value={channelInput}
                onChange={(e) => setChannelInput(e.target.value)}
                aria-label="Nombre del canal de Twitch"
                placeholder="tu_canal_de_twitch"
                className="min-w-0 flex-1 rounded-md border border-slate-600 bg-[#0B0E1D] px-2.5 py-1.5 text-xs text-slate-100 focus:border-purple-400 focus:outline-none"
              />
              {twitchStatus === 'connected' ? (
                <button
                  type="button"
                  onClick={onDisconnectTwitch}
                  className="flex items-center gap-1 rounded-md border border-rose-500/60 bg-rose-500/15 px-3 py-1.5 font-semibold text-rose-200 hover:bg-rose-500/25 cursor-pointer"
                >
                  <Unplug className="h-3.5 w-3.5" />
                  <span>Desconectar</span>
                </button>
              ) : (
                <button
                  type="submit"
                  className="rounded-md bg-purple-600 px-3 py-1.5 font-semibold text-white hover:bg-purple-500 cursor-pointer"
                >
                  Conectar Chat
                </button>
              )}
            </form>
            {twitchError && <p className="mt-1.5 text-[11px] text-rose-300">{twitchError}</p>}
          </div>

          {/* Bot recommendations */}
          <div className="rounded-lg border border-slate-700/80 bg-[#161B30] p-3">
            <div className="flex items-center gap-1.5 font-semibold text-amber-200">
              <Bot className="h-3.5 w-3.5 text-amber-400" />
              <span>2. Bots recomendados para Twitch</span>
            </div>
            <ul className="mt-1.5 flex flex-col gap-1.5 text-slate-300">
              <li>
                <span className="font-semibold text-slate-100">Lectura de comandos:</span> No necesitas bot externo; el conector de arriba ya lee el chat IRC de Twitch en vivo.
              </li>
              <li>
                <span className="font-semibold text-slate-100">Streamer.bot (Recomendado) o Mix It Up:</span> Úsalos si quieres que un bot responda en tu chat, gestione canjes de Puntos de Canal para entrar a la arena o entregue recompensas automáticas al llegar a racha 10.
              </li>
              <li>
                <span className="font-semibold text-slate-100">Nightbot / StreamElements:</span> Útil para publicar las instrucciones o responder <code className="text-amber-300">!clases</code> en el chat de Twitch.
              </li>
            </ul>
            <div className="mt-2 flex items-center gap-2 border-t border-slate-700/60 pt-2">
              <input
                type="text"
                readOnly
                value={botWelcomeTemplate}
                aria-label="Mensaje de bienvenida para bot de Twitch"
                className="min-w-0 flex-1 rounded border border-slate-600 bg-[#0B0E1D] px-2 py-1 text-[11px] text-slate-300"
              />
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(botWelcomeTemplate);
                    setCopiedBotMsg(true);
                    window.setTimeout(() => setCopiedBotMsg(false), 2000);
                  } catch {
                    // ignore clipboard block
                  }
                }}
                className="flex shrink-0 items-center gap-1 rounded border border-slate-600 bg-[#1E2540] px-2 py-1 text-[11px] font-semibold text-slate-200 hover:border-amber-400 cursor-pointer"
              >
                {copiedBotMsg ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                <span>{copiedBotMsg ? 'Copiado' : 'Copiar msg'}</span>
              </button>
            </div>
          </div>

          {/* OBS Browser Source */}
          <div className="rounded-lg border border-slate-700/80 bg-[#161B30] p-3">
            <div className="flex items-center gap-1.5 font-semibold text-sky-200">
              <Link2 className="h-3.5 w-3.5 text-sky-400" />
              <span>3. Fuente de Navegador en OBS (Mapa cuadrado transparente)</span>
            </div>
            <p className="mt-1 text-slate-400">
              Configura tu fuente <strong>Navegador</strong> en OBS en tamaño cuadrado (ej. <code className="text-sky-300">600 × 600</code>) para acomodar el mapa en cualquier esquina. Usa <code className="text-sky-300">&amp;map=1</code> o <strong>Pantalla Completa</strong> para ocultar las tarjetas superiores.
            </p>

            {isPreviewUrl && (
              <p className="mt-2 rounded border border-amber-500/40 bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-200">
                Al subir tu proyecto a Vercel o Netlify, usa aquí ese enlace público para que OBS cargue directo sin inicio de sesión.
              </p>
            )}

            <div className="mt-2.5 flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={obsUrl}
                aria-label="URL para OBS Browser Source"
                className="font-mono-num min-w-0 flex-1 rounded-md border border-slate-600 bg-[#0B0E1D] px-2.5 py-1.5 text-[11px] text-slate-200"
              />
              <button
                type="button"
                onClick={handleCopyObsUrl}
                className="flex items-center gap-1 rounded-md border border-slate-600 bg-[#1E2540] px-2.5 py-1.5 font-semibold text-slate-200 hover:border-sky-400 cursor-pointer"
              >
                {copiedUrl ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedUrl ? 'Copiado' : 'Copiar'}</span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                onEnterStreamMode();
              }}
              className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-md bg-amber-500 px-3 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 cursor-pointer"
            >
              <MonitorPlay className="h-4 w-4" />
              <span>Activar Modo Stream (OBS) ahora</span>
            </button>
          </div>

          {/* Auto-hide chat & leaderboard when cursor leaves app */}
          <div className="rounded-lg border border-slate-700/80 bg-[#161B30] p-3">
            <label className="flex cursor-pointer items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 font-semibold text-emerald-200">
                  <EyeOff className="h-3.5 w-3.5 text-emerald-400" />
                  <span>4. Ocultar barra lateral sin cursor (OBS)</span>
                </div>
                <p className="mt-1 text-slate-400">
                  Oculta automáticamente la barra lateral derecha cuando el cursor sale de la ventana, dejando la arena lista para capturar.
                </p>
              </div>
              <input
                type="checkbox"
                checked={autoHideSidebar}
                onChange={onToggleAutoHideSidebar}
                aria-label="Ocultar chat y tabla de posiciones cuando el cursor sale de la aplicación"
                className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-emerald-500"
              />
            </label>
          </div>
        </div>
      </div>
    </div>
  );
}
