import { AnimatePresence, motion } from 'framer-motion';

const REACTION_EMOJIS = ['🔥', '❤️', '🎧', '🎶', '👏', '🙌', '⚡', '✨'];

export function ReactionsOverlay({ reactions }) {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl">
      <AnimatePresence>
        {reactions.map((r, idx) => {
          const leftPct = 15 + ((idx * 19 + r.emoji.codePointAt(0)) % 70);
          return (
            <motion.div
              key={r.id}
              initial={{ opacity: 0, y: 20, scale: 0.7 }}
              animate={{ opacity: 1, y: -110, scale: 1.2 }}
              exit={{ opacity: 0, y: -150, scale: 0.8 }}
              transition={{ duration: 1.9, ease: 'easeOut' }}
              style={{ left: `${leftPct}%`, bottom: '12%' }}
              className="absolute flex flex-col items-center drop-shadow-lg"
            >
              <span className="text-3xl leading-none">{r.emoji}</span>
              <span className="mt-0.5 rounded-full bg-black/65 px-1.5 py-0.5 text-[10px] font-medium text-[#F4F4F5]">
                {r.senderName}
              </span>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}

export function ReactionBar({ onReact }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {REACTION_EMOJIS.map((emoji) => (
        <button
          key={emoji}
          type="button"
          onClick={() => onReact(emoji)}
          aria-label={`React with ${emoji}`}
          className="flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-[#15151F] text-base hover:scale-110 hover:border-[#8B5CF6]/50 active:scale-95 transition cursor-pointer"
        >
          {emoji}
        </button>
      ))}
    </div>
  );
}
