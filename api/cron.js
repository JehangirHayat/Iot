const { admin, db } = require('./firebase');
const { LIMITS, SENSOR_META } = require('./limits');
const { getLatestData } = require('./influx');

const ALERT_COOLDOWN = 30 * 60 * 1000; // 30 minutes in milliseconds

async function sendPushAlert(type, value, exceeded) {
  try {
    // Get all registered tokens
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
      
      // Cleanup invalid tokens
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

export default async function handler(req, res) {
  // Optional security: only allow requests with a specific CRON_SECRET header if configured in Vercel
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret && req.headers.authorization !== `Bearer ${cronSecret}`) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  console.log('Running Vercel Cron Job to check InfluxDB thresholds...');
  
  try {
    const latest = await getLatestData();
    if (!latest) {
      return res.status(200).json({ message: 'No latest data from InfluxDB' });
    }

    const now = Date.now();
    let alertSent = false;

    for (const key of ['temp', 'hum', 'incl', 'vib']) {
      const value = latest[key];
      if (value !== undefined) {
        let exceeded = null;
        if (value > LIMITS[key].max) exceeded = 'max';
        if (value < LIMITS[key].min) exceeded = 'min';

        if (exceeded) {
          const alertKey = `${key}-${exceeded}`;
          
          // Check anti-spam in Firestore
          const alertRef = db.collection('alerts_history').doc(alertKey);
          const alertDoc = await alertRef.get();
          
          const lastTime = alertDoc.exists ? alertDoc.data().timestamp : 0;

          if (now - lastTime >= ALERT_COOLDOWN) {
            console.log(`TRIGGER: ${key} ${exceeded} -> Value: ${value}`);
            await sendPushAlert(key, value, exceeded);
            
            // Update last alert time
            await alertRef.set({ timestamp: now });
            alertSent = true;
          } else {
             console.log(`Anti-spam: ${key} ${exceeded} recently triggered. Skipping.`);
          }
        }
      }
    }

    return res.status(200).json({ success: true, alertSent });
  } catch (error) {
    console.error('Cron job error:', error);
    return res.status(500).json({ error: 'Internal Server Error' });
  }
}
