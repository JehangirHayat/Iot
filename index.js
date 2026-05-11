const express = require('express');
const cors = require('cors');
const { db, admin } = require('./api/firebase');
const { LIMITS, SENSOR_META } = require('./api/limits');
const { getLatestData } = require('./api/influx');

const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 3000;
const ALERT_COOLDOWN = 30 * 60 * 1000; // 30 minutes in milliseconds

// Endpoint to register FCM tokens
app.post('/api/register-token', async (req, res) => {
  const { token } = req.body;

  if (!token) {
    return res.status(400).json({ error: 'No token provided' });
  }

  try {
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
});

// Push notification logic
async function sendPushAlert(type, value, exceeded) {
  try {
    const tokensSnapshot = await db.collection('fcm_tokens').get();
    if (tokensSnapshot.empty) {
      console.log('No tokens registered.');
      return;
    }

    const tokens = [];
    tokensSnapshot.forEach(doc => {
      tokens.push(doc.data().token);
    });

    const m = SENSOR_META[type];
    const dir = exceeded === 'max' ? 'superó el máximo' : 'bajó del mínimo';
    const limit = exceeded === 'max' ? LIMITS[type].max : LIMITS[type].min;
    
    const title = `⚠️ ALERTA · ${m.label.toUpperCase()}`;
    const body = `${m.icon} ${m.label} ${dir}: ${value.toFixed(1)}${m.unit} (límite ${limit}${m.unit})`;

    const message = {
      notification: { title, body },
      tokens: tokens
    };

    if (admin.apps.length > 0) {
      const response = await admin.messaging().sendMulticast(message);
      console.log(`Push sent. Success: ${response.successCount}, Failed: ${response.failureCount}`);
      
      if (response.failureCount > 0) {
        const failedTokens = [];
        response.responses.forEach((resp, idx) => {
          if (!resp.success) {
            failedTokens.push(tokens[idx]);
          }
        });
        
        for (const badToken of failedTokens) {
          await db.collection('fcm_tokens').doc(badToken).delete();
          console.log(`Deleted invalid token: ${badToken}`);
        }
      }
    } else {
      console.log('Would send Push (Firebase not configured):', title, '-', body);
    }
  } catch (error) {
    console.error('Error sending push:', error);
  }
}

// Background worker logic (previously cron.js)
async function checkThresholds() {
  console.log('Checking InfluxDB thresholds...');
  try {
    const latest = await getLatestData();
    if (!latest) {
      console.log('No latest data from InfluxDB');
      return;
    }

    const now = Date.now();

    for (const key of ['temp', 'hum', 'incl', 'vib']) {
      const value = latest[key];
      if (value !== undefined) {
        let exceeded = null;
        if (value > LIMITS[key].max) exceeded = 'max';
        if (value < LIMITS[key].min) exceeded = 'min';

        if (exceeded) {
          const alertKey = `${key}-${exceeded}`;
          
          const alertRef = db.collection('alerts_history').doc(alertKey);
          const alertDoc = await alertRef.get();
          
          const lastTime = alertDoc.exists ? alertDoc.data().timestamp : 0;

          if (now - lastTime >= ALERT_COOLDOWN) {
            console.log(`TRIGGER: ${key} ${exceeded} -> Value: ${value}`);
            await sendPushAlert(key, value, exceeded);
            
            await alertRef.set({ timestamp: now });
          } else {
             console.log(`Anti-spam: ${key} ${exceeded} recently triggered. Skipping.`);
          }
        }
      }
    }
  } catch (error) {
    console.error('Threshold check error:', error);
  }
}

// Start HTTP server and background loop
app.listen(PORT, '0.0.0.0', () => {
  console.log(`Server listening on port ${PORT}`);
  // Run loop every 1 minute
  setInterval(checkThresholds, 60 * 1000);
  // Run immediately on start
  checkThresholds();
});
