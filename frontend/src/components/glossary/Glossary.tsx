import { createContext, Fragment, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { GlossaryEntry } from '../../lib/api'

interface Index {
  byId: Map<string, GlossaryEntry>
  /** Texto en minúsculas (término o alias) → entrada. */
  byText: Map<string, GlossaryEntry>
  regex: RegExp | null
}

const EMPTY: Index = { byId: new Map(), byText: new Map(), regex: null }
const GlossaryContext = createContext<Index>(EMPTY)

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function buildIndex(entries: GlossaryEntry[]): Index {
  const byId = new Map<string, GlossaryEntry>()
  const byText = new Map<string, GlossaryEntry>()
  for (const e of entries) {
    byId.set(e.id, e)
    for (const t of [e.term, ...(e.aliases ?? [])]) byText.set(t.toLowerCase(), e)
  }
  const alts = [...byText.keys()].sort((a, b) => b.length - a.length).map(escapeRe)
  const regex = alts.length ? new RegExp(`(?<![\\p{L}\\p{N}])(${alts.join('|')})(?![\\p{L}\\p{N}])`, 'giu') : null
  return { byId, byText, regex }
}

export function GlossaryProvider({ entries, children }: { entries: GlossaryEntry[]; children: ReactNode }) {
  const index = useMemo(() => buildIndex(entries), [entries])
  return <GlossaryContext.Provider value={index}>{children}</GlossaryContext.Provider>
}

export const useGlossary = () => useContext(GlossaryContext)

// ───────────── Popup ─────────────

const POPUP_W = 320

function Popup({ entry, anchor, id, onEnter, onLeave, onClose }: {
  entry: GlossaryEntry; anchor: HTMLElement; id: string
  onEnter: () => void; onLeave: () => void; onClose: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  const [more, setMore] = useState(false)

  // Posición: debajo del término; si no entra, arriba. Siempre dentro de la pantalla.
  useLayoutEffect(() => {
    const r = anchor.getBoundingClientRect()
    const h = ref.current?.offsetHeight ?? 120
    const w = Math.min(POPUP_W, window.innerWidth - 16)
    const left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, window.innerWidth - w - 8))
    const below = r.bottom + 8
    const top = below + h > window.innerHeight - 8 && r.top - h - 8 > 8 ? r.top - h - 8 : below
    setPos({ left, top: Math.max(8, top) })
  }, [anchor, more])

  return createPortal(
    <div
      ref={ref}
      id={id}
      role="tooltip"
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
      style={{ position: 'fixed', left: pos?.left ?? -9999, top: pos?.top ?? -9999, width: Math.min(POPUP_W, window.innerWidth - 16) }}
      className="z-[100] rounded-xl border border-ember/50 bg-ink-2 p-3.5 text-left shadow-[0_12px_40px_rgba(0,0,0,.7)]"
    >
      <p className="font-display text-sm font-semibold tracking-wide text-ember-hot">{entry.term}</p>
      <p className="mt-1 text-[15px] leading-snug text-parchment">{entry.short}</p>
      {more && <p className="mt-2 border-t border-parchment/15 pt-2 text-sm leading-snug text-parchment-dim">{entry.long}</p>}
      <div className="mt-2 flex items-center justify-between text-xs text-parchment-dim">
        {entry.long && entry.long !== entry.short ? (
          <button type="button" onClick={() => setMore((m) => !m)} className="rounded px-1 text-ember hover:text-ember-hot">
            {more ? 'Ver menos' : 'Ver más'}
          </button>
        ) : <span />}
        <button type="button" onClick={onClose} className="rounded px-1 hover:text-parchment" aria-label="Cerrar descripción">Cerrar</button>
      </div>
    </div>,
    document.body,
  )
}

/** Palabra del vocabulario del juego: resaltada, con una descripción emergente (estilo Paradox). */
export function Term({ id, children }: { id: string; children?: ReactNode }) {
  const { byId } = useGlossary()
  const entry = byId.get(id)
  return <TermView entry={entry}>{children ?? entry?.term}</TermView>
}

function TermView({ entry, children }: { entry?: GlossaryEntry; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const anchorRef = useRef<HTMLButtonElement>(null)
  const timer = useRef<number | undefined>(undefined)
  const popId = useId()

  const show = useCallback(() => { window.clearTimeout(timer.current); setOpen(true) }, [])
  const hideSoon = useCallback(() => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setOpen(false), 160)
  }, [])
  useEffect(() => () => window.clearTimeout(timer.current), [])

  // Esc cierra; tocar fuera también (en el celular no hay hover).
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node
      if (anchorRef.current?.contains(t) || document.getElementById(popId)?.contains(t)) return
      setOpen(false)
    }
    const onScroll = () => setOpen(false)
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onDown)
    window.addEventListener('scroll', onScroll, true)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onDown)
      window.removeEventListener('scroll', onScroll, true)
    }
  }, [open, popId])

  if (!entry) return <>{children}</>
  return (
    <>
      <button
        ref={anchorRef}
        type="button"
        className="term"
        aria-expanded={open}
        aria-describedby={open ? popId : undefined}
        onPointerEnter={(e) => { if (e.pointerType !== "touch") show() }}
        onPointerLeave={hideSoon}
        onFocus={show}
        onBlur={hideSoon}
        onClick={show}
      >
        {children}
      </button>
      {open && anchorRef.current && (
        <Popup entry={entry} anchor={anchorRef.current} id={popId} onEnter={show} onLeave={hideSoon} onClose={() => setOpen(false)} />
      )}
    </>
  )
}

/** Texto corrido donde las palabras del glosario se resaltan solas (la primera vez que aparecen). */
export function RichText({ text }: { text: string }) {
  const { regex, byText } = useGlossary()
  const parts = useMemo(() => {
    if (!regex) return [text]
    const out: (string | { entry: GlossaryEntry; shown: string })[] = []
    const seen = new Set<string>()
    let last = 0
    for (const m of text.matchAll(regex)) {
      const found = m[0]
      const entry = byText.get(found.toLowerCase())
      if (!entry || seen.has(entry.id)) continue
      // Las siglas cortas (CA, DES, FUE…) solo cuentan si están escritas en mayúsculas.
      if (found.length <= 3 && found !== found.toUpperCase()) continue
      seen.add(entry.id)
      out.push(text.slice(last, m.index), { entry, shown: found })
      last = (m.index ?? 0) + found.length
    }
    out.push(text.slice(last))
    return out
  }, [text, regex, byText])

  return (
    <>
      {parts.map((p, i) =>
        typeof p === 'string' ? <Fragment key={i}>{p}</Fragment> : <TermView key={i} entry={p.entry}>{p.shown}</TermView>,
      )}
    </>
  )
}
