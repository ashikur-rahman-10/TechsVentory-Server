// Long-running entry (Render / local dev). Vercel uses api/index.js instead.
require('dotenv').config();
const app = require('./src/app');
const { connectDB } = require('./src/config/db');

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`TechsVentory API listening on port ${PORT}`);
  // Warm the DB connection so the first request is fast
  connectDB()
    .then(() => console.log('MongoDB connected'))
    .catch((e) => console.error('MongoDB connection failed:', e.message));
});
