require('dotenv').config();

if (process.env.DATABASE_URL) {
  module.exports = require('./db-supabase');
} else {
  module.exports = require('./db-sqlite');
}
