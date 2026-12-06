require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { eq, and, or, desc } = require('drizzle-orm');
const { db } = require('./db');
const { users, boards, boardMembers } = require('./db/schema');
const { hashPassword, verifyPassword, tokenFor, requireAuth } = require('./auth');

const app = express();
app.use(cors());
app.use(express.json());
const safeUser = ({ id, name, email }) => ({ id, name, email });
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const fail = (res, status, error) => res.status(status).json({ error });
const validTitle = (value) => typeof value === 'string' && value.trim().length >= 2 && value.trim().length <= 200;

app.get('/', (_req, res) => res.json({ message: 'Server is running!' }));
app.post('/api/auth/signup', async (req, res, next) => {
  try {
    const name = req.body.name?.trim();
    const email = req.body.email?.trim().toLowerCase();
    const password = req.body.password;
    if (!name || name.length > 100 || !emailPattern.test(email || '') || typeof password !== 'string' || password.length < 8) return fail(res, 400, 'Enter a name, valid email and password of at least 8 characters.');
    const [exists] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
    if (exists) return fail(res, 409, 'This email is already registered.');
    const [user] = await db.insert(users).values({ name, email, passwordHash: hashPassword(password) }).returning();
    res.status(201).json({ user: safeUser(user), token: tokenFor(user.id) });
  } catch (error) { next(error); }
});
app.post('/api/auth/login', async (req, res, next) => {
  try {
    const email = req.body.email?.trim().toLowerCase();
    const password = req.body.password;
    if (!email || typeof password !== 'string') return fail(res, 400, 'Enter your email and password.');
    const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (!user) return fail(res, 401, 'Invalid email or password.');
    if (user.lockedUntil && user.lockedUntil > new Date()) return fail(res, 423, 'Account locked. Try again in 5 minutes.');
    if (!verifyPassword(password, user.passwordHash)) {
      const attempts = user.failedLoginAttempts + 1;
      await db.update(users).set({ failedLoginAttempts: attempts >= 3 ? 0 : attempts, lockedUntil: attempts >= 3 ? new Date(Date.now() + 300000) : null }).where(eq(users.id, user.id));
      return fail(res, 401, attempts >= 3 ? 'Account locked for 5 minutes after 3 failed attempts.' : 'Invalid email or password.');
    }
    await db.update(users).set({ failedLoginAttempts: 0, lockedUntil: null }).where(eq(users.id, user.id));
    res.json({ user: safeUser(user), token: tokenFor(user.id) });
  } catch (error) { next(error); }
});
app.get('/api/auth/me', requireAuth, (req, res) => res.json({ user: req.user }));
app.post('/api/auth/change-password', requireAuth, async (req, res, next) => {
  try {
    const { oldPassword, newPassword } = req.body;
    if (typeof oldPassword !== 'string' || typeof newPassword !== 'string' || newPassword.length < 8 || newPassword === oldPassword) return fail(res, 400, 'New password must be at least 8 characters and different from the old password.');
    const [user] = await db.select().from(users).where(eq(users.id, req.user.id)).limit(1);
    if (!verifyPassword(oldPassword, user.passwordHash)) return fail(res, 400, 'Old password is incorrect.');
    await db.update(users).set({ passwordHash: hashPassword(newPassword) }).where(eq(users.id, user.id));
    res.json({ message: 'Password changed successfully.' });
  } catch (error) { next(error); }
});
app.get('/api/boards', requireAuth, async (req, res, next) => {
  try {
    const memberships = await db.select({ boardId: boardMembers.boardId }).from(boardMembers).where(eq(boardMembers.userId, req.user.id));
    const ids = memberships.map((entry) => entry.boardId);
    const result = await db.select().from(boards).where(ids.length ? or(eq(boards.ownerId, req.user.id), ...ids.map((id) => eq(boards.id, id))) : eq(boards.ownerId, req.user.id)).orderBy(desc(boards.createdAt));
    res.json({ boards: result });
  } catch (error) { next(error); }
});
app.post('/api/boards', requireAuth, async (req, res, next) => {
  try {
    if (!validTitle(req.body.title)) return fail(res, 400, 'Board title must be 2–200 characters.');
    const [board] = await db.insert(boards).values({ title: req.body.title.trim(), ownerId: req.user.id }).returning();
    await db.insert(boardMembers).values({ boardId: board.id, userId: req.user.id }).onConflictDoNothing();
    res.status(201).json({ board });
  } catch (error) { next(error); }
});
app.get('/api/boards/:id', requireAuth, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return fail(res, 400, 'Invalid board ID.');
    const [board] = await db.select().from(boards).where(eq(boards.id, id)).limit(1);
    if (!board) return fail(res, 404, 'Board not found.');
    const [membership] = await db.select().from(boardMembers).where(and(eq(boardMembers.boardId, id), eq(boardMembers.userId, req.user.id))).limit(1);
    if (board.ownerId !== req.user.id && !membership) return fail(res, 403, 'You cannot access this board.');
    const members = await db.select({ id: users.id, name: users.name, email: users.email }).from(boardMembers).innerJoin(users, eq(users.id, boardMembers.userId)).where(eq(boardMembers.boardId, id));
    res.json({ board, members });
  } catch (error) { next(error); }
});
app.patch('/api/boards/:id', requireAuth, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || !validTitle(req.body.title)) return fail(res, 400, 'Enter a valid board title.');
    const [board] = await db.update(boards).set({ title: req.body.title.trim() }).where(and(eq(boards.id, id), eq(boards.ownerId, req.user.id))).returning();
    if (!board) return fail(res, 404, 'Board not found or you are not its owner.');
    res.json({ board });
  } catch (error) { next(error); }
});
app.delete('/api/boards/:id', requireAuth, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return fail(res, 400, 'Invalid board ID.');
    const [board] = await db.delete(boards).where(and(eq(boards.id, id), eq(boards.ownerId, req.user.id))).returning();
    if (!board) return fail(res, 404, 'Board not found or you are not its owner.');
    res.status(204).end();
  } catch (error) { next(error); }
});
app.use('/api', require('./member2'));
app.use((error, _req, res, _next) => { console.error(error); res.status(500).json({ error: 'Something went wrong. Please try again.' }); });
app.listen(process.env.PORT || 5001, () => console.log(`Server running on http://localhost:${process.env.PORT || 5001}`));
