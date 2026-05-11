const { db } = require('./firebase');

export default async function handler(req, res) {
  // CORS setup
  res.setHeader('Access-Control-Allow-Credentials', true);
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
  res.setHeader('Access-Control-Allow-Headers', 'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version');

  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { token } = req.body;

  if (!token) {
    return res.status(400).json({ error: 'No token provided' });
  }

  try {
    // Check if token exists
    const tokenRef = db.collection('fcm_tokens').doc(token);
    const doc = await tokenRef.get();

    if (!doc.exists) {
      await tokenRef.set({
        token: token,
        createdAt: new Date().toISOString()
      });
      console.log(`Token registered: ${token}`);
    } else {
      console.log(`Token already exists: ${token}`);
    }

    return res.status(200).json({ success: true, message: 'Token processed' });
  } catch (error) {
    console.error('Error saving token:', error);
    return res.status(500).json({ error: 'Internal Server Error' });
  }
}
