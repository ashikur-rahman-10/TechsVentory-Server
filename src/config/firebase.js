const admin = require('firebase-admin');

function initFirebase() {
  if (admin.apps.length) return admin;

  let credential;
  const raw = (process.env.FIREBASE_SERVICE_ACCOUNT || '').trim();

  if (raw) {
    const text = raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8');
    const json = JSON.parse(text);
    if (json.private_key) json.private_key = json.private_key.replace(/\\n/g, '\n');
    credential = admin.credential.cert(json);
  } else {
    credential = admin.credential.cert({
      projectId: process.env.FIREBASE_PROJECT_ID,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      privateKey: (process.env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n'),
    });
  }

  admin.initializeApp({ credential });
  return admin;
}

const getAuth = () => initFirebase().auth();

module.exports = { getAuth };
