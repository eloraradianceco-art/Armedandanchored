import { useState } from 'react'
import { supabase } from '../supabaseClient'
import { flush, dropPending, isProgressKey } from '../entrySync'
import ReminderSettings from './ReminderSettings'
import AccountPrivacy from './AccountPrivacy'
import ScriptureCredits from './ScriptureCredits'
import Reviews from './Reviews'
import { isNative, nativeShareText, nativeShareFile, APP_STORE_REVIEW_URL } from '../native'

const STRIPE_LINK = 'https://buy.stripe.com/aFa6oGajy3Xo2ijfMf57W0f'
// Inside the phone app, point people to the website instead of a checkout page.
const REFERRAL_LINK = isNative ? 'https://eloraradiance.com' : STRIPE_LINK

// A row that opens on tap: emoji, title, one line of detail. Defined outside Settings so a row stays open when the
// page re-renders (a component defined inside would be rebuilt each time and snap shut).
function FoldRow({ C, id, emoji, title, sub, first = false, children }) {
  return (
    <details id={id} className="aa-fold" style={{ borderTop: first ? 'none' : `1px solid ${C.border}` }}>
      <summary style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', cursor: 'pointer', listStyle: 'none', touchAction: 'manipulation' }}>
        <span aria-hidden="true" style={{ fontSize: 20, width: 28, textAlign: 'center', flexShrink: 0 }}>{emoji}</span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 14, color: C.cream, fontFamily: "'Cinzel',Georgia,serif", letterSpacing: '0.04em' }}>{title}</span>
          {sub && <span style={{ display: 'block', fontSize: 15, color: C.muted, fontStyle: 'italic', marginTop: 1 }}>{sub}</span>}
        </span>
        <span aria-hidden="true" className="aa-fold-caret" style={{ color: C.muted, fontSize: 13, flexShrink: 0 }}>▾</span>
      </summary>
      <div style={{ padding: '2px 14px 16px' }}>{children}</div>
    </details>
  )
}

export default function Settings({ profile, userId, weapons, entries, lightMode, onToggleLightMode, onClose, onReset }) {
  const [copiedReferral, setCopiedReferral] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [showReviews, setShowReviews] = useState(false)
  // Reset Progress: clears declarations, memorized verses, Daily Drill days and Under Attack history.
  // The journal and tool entries stay unless the person ticks the box to delete them too.
  const [resetOpen, setResetOpen] = useState(false)
  const [resetJournal, setResetJournal] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [resetMsg, setResetMsg] = useState('')

  const C = lightMode ? {
    bg: '#F2EDE3', bgCard: 'rgba(0,0,0,0.04)', border: 'rgba(0,0,0,0.08)',
    cream: '#1A1209', text: '#3D2E1A', muted: '#5E4E3C', dim: '#6E6052',
    red: '#7A2420', redL: '#7A2420', redF: 'rgba(158,40,40,0.1)', redB: 'rgba(158,40,40,0.25)',
    gold: '#5E4414', goldF: 'rgba(139,106,48,0.12)', goldB: 'rgba(139,106,48,0.3)',
  } : {
    bg: '#070E17', bgCard: 'rgba(255,255,255,0.025)', border: 'rgba(255,255,255,0.06)',
    cream: '#EDE6D6', text: '#C8BEAA', muted: '#A0AAB2', dim: '#8A9AAA',
    red: '#E57373', redL: '#E57373', redF: 'rgba(158,40,40,0.14)', redB: 'rgba(158,40,40,0.32)',
    gold: '#CFA968', goldF: 'rgba(176,138,78,0.11)', goldB: 'rgba(176,138,78,0.28)',
  }

  const referralText = `I've been using Armed & Anchored — a spiritual warfare training journal with 26 weapons of Scripture, teaching, declarations, and prayer. Worth every penny.\n\nGet it here: ${REFERRAL_LINK}`

  const handleCopyReferral = async () => {
    if (isNative) { await nativeShareText({ title: 'Armed & Anchored', text: referralText }); return }
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Armed & Anchored',
          text: referralText,
          url: STRIPE_LINK,
        })
      } catch {}
    } else {
      try {
        await navigator.clipboard.writeText(referralText)
        setCopiedReferral(true)
        setTimeout(() => setCopiedReferral(false), 2500)
      } catch {}
    }
  }

  const handleReset = async () => {
    if (!userId || resetting) return
    setResetting(true); setResetMsg('')
    const all = resetJournal
    const match = (e) => all || isProgressKey(e.field_key)
    try {
      await flush() // anything still waiting is sent first, so it can't come back after the reset
      dropPending(match)
      const { data, error } = await supabase.from('aa_weapon_entries').select('id, field_key').eq('user_id', userId)
      if (error) throw error
      const ids = (data || []).filter(match).map((e) => e.id)
      for (let i = 0; i < ids.length; i += 100) {
        const { error: delError } = await supabase.from('aa_weapon_entries').delete().eq('user_id', userId).in('id', ids.slice(i, i + 100))
        if (delError) throw delError
      }
      onReset?.(match)
      setResetOpen(false); setResetJournal(false)
      setResetMsg(all ? 'Your progress and journal were reset.' : 'Your progress was reset. Your journal is still here.')
    } catch (err) {
      console.warn('reset:', err?.message)
      setResetMsg("Couldn't reset. Check your connection and try again.")
    } finally { setResetting(false) }
  }

  const handleExport = async () => {
    if (!userId || exporting) return
    setExporting(true)
    try {
      await flush() // include anything still waiting on this device
      const { data } = await supabase.from('aa_weapon_entries')
        .select('*').eq('user_id', userId)
      const get = (wId, key) => data?.find(e => String(e.weapon_id) === String(wId) && e.field_key === key)?.field_value || ''
      const lines = []
      lines.push('ARMED & ANCHORED — SPIRITUAL WARFARE JOURNAL')
      lines.push('Elora Radiance Co. | armed.eloraradiance.com')
      lines.push(`Exported: ${new Date().toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric'})}`)
      lines.push('='.repeat(50))
      if (weapons) {
        for (const w of weapons) {
          const journal = get(w.id, 'journal')
          const declared = get(w.id, 'declared') === 'true'
          const hasData = journal || declared || data?.some(e => String(e.weapon_id) === String(w.id))
          if (!hasData) continue
          lines.push('')
          lines.push(`${w.icon} WEAPON ${w.id}: ${w.title.toUpperCase()}`)
          lines.push('-'.repeat(40))
          if (declared) lines.push('✦ Declaration deployed')
          // Memorized verses
          w.scriptures.forEach((s, i) => {
            if (get(w.id, `mem_${i}`) === 'true')
              lines.push(`✓ Memorized: ${s.ref}`)
          })
          if (journal) {
            lines.push('')
            lines.push('JOURNAL ENTRY:')
            lines.push(journal)
          }
          // Tool entries
          const toolKeys = [...new Set(data?.filter(e=>e.weapon_id===w.id&&e.field_key.startsWith('tool_')).map(e=>e.field_key)||[])]
          for (const key of toolKeys) {
            try {
              const entries = JSON.parse(get(w.id, key) || '[]')
              if (entries.length) {
                lines.push('')
                lines.push(`TOOL LOG (${key.replace('tool_','')}):`)
                entries.slice(0,5).forEach(e => {
                  lines.push(`  [${e.date||''}] ${Object.values(e).filter(v=>typeof v==='string'&&v!==e.date).join(' — ')}`)
                })
              }
            } catch {}
          }
        }
      }
      lines.push('')
      lines.push('='.repeat(50))
      lines.push('Stand firm. Fight from victory.')
      const fileName = `armed-anchored-journal-${new Date().toISOString().split('T')[0]}.txt`
      if (isNative) {
        await nativeShareFile(lines.join('\n'), fileName, 'My Battle Journal')
        setExporting(false)
        return
      }
      const blob = new Blob([lines.join('\n')], { type: 'text/plain' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `armed-anchored-journal-${new Date().toISOString().split('T')[0]}.txt`
      a.click()
      URL.revokeObjectURL(url)
    } catch (e) { console.error(e) }
    setExporting(false)
  }

  const handlePrintPDF = async () => {
    if (!userId) return
    const { data } = await supabase.from('aa_weapon_entries').select('*').eq('user_id', userId)
    const get = (wId, key) => data?.find(e => String(e.weapon_id) === String(wId) && e.field_key === key)?.field_value || ''
    let html = `<!DOCTYPE html><html><head><title>Armed & Anchored Journal</title>
    <style>
      body{font-family:Georgia,serif;max-width:700px;margin:0 auto;padding:40px;color:#1a1209;line-height:1.7;}
      h1{font-size:26px;color:#1a1209;text-align:center;margin-bottom:4px;}
      .sub{text-align:center;color:#8B6A2E;font-size:12px;letter-spacing:0.1em;text-transform:uppercase;margin-bottom:36px;}
      h2{font-size:18px;color:#1a1209;border-bottom:2px solid #B08A4E;padding-bottom:6px;margin-top:32px;}
      h3{font-size:13px;color:#8B6A2E;letter-spacing:0.1em;text-transform:uppercase;margin:16px 0 6px;}
      p{line-height:1.8;margin:0 0 12px;}
      .mem{font-size:12px;color:#5a7a64;margin:4px 0;}
      @media print{body{padding:20px}}</style></head><body>
    <h1>Armed &amp; Anchored</h1>
    <p class="sub">Spiritual Warfare Journal &mdash; Exported ${new Date().toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric'})}</p>`
    if (weapons) {
      for (const w of weapons) {
        const journal = get(w.id, 'journal')
        const hasMemo = w.scriptures?.some((_, i) => get(w.id, `mem_${i}`) === 'true')
        const declared = get(w.id, 'declared') === 'true'
        if (!journal && !hasMemo && !declared) continue
        html += `<h2>${w.icon} ${w.title}</h2>`
        if (declared) html += `<p class="mem">✦ Declaration deployed</p>`
        w.scriptures?.forEach((s, i) => {
          if (get(w.id, `mem_${i}`) === 'true') html += `<p class="mem">✓ Memorized: ${s.ref}</p>`
        })
        if (journal) html += '<h3>Journal Entry</h3><p>' + journal.split('\n').join('<br/>') + '</p>'
      }
    }
    html += `<hr/><p style="text-align:center;font-size:12px;color:#999">Stand firm. Fight from victory.</p></body></html>`
    // In the phone app, hand the journal to the share sheet (Save to Files, Print, Mail…)
    if (isNative) {
      await nativeShareFile(html, 'armed-and-anchored-journal.html', 'My Battle Journal')
      return
    }
    // Print via a hidden iframe so we never navigate away or trap the user (critical in standalone PWA mode)
    const frame = document.createElement('iframe')
    frame.setAttribute('aria-hidden', 'true')
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0'
    document.body.appendChild(frame)
    const cleanup = () => setTimeout(() => { try { frame.remove() } catch (e) {} }, 1500)
    const fdoc = frame.contentWindow.document
    fdoc.open(); fdoc.write(html); fdoc.close()
    frame.contentWindow.onafterprint = cleanup
    setTimeout(() => {
      try { frame.contentWindow.focus(); frame.contentWindow.print() } catch (e) { console.error(e) }
      cleanup()
    }, 400)
  }

  const handleSignOut = async () => {
    setSigningOut(true)
    await supabase.auth.signOut()
  }

  const Row = ({ icon, label, children, border = true }) => (
    <div style={{
      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      padding: '16px 0',
      borderBottom: border ? `1px solid ${C.border}` : 'none',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <span style={{ fontSize: 18, width: 26, textAlign: 'center' }}>{icon}</span>
        <span style={{ fontSize: 16, color: C.text, fontFamily: "'EB Garamond',Georgia,serif" }}>{label}</span>
      </div>
      {children}
    </div>
  )

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 400,
      background: lightMode ? '#F2EDE3' : '#070E17',
      fontFamily: "'EB Garamond',Georgia,serif",
      overflowY: 'auto', animation: 'fadeIn 0.25s ease',
    }}>
      <style>{`.aa-fold > summary::-webkit-details-marker{display:none}.aa-fold-caret{display:inline-block;transition:transform .2s}.aa-fold[open] > summary .aa-fold-caret{transform:rotate(180deg)}`}</style>
      {showReviews && <Reviews app="aa" appName="Armed & Anchored" eyebrow="Armed & Anchored" userEmail={profile?.email} C={C} lightMode={lightMode} onClose={() => setShowReviews(false)} />}
      <div style={{ maxWidth: 560, margin: '0 auto', padding: '0 0 calc(100px + env(safe-area-inset-bottom, 0px))' /* clears the bottom tab bar */ }}>

        {/* Header */}
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: 'calc(16px + var(--safe-top, env(safe-area-inset-top, 0px))) 20px 16px', borderBottom: `1px solid ${C.border}`,
          position: 'sticky', top: 0, zIndex: 10,
          background: lightMode ? '#F2EDE3' : '#070E17',
          backdropFilter: 'blur(12px)',
        }}>
          <div>
            <div style={{ fontSize: 11, color: C.redL, letterSpacing: '0.16em', textTransform: 'uppercase', fontFamily: "'Cinzel',Georgia,serif" }}>Armed & Anchored</div>
            <div style={{ fontSize: 18, fontWeight: 700, color: C.cream, fontFamily: "'Cinzel',Georgia,serif" }}>Settings</div>
          </div>
          <button onClick={onClose} style={{ background: C.bgCard, border: `1px solid ${C.border}`, color: C.muted, width: 36, height: 36, borderRadius: 9, cursor: 'pointer', fontSize: 18 }}>←</button>
        </div>

        <div style={{ padding: '8px 20px' }}>


          {/* Settings 2026-11-19: your account and the light/dark switch stay open; everything else is a row that opens on tap */}
          <div style={{ background: C.bgCard, border: `1px solid ${C.border}`, borderRadius: 14, padding: '0 16px', marginTop: 18 }}>
            <Row icon="✉️" label={profile?.email || 'Your account'}>
              <span style={{ fontSize: 15, color: C.muted }}>Lifetime Access ✦</span>
            </Row>
            <Row icon={lightMode ? '🌙' : '☀️'} label={lightMode ? 'Dark Mode' : 'Light Mode'} border={false}>
              {/* Toggle switch */}
              <div
                onClick={onToggleLightMode}
                style={{
                  width: 48, height: 28, borderRadius: 14, cursor: 'pointer',
                  background: lightMode ? C.redL : C.bgCard,
                  border: `1px solid ${lightMode ? C.redB : C.border}`,
                  position: 'relative', transition: 'all 0.25s',
                }}
              >
                <div style={{
                  position: 'absolute', top: 3, left: lightMode ? 22 : 3,
                  width: 20, height: 20, borderRadius: '50%',
                  background: lightMode ? '#fff' : C.muted,
                  transition: 'left 0.25s', boxShadow: '0 1px 4px rgba(0,0,0,0.3)',
                }} />
              </div>
            </Row>
          </div>

          <div style={{ border: `1px solid ${C.border}`, borderRadius: 14, overflow: 'hidden', marginTop: 14, background: C.bgCard }}>
            <FoldRow C={C} id="set-reminders" emoji="🔔" title="Reminders" sub="A daily nudge to train" first>
              <div style={{ marginTop: -22 }}>
          <ReminderSettings supabase={supabase} app="aa" theme={{
            text: C.text, muted: C.muted, accent: lightMode ? C.red : C.redL, accentF: C.redF, accentB: C.redB,
            card: C.bgCard, border: C.border, dark: !lightMode,
          }} />
              </div>
            </FoldRow>
            <FoldRow C={C} id="set-progress" emoji="📊" title="Progress" sub={`${(weapons||[]).filter(w=>w.deployed).length} of ${weapons?.length || 26} weapons deployed`}>
          {/* Progress */}
          <div style={{ background: C.redF, border: `1px solid ${C.redB}`, borderRadius: 14, overflow: 'hidden' }}>
            {[
              ['⚔️', (weapons||[]).filter(w=>w.deployed).length, 'Weapons Deployed', weapons?.length||23],
              ['📖', (weapons||[]).filter(w=>w.memorized).length, 'Verses Memorized', null],
              ['📝', (entries||[]).filter(e=>e.field_key==='journal'&&(e.field_value||'').trim()).length, 'Journal Entries', null],
            ].map(([icon, val, label, total], i, arr) => (
              <div key={label} style={{ padding: '14px 18px', borderBottom: i < arr.length-1 ? `1px solid ${C.border}` : 'none',
                display: 'flex', alignItems: 'center', gap: 14 }}>
                <span style={{ fontSize: 20 }}>{icon}</span>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13, color: C.cream, fontFamily: "'Cinzel',Georgia,serif",
                    letterSpacing: '0.04em' }}>{label}</div>
                  {total && <div style={{ height: 3, background: C.border, borderRadius: 2, marginTop: 5, overflow: 'hidden' }}>
                    <div style={{ height: '100%', background: `linear-gradient(90deg,${C.red},${C.redL})`,
                      width: `${Math.round((val/total)*100)}%`, transition: 'width .4s' }}/>
                  </div>}
                </div>
                <div style={{ fontSize: 20, fontWeight: 700, color: C.red,
                  fontFamily: "'Cinzel',Georgia,serif" }}>{val}{total ? `/${total}` : ''}</div>
              </div>
            ))}
          </div>
            </FoldRow>
            <FoldRow C={C} id="set-data" emoji="📥" title="Your Data" sub="Export your journal or start over">
          {/* Export Journal */}
          <div style={{ background: C.bgCard, border: `1px solid ${C.border}`, borderRadius: 14, padding: '16px' }}>
            <p style={{ fontSize: 16, color: C.text, lineHeight: 1.7, marginBottom: 14 }}>
              Download all your journal entries, declarations, tool logs, and memorized verses as a text file.
            </p>
            <button onClick={handleExport} disabled={exporting} style={{
              width: '100%',
              background: exporting ? 'rgba(255,255,255,0.03)' : C.goldF,
              border: `1px solid ${exporting ? C.border : C.goldB}`,
              color: exporting ? C.muted : C.gold,
              padding: '13px', borderRadius: 12, cursor: exporting ? 'default' : 'pointer',
              fontSize: 13, fontFamily: "'Cinzel',Georgia,serif", letterSpacing: '0.08em',
              transition: 'all .25s',
            }}>
              {exporting ? 'Preparing Export…' : '📥 Export Journal'}
            </button>
            <button onClick={handlePrintPDF} style={{
              marginTop: 8, padding: '13px', borderRadius: 12, cursor: 'pointer',
              background: C.bgCard, border: `1px solid ${C.border}`,
              color: C.muted, fontSize: 12,
              fontFamily: "'Cinzel',Georgia,serif", letterSpacing: '0.08em',
            }}>
              🖨️ Print as PDF
            </button>

            {/* Reset Progress */}
            <div style={{ borderTop: `1px solid ${C.border}`, marginTop: 16, paddingTop: 16 }}>
              <p style={{ fontSize: 16, color: C.text, lineHeight: 1.7, marginBottom: 12 }}>
                Start the arsenal over: clears deployed declarations, memorized verses, your Daily Drill streak and Under Attack history. Your journal stays.
              </p>
              {!resetOpen ? (
                <button onClick={() => { setResetOpen(true); setResetMsg('') }} style={{
                  width: '100%', padding: '13px', borderRadius: 12, cursor: 'pointer',
                  background: C.redF, border: `1px solid ${C.redB}`, color: C.red,
                  fontSize: 13, fontFamily: "'Cinzel',Georgia,serif", letterSpacing: '0.08em',
                }}>↺ Reset Progress</button>
              ) : (
                <div role="group" aria-label="Confirm reset" style={{ background: C.redF, border: `1px solid ${C.redB}`, borderRadius: 12, padding: 14 }}>
                  <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 16, color: C.text, lineHeight: 1.5, marginBottom: 10, cursor: 'pointer' }}>
                    <input type="checkbox" checked={resetJournal} onChange={(e) => setResetJournal(e.target.checked)} style={{ width: 20, height: 20, marginTop: 2, accentColor: C.red, flexShrink: 0 }} />
                    Also delete my journal and tool entries
                  </label>
                  <p style={{ fontSize: 15, color: C.red, lineHeight: 1.5, margin: '0 0 12px' }}>
                    This can't be undone.{resetJournal ? ' Export your journal first if you want a copy.' : ''}
                  </p>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button onClick={() => { setResetOpen(false); setResetJournal(false) }} disabled={resetting} style={{
                      flex: 1, padding: '12px', borderRadius: 10, cursor: 'pointer', background: C.bgCard, border: `1px solid ${C.border}`,
                      color: C.muted, fontSize: 13, fontFamily: "'Cinzel',Georgia,serif", letterSpacing: '0.06em',
                    }}>Cancel</button>
                    <button onClick={handleReset} disabled={resetting} style={{
                      flex: 1, padding: '12px', borderRadius: 10, cursor: resetting ? 'default' : 'pointer', background: C.red, border: `1px solid ${C.red}`,
                      color: lightMode ? '#F2EDE3' : '#070E17', fontSize: 13, fontWeight: 600, fontFamily: "'Cinzel',Georgia,serif", letterSpacing: '0.06em',
                    }}>{resetting ? 'Resetting…' : resetJournal ? 'Reset Everything' : 'Reset Progress'}</button>
                  </div>
                </div>
              )}
              {resetMsg && <p role="status" style={{ fontSize: 15, color: C.text, marginTop: 10, textAlign: 'center', fontStyle: 'italic' }}>{resetMsg}</p>}
            </div>
          </div>
            </FoldRow>
            <FoldRow C={C} id="set-share" emoji="🔗" title="Share" sub="Send the app to someone who needs it">
          {/* Share & Referral */}
          <div style={{ background: C.bgCard, border: `1px solid ${C.border}`, borderRadius: 14, padding: '16px' }}>
            <p style={{ fontSize: 16, color: C.text, lineHeight: 1.75, marginBottom: 14 }}>
              Know a warrior who needs this? Share Armed & Anchored with someone in your life. Every soldier needs to be equipped.
            </p>
            <div style={{ background: lightMode ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.03)', border: `1px solid ${C.border}`, borderRadius: 10, padding: '12px 14px', marginBottom: 12, fontSize: 16, color: C.muted, fontStyle: 'italic', lineHeight: 1.7 }}>
              "{referralText.split('\n')[0]}"
            </div>
            <button onClick={handleCopyReferral} style={{
              width: '100%',
              background: copiedReferral ? 'rgba(124,146,132,0.15)' : `linear-gradient(135deg,${C.redF},rgba(255,255,255,0.02))`,
              border: `1px solid ${copiedReferral ? 'rgba(124,146,132,0.4)' : C.redB}`,
              color: copiedReferral ? '#7C9284' : C.redL,
              padding: '13px', borderRadius: 12, cursor: 'pointer',
              fontSize: 13, fontFamily: "'Cinzel',Georgia,serif", letterSpacing: '0.08em',
              transition: 'all .25s',
            }}>
              {copiedReferral ? '✓ Copied — Send It to Someone' : '🔗 Share Armed & Anchored'}
            </button>
          </div>
            </FoldRow>
            <FoldRow C={C} id="set-support" emoji="🛟" title="Reviews & Support" sub="Leave a review or email us">
              <div style={{ padding: '0 4px' }}>
            {/* Restored 2026-11-30: folding Settings into rows (4c1ad6c) dropped these two buttons and repeated the email row. */}
            {isNative && (
              <Row icon="⭐" label="Rate on the App Store">
                <a href={APP_STORE_REVIEW_URL} target="_blank" rel="noopener noreferrer" data-rate-app-store style={{ background: C.goldF, border: `1px solid ${C.goldB}`, color: C.gold, padding: '6px 16px', borderRadius: 10, fontSize: 12, fontFamily: "'Cinzel',Georgia,serif", cursor: 'pointer', letterSpacing: '0.06em', textDecoration: 'none', display: 'inline-block' }}>Rate</a>
              </Row>
            )}
            <Row icon="💬" label="Ratings & Reviews">
              <button onClick={() => setShowReviews(true)} style={{ background: C.goldF, border: `1px solid ${C.goldB}`, color: C.gold, padding: '6px 16px', borderRadius: 10, fontSize: 12, fontFamily: "'Cinzel',Georgia,serif", cursor: 'pointer', letterSpacing: '0.06em', textDecoration: 'none', display: 'inline-block' }}>Open</button>
            </Row>
            <Row icon="🛟" label="Email Support" border={false}>
              <a href="mailto:support@eloraradiance.com" style={{ background: C.goldF, border: `1px solid ${C.goldB}`, color: C.gold, padding: '6px 16px', borderRadius: 10, fontSize: 12, fontFamily: "'Cinzel',Georgia,serif", cursor: 'pointer', letterSpacing: '0.06em', textDecoration: 'none', display: 'inline-block' }}>Contact</a>
            </Row>
              </div>
            </FoldRow>
            <FoldRow C={C} id="set-privacy" emoji="🔒" title="Privacy & Account" sub="Policies and deleting your account">
              <div style={{ marginTop: -22 }}>
          <AccountPrivacy supabase={supabase} theme={{
            text: C.text, muted: C.muted, card: C.bgCard, border: C.border,
            danger: lightMode ? C.red : C.redL, dangerF: C.redF, dangerB: C.redB, dark: !lightMode,
          }} />
              </div>
            </FoldRow>
            <FoldRow C={C} id="set-more" emoji="🌿" title="More from Elora Radiance Co." sub="The other apps in the family">
          {/* More from Elora Radiance */}
          <div style={{ background: C.bgCard, border: `1px solid ${C.border}`, borderRadius: 14, padding: '12px 16px', marginBottom: 0 }}>
            <p style={{ fontSize: 16, color: C.muted, fontStyle: 'italic', lineHeight: 1.7, marginBottom: 14 }}>
              The rest of the Elora Radiance ecosystem — Scripture-based tools for the whole Christian life.
            </p>
            {[
              { label: 'Anchored Steps · Year 1', desc: '52 weeks of faith in action', url: 'https://steps.eloraradiance.com/', icon: '⚓' },
              { label: 'Anchored Steps · Year 2', desc: '52 weeks of deeper study', url: 'https://steps2.eloraradiance.com/', icon: '⚓' },
              { label: 'The Red Letters', desc: 'The words of Jesus by theme — free', url: 'https://redletters.eloraradiance.com/', icon: '✦' },
              { label: 'Anchored Verse', desc: 'Scripture for every emotion — free', url: 'https://verse.eloraradiance.com/', icon: '📖' },
              { label: 'The Living Planner', desc: 'Faith-centered life planner', url: 'https://planner.eloraradiance.com/', icon: '📓' },
            ].map(app => (
              <a key={app.url} href={app.url} target="_blank" rel="noopener noreferrer" style={{
                display: 'flex', alignItems: 'center', gap: 14,
                padding: '13px 14px', borderRadius: 12, marginBottom: 8,
                background: C.goldF, border: `1px solid ${C.goldB}`,
                textDecoration: 'none', transition: 'all .2s',
              }}>
                <span style={{ fontSize: 22, flexShrink: 0 }}>{app.icon}</span>
                <span style={{ flex: 1 }}>
                  <span style={{ display: 'block', fontSize: 13, color: C.cream, fontFamily: "'Cinzel',Georgia,serif", letterSpacing: '0.05em', marginBottom: 2 }}>{app.label}</span>
                  <span style={{ display: 'block', fontSize: 15, color: C.muted, fontStyle: 'italic' }}>{app.desc}</span>
                </span>
                <span style={{ fontSize: 16, color: C.gold }}>↗</span>
              </a>
            ))}
          </div>
            </FoldRow>
            <FoldRow C={C} id="set-credits" emoji="📖" title="Scripture Credits" sub="Translations used in this app">
              <div style={{ marginTop: -22 }}>
          <ScriptureCredits notices={['BSB', 'KJV']} theme={{ text: C.text, muted: C.muted, card: C.bgCard, border: C.border }} />
              </div>
            </FoldRow>
            <FoldRow C={C} id="set-about" emoji="⚔️" title="About" sub="Armed & Anchored v1.0">
          {/* About */}
          <div style={{ background: C.bgCard, border: `1px solid ${C.border}`, borderRadius: 14, padding: '0 16px' }}>
            <Row icon="⚔️" label="Armed & Anchored">
              <span style={{ fontSize: 14, color: C.dim }}>v1.0</span>
            </Row>
            <a href="https://eloraradiance.com" target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'none', color: 'inherit', display: 'block' }}>
            <Row icon="🌿" label="Elora Radiance Co." border={false}>
              <span style={{ fontSize: 14, color: C.gold }}>eloraradiance.com &rarr;</span>
            </Row>
            </a>
          </div>
            </FoldRow>
          </div>

          <div style={{ marginTop: 18, display: 'flex', justifyContent: 'center' }}>
              <button onClick={handleSignOut} disabled={signingOut} style={{
                background: C.redF, border: `1px solid ${C.redB}`,
                color: C.redL, padding: '6px 16px', borderRadius: 10,
                cursor: 'pointer', fontSize: 12,
                fontFamily: "'Cinzel',Georgia,serif", letterSpacing: '0.07em',
              }}>
                {signingOut ? 'Signing out...' : 'Sign Out'}
              </button>
          </div>

        </div>
      </div>
    </div>
  )
}
