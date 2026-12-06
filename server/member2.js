const express = require('express');
const { and, eq, lte, gt, inArray, isNull, ne, desc } = require('drizzle-orm');
const { db } = require('./db');
const { users, boards, boardMembers, tasks, comments } = require('./db/schema');
const { requireAuth } = require('./auth');

const router = express.Router();
router.use(requireAuth);
const fail = (res, status, error) => res.status(status).json({ error });
const boardId = (value) => Number.isSafeInteger(Number(value)) && Number(value) > 0 ? Number(value) : null;
async function access(id, userId) {
  const [board] = await db.select().from(boards).where(eq(boards.id, id)).limit(1);
  if (!board) return { status: 404, error: 'Board not found.' };
  if (board.ownerId === userId) return { board };
  const [member] = await db.select({ userId: boardMembers.userId }).from(boardMembers).where(and(eq(boardMembers.boardId, id), eq(boardMembers.userId, userId))).limit(1);
  return member ? { board } : { status: 403, error: 'You cannot access this board.' };
}
async function taskAccess(id, userId) {
  const [task] = await db.select().from(tasks).where(eq(tasks.id, id)).limit(1);
  if (!task) return { status: 404, error: 'Task not found.' };
  return { task, ...(await access(task.boardId, userId)) };
}
const decorate = (task) => ({ ...task, overdue: Boolean(task.dueDate && task.dueDate < new Date() && task.status !== 'Done') });

router.post('/boards/:id/members', async (req, res, next) => {
  try {
    const id = boardId(req.params.id);
    if (!id) return fail(res, 400, 'Invalid board ID.');
    const result = await access(id, req.user.id);
    if (result.status) return fail(res, result.status, result.error);
    if (result.board.ownerId !== req.user.id) return fail(res, 403, 'Only the board owner can add members.');
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(res, 400, 'Enter a valid email address.');
    const [user] = await db.select({ id: users.id, name: users.name, email: users.email }).from(users).where(eq(users.email, email)).limit(1);
    if (!user) return fail(res, 404, 'No registered user has this email. Ask them to sign up first.');
    const [existing] = await db.select().from(boardMembers).where(and(eq(boardMembers.boardId, id), eq(boardMembers.userId, user.id))).limit(1);
    if (existing || result.board.ownerId === user.id) return fail(res, 409, 'This user is already a board member.');
    await db.insert(boardMembers).values({ boardId: id, userId: user.id });
    res.status(201).json({ member: user });
  } catch (error) { next(error); }
});

router.get('/boards/:id/tasks', async (req, res, next) => {
  try {
    const id = boardId(req.params.id);
    if (!id) return fail(res, 400, 'Invalid board ID.');
    const result = await access(id, req.user.id);
    if (result.status) return fail(res, result.status, result.error);
    const { status, assigneeId, dueDate, overdue } = req.query;
    const conditions = [eq(tasks.boardId, id)];
    if (status) {
      if (!['To Do', 'Doing', 'Done'].includes(status)) return fail(res, 400, 'Invalid status filter.');
      conditions.push(eq(tasks.status, status));
    }
    if (assigneeId) {
      if (assigneeId === 'unassigned') conditions.push(isNull(tasks.assigneeId));
      else if (boardId(assigneeId)) conditions.push(eq(tasks.assigneeId, Number(assigneeId)));
      else return fail(res, 400, 'Invalid assignee filter.');
    }
    if (dueDate) {
      const end = new Date(`${dueDate}T23:59:59.999Z`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate) || Number.isNaN(end.getTime())) return fail(res, 400, 'Invalid due date filter.');
      conditions.push(lte(tasks.dueDate, end));
    }
    if (overdue === 'true') { conditions.push(lte(tasks.dueDate, new Date()), ne(tasks.status, 'Done')); }
    const rows = await db.select().from(tasks).where(and(...conditions)).orderBy(desc(tasks.createdAt));
    res.json({ tasks: rows.map(decorate) });
  } catch (error) { next(error); }
});
router.post('/boards/:id/tasks', async (req, res, next) => {
  try {
    const id = boardId(req.params.id);
    if (!id) return fail(res, 400, 'Invalid board ID.');
    const result = await access(id, req.user.id);
    if (result.status) return fail(res, result.status, result.error);
    const title = typeof req.body.title === 'string' ? req.body.title.trim() : '';
    if (title.length < 2 || title.length > 200) return fail(res, 400, 'Task title must be 2–200 characters.');
    const status = req.body.status || 'To Do';
    if (!['To Do', 'Doing', 'Done'].includes(status)) return fail(res, 400, 'Invalid task status.');
    const assigneeId = req.body.assigneeId ? boardId(req.body.assigneeId) : null;
    if (req.body.assigneeId && !assigneeId) return fail(res, 400, 'Invalid assignee.');
    if (assigneeId) { const [member] = await db.select().from(boardMembers).where(and(eq(boardMembers.boardId, id), eq(boardMembers.userId, assigneeId))).limit(1); if (!member && result.board.ownerId !== assigneeId) return fail(res, 400, 'Assignee must be a board member.'); }
    const dueDate = req.body.dueDate ? new Date(`${req.body.dueDate}T23:59:59.999Z`) : null;
    if (dueDate && Number.isNaN(dueDate.getTime())) return fail(res, 400, 'Invalid due date.');
    const [task] = await db.insert(tasks).values({ boardId: id, title, status, assigneeId, dueDate }).returning();
    res.status(201).json({ task: decorate(task) });
  } catch (error) { if (error.code === '23505') return fail(res, 409, 'A task with this title already exists on the board.'); next(error); }
});
router.patch('/tasks/:id', async (req, res, next) => {
  try {
    const id = boardId(req.params.id);
    if (!id) return fail(res, 400, 'Invalid task ID.');
    const result = await taskAccess(id, req.user.id);
    if (result.status) return fail(res, result.status, result.error);
    const changes = {};
    if (req.body.status !== undefined) { if (!['To Do', 'Doing', 'Done'].includes(req.body.status)) return fail(res, 400, 'Invalid task status.'); changes.status = req.body.status; }
    if (req.body.title !== undefined) { const title = typeof req.body.title === 'string' ? req.body.title.trim() : ''; if (title.length < 2 || title.length > 200) return fail(res, 400, 'Task title must be 2–200 characters.'); changes.title = title; }
    if (req.body.assigneeId !== undefined) { const userId = req.body.assigneeId ? boardId(req.body.assigneeId) : null; if (req.body.assigneeId && !userId) return fail(res, 400, 'Invalid assignee.'); if (userId) { const [member] = await db.select().from(boardMembers).where(and(eq(boardMembers.boardId, result.task.boardId), eq(boardMembers.userId, userId))).limit(1); if (!member && result.board.ownerId !== userId) return fail(res, 400, 'Assignee must be a board member.'); } changes.assigneeId = userId; }
    if (req.body.dueDate !== undefined) { const date = req.body.dueDate ? new Date(`${req.body.dueDate}T23:59:59.999Z`) : null; if (date && Number.isNaN(date.getTime())) return fail(res, 400, 'Invalid due date.'); changes.dueDate = date; }
    if (!Object.keys(changes).length) return fail(res, 400, 'No changes provided.');
    const [task] = await db.update(tasks).set(changes).where(eq(tasks.id, id)).returning();
    res.json({ task: decorate(task) });
  } catch (error) { next(error); }
});
router.get('/tasks/:id/comments', async (req, res, next) => {
  try {
    const id = boardId(req.params.id);
    if (!id) return fail(res, 400, 'Invalid task ID.');
    const result = await taskAccess(id, req.user.id);
    if (result.status) return fail(res, result.status, result.error);
    const rows = await db.select({ id: comments.id, taskId: comments.taskId, authorId: comments.authorId, body: comments.body, createdAt: comments.createdAt, authorName: users.name }).from(comments).innerJoin(users, eq(users.id, comments.authorId)).where(eq(comments.taskId, id)).orderBy(desc(comments.createdAt));
    res.json({ comments: rows });
  } catch (error) { next(error); }
});
router.post('/tasks/:id/comments', async (req, res, next) => {
  try {
    const id = boardId(req.params.id);
    if (!id) return fail(res, 400, 'Invalid task ID.');
    const result = await taskAccess(id, req.user.id);
    if (result.status) return fail(res, result.status, result.error);
    const body = typeof req.body.body === 'string' ? req.body.body.trim() : '';
    if (!body || body.length > 2000) return fail(res, 400, 'Comment must be 1–2000 characters.');
    const [comment] = await db.insert(comments).values({ taskId: id, authorId: req.user.id, body }).returning();
    res.status(201).json({ comment: { ...comment, authorName: req.user.name } });
  } catch (error) { next(error); }
});
router.delete('/comments/:id', async (req, res, next) => {
  try {
    const id = boardId(req.params.id);
    if (!id) return fail(res, 400, 'Invalid comment ID.');
    const [comment] = await db.select().from(comments).where(eq(comments.id, id)).limit(1);
    if (!comment) return fail(res, 404, 'Comment not found.');
    const result = await taskAccess(comment.taskId, req.user.id);
    if (result.status) return fail(res, result.status, result.error);
    if (comment.authorId !== req.user.id) return fail(res, 403, 'You can only delete your own comment.');
    await db.delete(comments).where(eq(comments.id, id));
    res.status(204).end();
  } catch (error) { next(error); }
});
module.exports = router;
