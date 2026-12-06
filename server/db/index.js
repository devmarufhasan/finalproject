const { neon } = require('@neondatabase/serverless');
const { drizzle } = require('drizzle-orm/neon-http');

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is missing. Add your Neon connection string to server/.env');
}

const sql = neon(process.env.DATABASE_URL);
const db = drizzle(sql);

module.exports = { db };
