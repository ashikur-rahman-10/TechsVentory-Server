require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const { connectDB } = require('./config/db');
const auth = require('./middleware/auth');

const app = express();

const allowed = (process.env.CLIENT_ORIGINS || '')
  .split(',')
  .map((s) => s.trim().replace(/\/$/, ''))
  .filter(Boolean);

app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(
  cors({
    origin(origin, cb) {
      if (!origin || !allowed.length || allowed.includes(origin)) return cb(null, true);
      return cb(null, false);
    },
    exposedHeaders: ['Content-Disposition'],
  })
);
app.use(express.json({ limit: '1mb' }));
if (process.env.NODE_ENV !== 'production') app.use(morgan('dev'));

const api = express.Router();

// Health check (no DB, used by the frontend to pick the fastest backend)
api.get('/health', (req, res) =>
  res.json({ ok: true, service: 'techsventory-api', host: process.env.VERCEL ? 'vercel' : process.env.RENDER ? 'render' : 'local', time: new Date().toISOString() })
);

// Everything below needs the database
api.use(async (req, res, next) => {
  try {
    await connectDB();
    next();
  } catch (err) {
    console.error('DB connection error:', err.message);
    res.status(503).json({ message: 'Database is unavailable, please try again shortly' });
  }
});

api.use('/me', auth, require('./routes/me'));
api.use('/upload', auth, require('./routes/upload'));
api.use('/companies', auth, require('./routes/companies'));

// Mounted on both so it works behind Vercel rewrites and on Render
app.use('/api', api);
app.use('/', api);

app.use((req, res) => res.status(404).json({ message: 'Route not found' }));

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  let status = err.status || 500;
  let message = err.message;

  if (err.name === 'MulterError') {
    status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    message = err.code === 'LIMIT_FILE_SIZE' ? 'File is too large' : err.message;
  } else if (err.code === 11000) {
    status = 409;
    message = 'This value already exists';
  } else if (err.name === 'ValidationError' || err.name === 'CastError') {
    status = 400;
  }
  if (status >= 500) {
    console.error(err);
    message = 'Something went wrong on the server';
  }
  res.status(status).json({ message });
});

module.exports = app;
