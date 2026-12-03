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

/** Globo flotante junto a un elemento: debajo si entra, si no arriba, siempre dentro de la pantalla. */
function Popup({ anchor, id, width = POPUP_W, layoutKey, onEnter, onLeave, children }: {
  anchor: HTMLElement; id: string; width?: number; layoutKey?: unknown
  onEnter: () => void; onLeave: () => void; children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  const w = Math.min(width, window.innerWidth - 16)

  useLayoutEffect(() => {
    const r = anchor.getBoundingClientRect()
    const h = ref.current?.offsetHeight ?? 120
    const left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, window.innerWidth - w - 8))
    const below = r.bottom + 8
    const top = below + h > window.innerHeight - 8 && r.top - h - 8 > 8 ? r.top - h - 8 : below
    setPos({ left, top: Math.max(8, top) })
  }, [anchor, layoutKey, w])

  return createPortal(
    <div
      ref={ref}
      id={id}
      role="tooltip"
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
      style={{ position: 'fixed', left: pos?.left ?? -9999, top: pos?.top ?? -9999, width: w }}
      className="z-[100] rounded-xl border border-ember/50 bg-ink-2 p-3.5 text-left shadow-[0_12px_40px_rgba(0,0,0,.7)]"
    >
      {children}
    </div>,
    document.body,
  )
}

function TermPopup({ entry, onClose }: { entry: GlossaryEntry; onClose: () => void }) {
  const [more, setMore] = useState(false)
  return (
    <>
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
    </>
  )
}

/** Abre/cierra un globo al pasar el mouse, enfocar o tocar; Esc o tocar fuera lo cierra. */
function usePopover<T extends HTMLElement>() {
  const [open, setOpen] = useState(false)
  const anchorRef = useRef<T>(null)
  const timer = useRef<number | undefined>(undefined)
  const popId = useId()
  const show = useCallback(() => { window.clearTimeout(timer.current); setOpen(true) }, [])
  const hideSoon = useCallback(() => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setOpen(false), 160)
  }, [])
  useEffect(() => () => window.clearTimeout(timer.current), [])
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
  const triggers = {
    onPointerEnter: (e: React.PointerEvent) => { if (e.pointerType !== 'touch') show() },
    onPointerLeave: hideSoon,
    onFocus: show,
    onBlur: hideSoon,
  }
  return { open, setOpen, anchorRef, popId, show, hideSoon, triggers }
}

/**
 * Envuelve cualquier elemento (por ejemplo la tarjeta de un hechizo) para mostrar un globo con `content`
 * al pasar el mouse o enfocarlo con el teclado, sin tener que hacer clic en nada.
 */
export function HoverPopover({ content, children, width = 380, className }: { content: ReactNode; children: ReactNode; width?: number; className?: string }) {
  const p = usePopover<HTMLDivElement>()
  return (
    <div ref={p.anchorRef} className={className} aria-describedby={p.open ? p.popId : undefined} {...p.triggers}>
      {children}
      {p.open && p.anchorRef.current && (
        <Popup anchor={p.anchorRef.current} id={p.popId} width={width} onEnter={p.show} onLeave={p.hideSoon}>{content}</Popup>
      )}
    </div>
  )
}

/** Palabra del vocabulario del juego: resaltada, con una descripción emergente (estilo Paradox). */
export function Term({ id, children }: { id: string; children?: ReactNode }) {
  const { byId } = useGlossary()
  const entry = byId.get(id)
  return <TermView entry={entry}>{children ?? entry?.term}</TermView>
}

function TermView({ entry, children }: { entry?: GlossaryEntry; children: ReactNode }) {
  const p = usePopover<HTMLButtonElement>()
  if (!entry) return <>{children}</>
  return (
    <>
      <button ref={p.anchorRef} type="button" className="term" aria-expanded={p.open}
        aria-describedby={p.open ? p.popId : undefined} {...p.triggers} onClick={p.show}>
        {children}
      </button>
      {p.open && p.anchorRef.current && (
        <Popup anchor={p.anchorRef.current} id={p.popId} onEnter={p.show} onLeave={p.hideSoon}>
          <TermPopup entry={entry} onClose={() => p.setOpen(false)} />
        </Popup>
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
