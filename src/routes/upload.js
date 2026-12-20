const express = require('express');
const multer = require('multer');

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (/^image\/(png|jpe?g|webp|gif|svg\+xml)$/.test(file.mimetype)) return cb(null, true);
    const err = new Error('Only PNG, JPG, WEBP, GIF or SVG images are allowed');
    err.status = 400;
    cb(err);
  },
});

// POST /api/upload/logo  (multipart, field name: "image") -> { url }
router.post('/logo', upload.single('image'), async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ message: 'No image received' });
    const key = process.env.IMGBB_API_KEY;
    if (!key) return res.status(500).json({ message: 'Image upload is not configured (IMGBB_API_KEY missing)' });

    const form = new FormData();
    form.append('image', req.file.buffer.toString('base64'));

    const r = await fetch(`https://api.imgbb.com/1/upload?key=${encodeURIComponent(key)}`, {
      method: 'POST',
      body: form,
    });
    const json = await r.json().catch(() => ({}));
    if (!r.ok || !json.success) {
      return res.status(502).json({ message: json?.error?.message || 'Image host rejected the upload' });
    }
    res.json({ url: json.data.display_url || json.data.url });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
