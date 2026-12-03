interface TitleOverlayProps {
  onStart: () => void;
}

export function TitleOverlay({ onStart }: TitleOverlayProps) {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center overflow-y-auto bg-[#070815]/88 p-4 sm:p-6">
      <div className="relative flex max-h-[92vh] w-full max-w-xl flex-col items-center overflow-hidden rounded-2xl border border-indigo-400/35 bg-[#0F1226] px-5 py-8 text-center shadow-2xl sm:px-8 sm:py-10">
        {/* Subtle starfield accents inside cosmic title frame */}
        <svg
          viewBox="0 0 560 120"
          className="pointer-events-none absolute top-0 left-0 h-28 w-full opacity-75"
          aria-hidden="true"
        >
          <circle cx="48" cy="28" r="1.5" fill="#E0E7FF" />
          <circle cx="116" cy="54" r="1.2" fill="#C4B5FD" />
          <circle cx="178" cy="22" r="2" fill="#FDE047" />
          <circle cx="386" cy="26" r="1.8" fill="#FDE047" />
          <circle cx="448" cy="60" r="1.3" fill="#E0E7FF" />
          <circle cx="512" cy="34" r="1.7" fill="#C4B5FD" />
          <path d="M84 36 L86 42 L92 44 L86 46 L84 52 L82 46 L76 44 L82 42 Z" fill="#FDE047" opacity="0.85" />
          <path d="M474 22 L476 28 L482 30 L476 32 L474 38 L472 32 L466 30 L472 28 Z" fill="#E0E7FF" opacity="0.8" />
        </svg>

        {/* Bespoke inline SVG cosmic panda + star crest */}
        <svg
          viewBox="0 0 112 88"
          className="relative mb-5 h-20 w-26"
          aria-hidden="true"
        >
          {/* Orbit star halo */}
          <ellipse
            cx="56"
            cy="48"
            rx="44"
            ry="17"
            transform="rotate(-14 56 48)"
            fill="none"
            stroke="#818CF8"
            strokeWidth="1.8"
            strokeOpacity="0.65"
          />
          <path d="M20 26 L22 31 L27 33 L22 35 L20 40 L18 35 L13 33 L18 31 Z" fill="#FDE047" />
          <path d="M92 54 L93.8 58.2 L98 60 L93.8 61.8 L92 66 L90.2 61.8 L86 60 L90.2 58.2 Z" fill="#FDE047" />
          {/* Panda ears */}
          <circle cx="36" cy="28" r="9.5" fill="#181B2C" stroke="#A5B4FC" strokeWidth="1.5" />
          <circle cx="76" cy="28" r="9.5" fill="#181B2C" stroke="#A5B4FC" strokeWidth="1.5" />
          {/* Panda head */}
          <ellipse cx="56" cy="46" rx="24" ry="21" fill="#F8FAFC" stroke="#1E293B" strokeWidth="2.5" />
          {/* Eye patches */}
          <ellipse cx="46" cy="44" rx="6" ry="7.4" transform="rotate(-18 46 44)" fill="#181B2C" />
          <ellipse cx="66" cy="44" rx="6" ry="7.4" transform="rotate(18 66 44)" fill="#181B2C" />
          {/* Sparkling eyes */}
          <circle cx="46.5" cy="43.5" r="2.2" fill="#E0E7FF" />
          <circle cx="65.5" cy="43.5" r="2.2" fill="#E0E7FF" />
          <circle cx="47.4" cy="42.4" r="0.9" fill="#FFFFFF" />
          <circle cx="64.6" cy="42.4" r="0.9" fill="#FFFFFF" />
          {/* Rosy cheeks */}
          <ellipse cx="38.5" cy="51.5" rx="3.4" ry="2" fill="#F472B6" opacity="0.5" />
          <ellipse cx="73.5" cy="51.5" rx="3.4" ry="2" fill="#F472B6" opacity="0.5" />
          {/* Nose & happy smile */}
          <ellipse cx="56" cy="50" rx="3.2" ry="2.2" fill="#181B2C" />
          <path d="M51 54.5 Q53.5 57 56 54.2 Q58.5 57 61 54.5" fill="none" stroke="#181B2C" strokeWidth="1.8" strokeLinecap="round" />
          {/* Tiny cosmic crown star */}
          <path d="M56 15 L58.5 21 L65 23 L58.5 25 L56 31 L53.5 25 L47 23 L53.5 21 Z" fill="#FACC15" stroke="#FEF08A" strokeWidth="1" />
        </svg>

        <h1
          className="font-display relative text-3xl font-extrabold tracking-widest text-[#F7F1E3] sm:text-4xl"
          style={{ textWrap: 'balance' }}
        >
          KROSMOCLASH
        </h1>
        <p className="relative mt-3 max-w-md text-sm leading-relaxed text-slate-300">
          Arena táctica cósmica por turnos con las 19 clases de Dofus Unity. Entra desde el chat con{' '}
          <span className="font-mono-num text-amber-300">!pvp clase elemento</span>, desbloquea clases al caer tu rival y alcanza 10 victorias seguidas para obtener un título único.
        </p>

        <div className="relative mt-7 flex flex-col items-center gap-2.5">
          <button
            type="button"
            data-start="true"
            onClick={onStart}
            className="cursor-pointer rounded-lg bg-amber-500 px-8 py-3 text-sm font-bold text-slate-950 transition-colors hover:bg-amber-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
          >
            Iniciar Arena
          </button>
        </div>

        <p className="relative mt-6 text-xs text-slate-400">
          P Pausar / Reanudar · M Silenciar Audio · Enter Iniciar · !pvp pandawa agua
        </p>
      </div>
    </div>
  );
}
