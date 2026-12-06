import BoardWork from './BoardWork.jsx'
import { useEffect, useState } from 'react'

const API = '/api'
const icons = {
  grid: <><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></>,
  plus: <path d="M12 5v14M5 12h14"/>,
  lock: <><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></>,
  arrow: <path d="M5 12h14m-6-6 6 6-6 6"/>,
  people: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></>,
  close: <path d="M18 6 6 18M6 6l12 12"/>,
  edit: <><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L9 17l-4 1 1-4z"/></>,
  trash: <><path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6"/><path d="M10 10v7m4-7v7"/></>,
}
function Icon({ name, size = 20 }) { return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{icons[name]}</svg> }
async function request(path, options = {}) {
  const token = localStorage.getItem('tasklane_token')
  const response = await fetch(`${API}${path}`, { ...options, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...options.headers } })
  if (response.status === 204) return null
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error || 'Something went wrong.')
  return data
}
function Logo() { return <div className="brand"><div className="brand-mark"><span/><span/><span/></div><span>Tasklane<span className="brand-dot">.</span></span></div> }
function Modal({ title, children, onClose }) { return <div className="modal-backdrop" onMouseDown={onClose}><section className="modal" role="dialog" aria-modal="true" aria-label={title} onMouseDown={e => e.stopPropagation()}><div className="modal-head"><h2>{title}</h2><button className="icon-button" aria-label="Close" onClick={onClose}><Icon name="close"/></button></div>{children}</section></div> }
function App() {
  const [user, setUser] = useState(null)
  const [checking, setChecking] = useState(() => Boolean(localStorage.getItem('tasklane_token')))
  const [authMode, setAuthMode] = useState('login')
  const [boards, setBoards] = useState([])
  const [selected, setSelected] = useState(null)
  const [members, setMembers] = useState([])
  const [modal, setModal] = useState(null)
  const [form, setForm] = useState({})
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [busy, setBusy] = useState(false)
  const [search, setSearch] = useState('')

  useEffect(() => { if (!localStorage.getItem('tasklane_token')) return; request('/auth/me').then(data => setUser(data.user)).catch(() => localStorage.removeItem('tasklane_token')).finally(() => setChecking(false)) }, [])
  useEffect(() => { if (!user) return; request('/boards').then(data => setBoards(data.boards)).catch(err => setError(err.message)) }, [user])
  const selectedId = selected?.id
  useEffect(() => { if (!selectedId) return; request(`/boards/${selectedId}`).then(data => setMembers(data.members)).catch(err => { setError(err.message); setSelected(null) }) }, [selectedId])
  const clear = () => { setError(''); setSuccess(''); setForm({}) }
  const open = (name, initial = {}) => { clear(); setForm(initial); setModal(name) }
  const close = () => { setModal(null); clear() }
  const submit = async (event) => {
    event.preventDefault(); setError(''); setSuccess(''); setBusy(true)
    try {
      if (!user) {
        const data = await request(`/auth/${authMode}`, { method: 'POST', body: JSON.stringify(form) })
        localStorage.setItem('tasklane_token', data.token); setUser(data.user); setForm({})
      } else if (modal === 'create') {
        const data = await request('/boards', { method: 'POST', body: JSON.stringify({ title: form.title }) })
        setBoards(current => [data.board, ...current]); close(); setSelected(data.board)
      } else if (modal === 'rename') {
        const data = await request(`/boards/${selected.id}`, { method: 'PATCH', body: JSON.stringify({ title: form.title }) })
        setBoards(current => current.map(board => board.id === data.board.id ? data.board : board)); setSelected(data.board); close()
      } else if (modal === 'password') {
        const data = await request('/auth/change-password', { method: 'POST', body: JSON.stringify(form) })
        setForm({}); setSuccess(data.message)
      } else if (modal === 'delete') {
        await request(`/boards/${selected.id}`, { method: 'DELETE' })
        setBoards(current => current.filter(board => board.id !== selected.id)); setSelected(null); close()
      }
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }
  const signOut = () => { localStorage.removeItem('tasklane_token'); setUser(null); setBoards([]); setSelected(null); clear() }
  const change = event => setForm(current => ({ ...current, [event.target.name]: event.target.value }))
  if (checking) return <div className="loading-screen"><Logo/><p>Loading your workspace…</p></div>
  if (!user) return <div className="auth-page"><div className="auth-art"><Logo/><div className="art-content"><div className="art-kicker">A CLEARER WAY TO WORK</div><h1>Bring your team’s best ideas to life.</h1><p>A calm space for your boards, your people, and the work that matters.</p><div className="art-preview"><div className="preview-top"><span className="tiny-star">✦</span> Product launch <span className="preview-dots">•••</span></div><div className="preview-row"><span className="preview-check">✓</span><span>Plan the next milestone</span><span className="preview-pill">Done</span></div><div className="preview-row"><span className="preview-circle"/><span>Review designs together</span><span className="preview-pill purple">In progress</span></div></div></div><div className="art-foot">Stay aligned. Move forward.</div></div><main className="auth-main"><div className="mobile-logo"><Logo/></div><div className="auth-card"><div className="eyebrow">WELCOME TO TASKLANE</div><h2>{authMode === 'login' ? 'Welcome back' : 'Create your account'}</h2><p className="muted">{authMode === 'login' ? 'Enter your details to sign in to your workspace.' : 'Start organizing your team’s work in one place.'}</p><div className="auth-tabs"><button className={authMode === 'login' ? 'active' : ''} onClick={() => { clear(); setAuthMode('login') }}>Log in</button><button className={authMode === 'signup' ? 'active' : ''} onClick={() => { clear(); setAuthMode('signup') }}>Sign up</button></div><form onSubmit={submit}>{authMode === 'signup' && <label>Full name<input name="name" value={form.name || ''} onChange={change} placeholder="Your name" required maxLength="100" autoComplete="name"/></label>}<label>Email address<input name="email" type="email" value={form.email || ''} onChange={change} placeholder="you@example.com" required autoComplete="email"/></label><label>Password<input name="password" type="password" value={form.password || ''} onChange={change} placeholder={authMode === 'signup' ? 'At least 8 characters' : 'Enter your password'} minLength={authMode === 'signup' ? 8 : undefined} required autoComplete={authMode === 'login' ? 'current-password' : 'new-password'}/></label>{error && <div className="notice error" role="alert">{error}</div>}<button className="primary full" disabled={busy}>{busy ? 'Please wait…' : authMode === 'login' ? 'Log in to workspace' : 'Create account'} <Icon name="arrow" size={18}/></button></form><p className="auth-bottom">{authMode === 'login' ? 'New to Tasklane?' : 'Already have an account?'} <button className="text-button" onClick={() => { clear(); setAuthMode(authMode === 'login' ? 'signup' : 'login') }}>{authMode === 'login' ? 'Create an account' : 'Log in'}</button></p></div><div className="auth-legal">© 2026 Tasklane. Made for focused teams.</div></main></div>
  const filtered = boards.filter(board => board.title.toLowerCase().includes(search.toLowerCase()))
  return <div className="app-shell"><aside className="sidebar"><Logo/><div className="sidebar-section">WORKSPACE</div><button className="nav-item active" onClick={() => setSelected(null)}><Icon name="grid"/> All boards</button><div className="sidebar-divider"/><div className="sidebar-section">YOUR BOARDS <button aria-label="Create board" onClick={() => open('create')}><Icon name="plus" size={16}/></button></div><div className="sidebar-boards">{boards.map(board => <button key={board.id} className={`sidebar-board ${selected?.id === board.id ? 'selected' : ''}`} onClick={() => setSelected(board)}><span className="board-mini">{board.title.charAt(0).toUpperCase()}</span><span>{board.title}</span></button>)}</div><div className="sidebar-bottom"><button className="nav-item" onClick={() => open('password')}><Icon name="lock"/> Change password</button><button className="profile" onClick={signOut} title="Log out"><span className="avatar">{user.name.charAt(0).toUpperCase()}</span><span><strong>{user.name}</strong><small>Log out</small></span><Icon name="arrow" size={17}/></button></div></aside><main className="dashboard"><header className="topbar"><div className="mobile-logo"><Logo/></div><div className="crumb">Workspace <span>/</span> {selected ? selected.title : 'All boards'}</div><div className="top-actions"><span className="top-avatar">{user.name.charAt(0).toUpperCase()}</span><button className="mobile-logout" onClick={signOut}>Log out</button></div></header><div className="content">{error && !modal && <div className="notice error" role="alert">{error}</div>}{selected ? <><button className="back-link" onClick={() => setSelected(null)}>← All boards</button><div className="page-heading"><div><div className="eyebrow">BOARD OVERVIEW</div><h1>{selected.title}</h1><p className="muted">A place for your team to get things done.</p></div>{selected.ownerId === user.id && <div className="heading-actions"><button className="secondary" onClick={() => open('rename', { title: selected.title })}><Icon name="edit" size={17}/> Rename</button><button className="secondary danger" onClick={() => open('delete')}><Icon name="trash" size={17}/> Delete</button></div>}</div><div className="detail-grid"><section className="panel members-panel"><div className="panel-heading"><div><h2>Board members</h2><p>People collaborating on this board</p></div><span className="count-pill">{members.length}</span></div><div className="member-list">{members.map(member => <div className="member-row" key={member.id}><span className="avatar">{member.name.charAt(0).toUpperCase()}</span><div><strong>{member.name}</strong><small>{member.email}</small></div>{member.id === selected.ownerId && <span className="owner-badge">Owner</span>}</div>)}</div></section></div><BoardWork board={selected} members={members} user={user} onMemberAdded={member => setMembers(current => [...current, member])}/></> : <><div className="page-heading"><div><div className="eyebrow">YOUR WORKSPACE</div><h1>Good to see you, {user.name.split(' ')[0]} <span className="wave">✳</span></h1><p className="muted">Keep everything moving, one board at a time.</p></div><button className="primary" onClick={() => open('create')}><Icon name="plus" size={18}/> New board</button></div><div className="overview-card"><div><span className="overview-label">YOUR BOARDS</span><strong>{boards.length.toString().padStart(2, '0')}</strong><span className="overview-sub">Spaces to organize your work</span></div><div className="overview-art"><span/><span/><span/></div></div><div className="section-heading"><div><h2>All boards</h2><p>Your projects, all in one place</p></div><input className="search" placeholder="Search boards…" value={search} onChange={e => setSearch(e.target.value)} aria-label="Search boards"/></div>{filtered.length ? <div className="board-grid">{filtered.map((board, index) => <button key={board.id} className="board-card" onClick={() => setSelected(board)}><div className={`board-icon color-${index % 4}`}>{board.title.charAt(0).toUpperCase()}</div><div className="board-card-body"><h3>{board.title}</h3><p>{board.ownerId === user.id ? 'Your board' : 'Team board'}</p></div><div className="board-card-foot"><span><Icon name="people" size={16}/> Team workspace</span><Icon name="arrow" size={18}/></div></button>)}</div> : <div className="empty-state"><div className="empty-icon"><Icon name="grid" size={28}/></div><h3>{search ? 'No boards found' : 'Your first board starts here'}</h3><p>{search ? 'Try a different search.' : 'Create a space to organize your team’s work.'}</p>{!search && <button className="primary" onClick={() => open('create')}><Icon name="plus" size={18}/> Create a board</button>}</div>}</>}</div></main><nav className="mobile-nav"><button onClick={() => setSelected(null)}><Icon name="grid" size={20}/> Boards</button><button onClick={() => open('create')}><Icon name="plus" size={20}/> New</button><button onClick={() => open('password')}><Icon name="lock" size={20}/> Password</button></nav>{modal && <Modal title={{ create: 'Create a board', rename: 'Rename board', password: 'Change password', delete: 'Delete board' }[modal]} onClose={close}><form onSubmit={submit}>{modal === 'create' || modal === 'rename' ? <><p className="modal-copy">Give your board a clear name your team will recognize.</p><label>Board name<input name="title" value={form.title || ''} onChange={change} placeholder="e.g. Product launch" minLength="2" maxLength="200" autoFocus required/></label></> : modal === 'password' ? <><p className="modal-copy">Choose a new password with at least 8 characters.</p><label>Current password<input name="oldPassword" type="password" value={form.oldPassword || ''} onChange={change} required autoComplete="current-password"/></label><label>New password<input name="newPassword" type="password" value={form.newPassword || ''} onChange={change} required minLength="8" autoComplete="new-password"/></label></> : <p className="modal-copy">Delete “{selected?.title}” and its tasks and comments? This cannot be undone.</p>}{error && <div className="notice error" role="alert">{error}</div>}{success && <div className="notice success" role="status">{success}</div>}<div className="modal-actions"><button type="button" className="secondary" onClick={close}>Cancel</button><button className={`primary ${modal === 'delete' ? 'delete-button' : ''}`} disabled={busy}>{busy ? 'Please wait…' : { create: 'Create board', rename: 'Save changes', password: 'Update password', delete: 'Delete board' }[modal]}</button></div></form></Modal>}</div>
}
export default App
