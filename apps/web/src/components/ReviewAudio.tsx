import { useEffect, useRef, useState } from 'react'
import { Button } from './ui'

export function ReviewAudio({ src }: { src: string }) {
  const ref = useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = useState(false)
  const [rate, setRate] = useState(1)

  useEffect(() => {
    const audio = ref.current
    if (!audio) return
    audio.playbackRate = rate
  }, [rate])

  useEffect(() => {
    return () => {
      const audio = ref.current
      if (!audio) return
      audio.pause()
      audio.currentTime = 0
    }
  }, [src])

  function toggle() {
    const audio = ref.current
    if (!audio) return
    if (audio.paused) void audio.play()
    else audio.pause()
  }

  function restart() {
    const audio = ref.current
    if (!audio) return
    audio.currentTime = 0
    void audio.play()
  }

  return (
    <div className="mt-5 space-y-3 rounded-2xl border border-line bg-bg/60 p-4" data-review-audio>
      <p className="text-sm font-semibold">Áudio do cartão</p>
      <audio
        ref={ref}
        src={src}
        preload="metadata"
        className="w-full"
        controls
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="soft" onClick={toggle}>{playing ? 'Pausar' : 'Ouvir'}</Button>
        <Button type="button" variant="ghost" onClick={restart}>De novo</Button>
        {[0.75, 1, 1.25, 1.5].map((value) => (
          <button
            key={value}
            type="button"
            className={`rounded-full px-3 py-1 text-sm ${rate === value ? 'bg-accentSoft text-accent' : 'border border-line'}`}
            onClick={() => setRate(value)}
          >
            {value}x
          </button>
        ))}
      </div>
      <p className="text-xs text-muted">O áudio fica disponível antes e depois de revelar a resposta.</p>
    </div>
  )
}
