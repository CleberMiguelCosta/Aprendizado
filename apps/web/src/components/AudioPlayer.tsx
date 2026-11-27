import { useEffect, useRef, useState } from 'react'

export function AudioPlayer({
  src,
  startAt,
  onProgress,
}: {
  src: string
  startAt: number
  onProgress: (position: number, duration: number) => void
}) {
  const ref = useRef<HTMLAudioElement>(null)
  const restored = useRef(false)
  const [rate, setRate] = useState(1)
  const [playing, setPlaying] = useState(false)

  useEffect(() => {
    const audio = ref.current
    if (!audio) return
    audio.playbackRate = rate
  }, [rate])

  useEffect(() => {
    const audio = ref.current
    if (!audio) return
    const save = () => {
      if (!Number.isFinite(audio.duration)) return
      onProgress(audio.currentTime, audio.duration)
    }
    const onMeta = () => {
      if (!restored.current && startAt > 1 && startAt < audio.duration - 1) {
        audio.currentTime = startAt
        restored.current = true
      }
    }
    audio.addEventListener('loadedmetadata', onMeta)
    audio.addEventListener('pause', save)
    const timer = window.setInterval(() => {
      if (!audio.paused) save()
    }, 5000)
    return () => {
      audio.removeEventListener('loadedmetadata', onMeta)
      audio.removeEventListener('pause', save)
      window.clearInterval(timer)
      save()
    }
  }, [src, startAt, onProgress])

  function skip(seconds: number) {
    const audio = ref.current
    if (!audio) return
    audio.currentTime = Math.max(0, audio.currentTime + seconds)
  }

  return (
    <div className="space-y-3 rounded-3xl border border-line bg-elevated p-4">
      <audio
        ref={ref}
        src={src}
        controls
        className="w-full"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
      />
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <button type="button" className="rounded-full border border-line px-3 py-1" onClick={() => skip(-10)}>−10 s</button>
        <button type="button" className="rounded-full border border-line px-3 py-1" onClick={() => skip(10)}>+10 s</button>
        {[0.75, 1, 1.25, 1.5, 2].map((value) => (
          <button key={value} type="button" className={`rounded-full px-3 py-1 ${rate === value ? 'bg-accentSoft text-accent' : 'border border-line'}`} onClick={() => setRate(value)}>
            {value}x
          </button>
        ))}
        <span className="text-muted">{playing ? 'Reproduzindo' : 'Pausado'}</span>
      </div>
    </div>
  )
}
