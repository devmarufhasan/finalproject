import { useEffect, useState } from 'react'

const API = '/api'
async function api(path, method = 'GET', body) {
  const token = localStorage.getItem('tasklane_token')
  const response = await fetch(API + path, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, ...(body ? { body: JSON.stringify(body) } : {}) })
  if (response.status === 204) return null
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error || 'Something went wrong.')
  return data
}
const columns = [{ status: 'To Do', label: 'To Do', tone: 'todo' }, { status: 'Doing', label: 'In Progress', tone: 'doing' }, { status: 'Done', label: 'Done', tone: 'done' }]
const dateOnly = value => value ? new Date(value).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : 'No due date'

export default function BoardWork({ board, members, user, onMemberAdded }) {
  const [tasks, setTasks] = useState([])
  const [filters, setFilters] = useState({ status: '', assigneeId: '', dueDate: '', overdue: false })
  const [taskForm, setTaskForm] = useState({ title: '', status: 'To Do', assigneeId: '', dueDate: '' })
  const [showTaskForm, setShowTaskForm] = useState(false)
  const [activeTask, setActiveTask] = useState(null)
  const [comments, setComments] = useState([])
  const [commentBody, setCommentBody] = useState('')
  const [inviteEmail, setInviteEmail] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [draggedId, setDraggedId] = useState(null)
  const [overColumn, setOverColumn] = useState(null)
  const query = new URLSearchParams()
  if (filters.status) query.set('status', filters.status)
  if (filters.assigneeId) query.set('assigneeId', filters.assigneeId)
  if (filters.dueDate) query.set('dueDate', filters.dueDate)
  if (filters.overdue) query.set('overdue', 'true')
  const filterQuery = query.toString()
  useEffect(() => { let cancelled = false; api(`/boards/${board.id}/tasks${filterQuery ? `?${filterQuery}` : ''}`).then(data => { if (!cancelled) setTasks(data.tasks) }).catch(err => { if (!cancelled) setError(err.message) }); return () => { cancelled = true } }, [board.id, filterQuery])
  useEffect(() => { if (!activeTask) return; let cancelled = false; api(`/tasks/${activeTask.id}/comments`).then(data => { if (!cancelled) setComments(data.comments) }).catch(err => { if (!cancelled) setError(err.message) }); return () => { cancelled = true } }, [activeTask])
  const refresh = async () => { const data = await api(`/boards/${board.id}/tasks${filterQuery ? `?${filterQuery}` : ''}`); setTasks(data.tasks) }
  const run = async (callback) => { setError(''); setMessage(''); setBusy(true); try { await callback() } catch (err) { setError(err.message) } finally { setBusy(false) } }
  const createTask = event => { event.preventDefault(); run(async () => { await api(`/boards/${board.id}/tasks`, 'POST', { ...taskForm, assigneeId: taskForm.assigneeId || null, dueDate: taskForm.dueDate || null }); setTaskForm({ title: '', status: 'To Do', assigneeId: '', dueDate: '' }); setShowTaskForm(false); await refresh(); setMessage('Task created.') }) }
  const invite = event => { event.preventDefault(); run(async () => { const data = await api(`/boards/${board.id}/members`, 'POST', { email: inviteEmail }); onMemberAdded(data.member); setInviteEmail(''); setMessage(`${data.member.name} added to the board.`) }) }
  const updateStatus = (task, status) => {
    if (task.status === status || busy) return
    run(async () => {
      const previous = tasks
      setTasks(current => current.map(item => item.id === task.id ? { ...item, status, overdue: Boolean(item.dueDate && new Date(item.dueDate) < new Date() && status !== 'Done') } : item))
      try {
        const data = await api(`/tasks/${task.id}`, 'PATCH', { status })
        if (activeTask?.id === task.id) setActiveTask(data.task)
        await refresh()
      } catch (error) { setTasks(previous); throw error }
    })
  }
  const dropTask = (event, status) => {
    event.preventDefault()
    const id = Number(event.dataTransfer.getData('text/plain') || draggedId)
    const task = tasks.find(item => item.id === id)
    setOverColumn(null); setDraggedId(null)
    if (task) updateStatus(task, status)
  }
  const addComment = event => { event.preventDefault(); run(async () => { const data = await api(`/tasks/${activeTask.id}/comments`, 'POST', { body: commentBody }); setComments(current => [data.comment, ...current]); setCommentBody('') }) }
  const removeComment = comment => run(async () => { await api(`/comments/${comment.id}`, 'DELETE'); setComments(current => current.filter(item => item.id !== comment.id)) })
  return <div className="board-work">
    {error && <div className="notice error" role="alert">{error}</div>}{message && <div className="notice success" role="status">{message}</div>}
    {board.ownerId === user.id && <section className="panel invite-panel"><div><h2>Invite a teammate</h2><p>They need a Tasklane account first. Add them with their registered email.</p></div><form onSubmit={invite} className="invite-form"><input type="email" placeholder="teammate@example.com" aria-label="Teammate email" value={inviteEmail} onChange={event => setInviteEmail(event.target.value)} required/><button className="primary" disabled={busy}>Add member</button></form></section>}
    <section className="panel task-panel"><div className="task-heading"><div><h2>Tasks</h2><p>See what your team is working on.</p></div><button className="primary" onClick={() => setShowTaskForm(value => !value)}>+ New task</button></div>
      {showTaskForm && <form className="task-form" onSubmit={createTask}><label>Task title<input value={taskForm.title} onChange={event => setTaskForm(current => ({ ...current, title: event.target.value }))} placeholder="What needs to be done?" minLength="2" maxLength="200" required/></label><div className="task-form-grid"><label>Status<select value={taskForm.status} onChange={event => setTaskForm(current => ({ ...current, status: event.target.value }))}><option>To Do</option><option>Doing</option><option>Done</option></select></label><label>Assignee<select value={taskForm.assigneeId} onChange={event => setTaskForm(current => ({ ...current, assigneeId: event.target.value }))}><option value="">Unassigned</option>{members.map(member => <option key={member.id} value={member.id}>{member.name}</option>)}</select></label><label>Due date<input type="date" value={taskForm.dueDate} onChange={event => setTaskForm(current => ({ ...current, dueDate: event.target.value }))}/></label></div><div className="task-form-actions"><button type="button" className="secondary" onClick={() => setShowTaskForm(false)}>Cancel</button><button className="primary" disabled={busy}>Create task</button></div></form>}
      <div className="task-filters"><label>Status<select value={filters.status} onChange={event => setFilters(current => ({ ...current, status: event.target.value }))}><option value="">All statuses</option><option>To Do</option><option>Doing</option><option>Done</option></select></label><label>Assignee<select value={filters.assigneeId} onChange={event => setFilters(current => ({ ...current, assigneeId: event.target.value }))}><option value="">All assignees</option><option value="unassigned">Unassigned</option>{members.map(member => <option key={member.id} value={member.id}>{member.name}</option>)}</select></label><label>Due by<input type="date" value={filters.dueDate} onChange={event => setFilters(current => ({ ...current, dueDate: event.target.value }))}/></label><label className="overdue-toggle"><input type="checkbox" checked={filters.overdue} onChange={event => setFilters(current => ({ ...current, overdue: event.target.checked }))}/> Overdue only</label><button className="clear-filters" onClick={() => setFilters({ status: '', assigneeId: '', dueDate: '', overdue: false })}>Clear filters</button></div>
      <div className="kanban-board" aria-label="Task board">{columns.map(column => {
        const columnTasks = tasks.filter(task => task.status === column.status)
        return <section key={column.status} className={`kanban-column ${column.tone} ${overColumn === column.status ? 'drop-target' : ''}`}
          onDragOver={event => { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; setOverColumn(column.status) }}
          onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOverColumn(null) }}
          onDrop={event => dropTask(event, column.status)}>
          <div className="kanban-column-head"><span className="column-indicator"/><h3>{column.label}</h3><span className="column-count">{columnTasks.length}</span></div>
          <div className="kanban-cards">{columnTasks.length ? columnTasks.map(task => <button key={task.id} type="button" className={`kanban-card ${draggedId === task.id ? 'dragging' : ''}`} draggable={!busy}
            onDragStart={event => { event.dataTransfer.setData('text/plain', String(task.id)); event.dataTransfer.effectAllowed = 'move'; setDraggedId(task.id) }}
            onDragEnd={() => { setDraggedId(null); setOverColumn(null) }}
            onClick={() => { if (draggedId) return; setActiveTask(task); setComments([]); setError('') }}>
            <div className="kanban-card-top"><span className="task-number">TASK-{String(task.id).padStart(3, '0')}</span><span className="drag-handle" aria-hidden="true">⠿</span></div>
            <strong className="kanban-title">{task.title}</strong>
            <div className="kanban-card-tags">{task.overdue && <span className="overdue-badge">Overdue</span>}{task.dueDate && <span className="due-tag">◷ {dateOnly(task.dueDate)}</span>}</div>
            <div className="kanban-card-bottom"><span className="assignee-avatar">{members.find(member => member.id === task.assigneeId)?.name.charAt(0).toUpperCase() || '—'}</span><span>{members.find(member => member.id === task.assigneeId)?.name || 'Unassigned'}</span><span className="card-arrow">↗</span></div>
          </button>) : <div className="kanban-empty">Drop a task here</div>}</div>
        </section>
      })}</div>
      {!tasks.length && <p className="kanban-no-results">No tasks yet, or none match these filters. Create a task or clear filters.</p>}
    </section>
    {activeTask && <div className="modal-backdrop" onMouseDown={() => setActiveTask(null)}><section className="modal task-modal" role="dialog" aria-modal="true" aria-label={activeTask.title} onMouseDown={event => event.stopPropagation()}><div className="modal-head"><div><span className="eyebrow">TASK DETAILS</span><h2>{activeTask.title}</h2></div><button className="icon-button" aria-label="Close" onClick={() => setActiveTask(null)}>×</button></div><div className="task-meta"><span>{dateOnly(activeTask.dueDate)}</span>{activeTask.overdue && <span className="overdue-badge">Overdue</span>}</div><label>Status<select value={activeTask.status} disabled={busy} onChange={event => updateStatus(activeTask, event.target.value)}><option>To Do</option><option>Doing</option><option>Done</option></select></label><div className="comment-section"><h3>Comments</h3><form onSubmit={addComment}><textarea value={commentBody} onChange={event => setCommentBody(event.target.value)} placeholder="Write a comment…" maxLength="2000" required/><button className="primary" disabled={busy || !commentBody.trim()}>Post comment</button></form>{error && <div className="notice error" role="alert">{error}</div>}<div className="comment-list">{comments.length ? comments.map(comment => <div className="comment" key={comment.id}><span className="avatar">{comment.authorName.charAt(0).toUpperCase()}</span><div className="comment-content"><div className="comment-top"><strong>{comment.authorName}</strong><time>{new Date(comment.createdAt).toLocaleString()}</time></div><p>{comment.body}</p>{comment.authorId === user.id && <button onClick={() => removeComment(comment)} disabled={busy}>Delete</button>}</div></div>) : <p className="no-comments">No comments yet. Start the conversation.</p>}</div></div></section></div>}
  </div>
}
