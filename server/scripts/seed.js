require('dotenv').config();
const { hashPassword } = require('../auth');
const { db } = require('../db');
const { users, boards, boardMembers, tasks, comments } = require('../db/schema');
const { and, eq } = require('drizzle-orm');

const demoHash = hashPassword;

async function seed() {
  const people = [
    { name: 'Ayesha Rahman', email: 'ayesha@example.com' },
    { name: 'Rafi Hasan', email: 'rafi@example.com' },
    { name: 'Nila Karim', email: 'nila@example.com' },
  ];
  const savedUsers = [];
  for (const person of people) {
    const [user] = await db.insert(users).values({ ...person, passwordHash: demoHash('Demo12345!') })
      .onConflictDoUpdate({ target: users.email, set: { name: person.name } }).returning();
    savedUsers.push(user);
  }
  const [owner, member, anotherMember] = savedUsers;
  let [board] = await db.select().from(boards).where(and(eq(boards.title, 'Capstone Project'), eq(boards.ownerId, owner.id))).limit(1);
  if (!board) [board] = await db.insert(boards).values({ title: 'Capstone Project', ownerId: owner.id }).returning();
  for (const user of savedUsers) {
    await db.insert(boardMembers).values({ boardId: board.id, userId: user.id }).onConflictDoNothing();
  }
  const examples = [
    { title: 'Design login page', status: 'Done', assigneeId: owner.id, dueDate: new Date('2026-12-10T12:00:00Z') },
    { title: 'Create board API', status: 'Doing', assigneeId: member.id, dueDate: new Date('2026-12-15T12:00:00Z') },
    { title: 'Test invitation flow', status: 'To Do', assigneeId: anotherMember.id, dueDate: new Date('2026-12-20T12:00:00Z') },
    { title: 'Write documentation', status: 'To Do', assigneeId: null, dueDate: null },
  ];
  for (const example of examples) {
    const [task] = await db.insert(tasks).values({ boardId: board.id, ...example })
      .onConflictDoUpdate({ target: [tasks.boardId, tasks.title], set: { status: example.status, assigneeId: example.assigneeId, dueDate: example.dueDate } }).returning();
    const body = `Demo comment for ${example.title}`;
    const existing = await db.select({ id: comments.id }).from(comments)
      .where(and(eq(comments.taskId, task.id), eq(comments.authorId, owner.id), eq(comments.body, body))).limit(1);
    if (!existing.length) await db.insert(comments).values({ taskId: task.id, authorId: owner.id, body });
  }
  console.log('Seed complete: 3 users, 1 board, 3 board members, 4 tasks, 4 comments.');
}

seed().catch((error) => { console.error('Seed failed:', error); process.exitCode = 1; });
