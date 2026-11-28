import { useEffect, useRef } from 'react'
import type { AudioSettings } from '../constant/interface'
export function useAudio(settings: AudioSettings): void {
  const audioRef = useRef<HTMLAudioElement | null>(null)

  useEffect(() => {
    if (!settings.musicEnabled) {
      audioRef.current?.pause()
      return
    }

    if (!audioRef.current) {
      audioRef.current = new Audio('/assets/audio/GAME_MUSIC.mp3')
      // `auto` made the browser pull the whole track before the game was
      // usable. Browsers block autoplay until the first interaction anyway, so
      // nothing is gained by racing the rest of the page for bandwidth.
      audioRef.current.preload = 'none'
      audioRef.current.loop = true
    }

    audioRef.current.volume = (settings.masterVolume / 100) * 0.3

    const play = () => {
      audioRef.current?.play().catch(() => {
        // Browsers may block autoplay — ignore silently
      })
    }

    play()

    // Try again on first user interaction
    const handler = () => {
      play()
      document.removeEventListener('click', handler)
    }
    document.addEventListener('click', handler)

    return () => {
      document.removeEventListener('click', handler)
    }
  }, [settings.musicEnabled, settings.masterVolume])
}