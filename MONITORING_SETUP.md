# Free Monitoring Setup for Supervision Fund

## 1. Firebase Console Built-in Monitoring (FREE)

### Functions Monitoring
- **Dashboard:** Firebase Console > Functions > Dashboard
- **Metrics:** Invocations, Execution Time, Memory Usage, Errors
- **Logs:** Real-time streaming logs with filtering
- **Alerts:** Set up email alerts for error rates

### Firestore Monitoring
- **Dashboard:** Firebase Console > Firestore > Usage
- **Metrics:** Reads/Writes/Deletes per day, Storage size
- **Indexes:** Monitor index build status

### Authentication Monitoring
- **Dashboard:** Firebase Console > Authentication > Users
- **Metrics:** Sign-ins, Active users, Provider breakdown

---

## 2. Firebase Alerts (FREE on Spark Plan - No Billing Required)

Go to Firebase Console > Project Settings > Alerts and configure:

### Critical Alerts (Immediate Email) - WORK ON SPARK PLAN
| Alert | Condition | Threshold |
|-------|-----------|-----------|
| Function Errors | Error rate | > 1% over 5 min |
| Function Latency | 95th percentile | > 10 seconds |
| Auth Failures | Failed sign-ins | > 10 in 5 min |

### Notes on Spark Plan Alerts
- ✅ Function errors/latency alerts work FREE
- ✅ Auth failure alerts work FREE
- ❌ Firestore usage alerts REQUIRE Blaze (billing enabled)
- ❌ Budget alerts REQUIRE Blaze (billing enabled)

---

## 3. Google Cloud Logging (FREE Tier - 50GB/month)

### Log-based Metrics (Free)
Create in Cloud Console > Logging > Log-based Metrics:

```yaml
# Function Errors Counter
metric: "function_errors"
filter: |
  resource.type="cloud_function"
  severity>=ERROR
  resource.labels.function_name=("login" OR "recordPaymentAtomic" OR "createMember")

# Payment Failures
metric: "payment_failures"
filter: |
  resource.type="cloud_function"
  jsonPayload.error="idempotency_key_conflict"
  resource.labels.function_name="recordPaymentAtomic"
```

### Log Sinks (Free)
Export logs to:
- **BigQuery** (free tier: 1 TB query/month)
- **Cloud Storage** (free tier: 5 GB)
- **Pub/Sub** (free tier: 10 GB/month)

---

## 4. Custom Application Monitoring (Already Implemented)

### Audit Logs (Firestore Collection: `audit_logs`)
All sensitive operations are logged:
- Login attempts (success/failure)
- User management (create/update/disable)
- Financial transactions (payments, expenses, qittat, marriage aids)
- Permission changes
- Data exports

### Health Check Endpoint
Add to `functions/src/health.ts`:

```typescript
export const healthCheck = functions.https.onRequest(async (req, res) => {
  try {
    // Check Firestore connectivity
    await admin.firestore().collection('fund_settings').doc('config').get();
    
    // Check Auth
    await admin.auth().listUsers(1);
    
    res.json({
      status: 'healthy',
      timestamp: new Date().toISOString(),
      checks: {
        firestore: 'ok',
        auth: 'ok',
      },
    });
  } catch (error) {
    res.status(503).json({
      status: 'unhealthy',
      timestamp: new Date().toISOString(),
      error: error.message,
    });
  }
});
```

### Uptime Monitoring (External Free Services)
| Service | Free Tier | Setup |
|---------|-----------|-------|
| UptimeRobot | 50 monitors, 5-min interval | Add health check URL |
| Better Uptime | 10 monitors, 3-min interval | Add health check URL |
| Cronitor | 5 monitors, 5-min interval | Add health check URL |
| Healthchecks.io | 20 checks, 1-min interval | Add health check URL |

**Recommended:** UptimeRobot (simple, reliable, generous free tier)

---

## 5. Client-Side Error Tracking (FREE Alternatives)

### Option A: Custom Error Logging (Implemented)
Errors sent to Firestore `client_errors` collection:

```typescript
// In main.tsx or error boundary
window.addEventListener('error', (event) => {
  firestoreService.logClientError({
    message: event.message,
    stack: event.error?.stack,
    url: window.location.href,
    userAgent: navigator.userAgent,
    timestamp: new Date(),
    userId: auth.currentUser?.uid,
  });
});
```

### Option B: Sentry Free Tier (Alternative)
- **Free:** 5,000 errors/month, 30-day retention
- **Setup:** Add `@sentry/react` and configure DSN
- **Note:** Requires account creation

### Option C: LogRocket Free Tier (Alternative)
- **Free:** 1,000 sessions/month
- **Setup:** Add `logrocket` package

---

## 6. Performance Monitoring (FREE)

### Firebase Performance Monitoring (FREE)
Enable in Firebase Console > Performance:
- Automatic: Page load, Network requests, App start
- Custom: Add traces for critical operations

```typescript
// Example custom trace
import { trace } from 'firebase/performance';

const paymentTrace = trace(perf, 'record_payment');
paymentTrace.start();
await recordPayment(data);
paymentTrace.stop();
```

### Web Vitals (Custom Implementation)
```typescript
// In main.tsx
import { onCLS, onFID, onFCP, onLCP, onTTFB } from 'web-vitals';

onCLS(console.log);
onFID(console.log);
onFCP(console.log);
onLCP(console.log);
onTTFB(console.log);
```

---

## 7. Cost Monitoring (MANUAL - No Billing Required)

Since we can't set up budget alerts without enabling billing, use these manual approaches:

### Weekly Manual Check (5 minutes)
Run these commands or check Firebase Console:

```bash
# Firestore usage - check in Firebase Console > Firestore > Usage
# Functions usage - check in Firebase Console > Functions > Dashboard
# Auth usage - check in Firebase Console > Authentication > Users
```

### Firebase Console Dashboards (FREE, No Billing)
| Dashboard | Location | What to Watch |
|-----------|----------|---------------|
| Functions | Functions > Dashboard | Error rate, latency, invocations |
| Firestore | Firestore > Usage | Reads/writes/deletes per day |
| Auth | Authentication > Users | Sign-ins, active users |
| Hosting | Hosting > Usage | Bandwidth, storage |

### Free Tier Limits Reference (Spark Plan)

| Resource | Limit | Manual Warning Threshold (80%) |
|----------|-------|-------------------------------|
| Firestore Reads | 50,000/day | 40,000/day |
| Firestore Writes | 20,000/day | 16,000/day |
| Firestore Deletes | 20,000/day | 16,000/day |
| Firestore Storage | 1 GB | 800 MB |
| Functions Invocations | 125K/month | 100K/month |
| Functions GB-seconds | 40,000/month | 32,000/month |
| Functions CPU-seconds | 200,000/month | 160,000/month |
| Auth MAU | 50,000 | 40,000 |
| Hosting Storage | 10 GB | 8 GB |
| Hosting Transfer | 10 GB/month | 8 GB/month |

### Cost Optimization Tips
- Enable Firestore TTL for sessions/audit logs
- Use Firestore bundle for initial data load
- Cache dashboard data in localStorage
- Monitor Functions cold starts

---

## 8. Quick Setup Checklist

### Immediate (5 minutes)
- [ ] Enable Firebase Alerts for Functions errors
- [ ] Enable Firebase Alerts for Auth failures
- [ ] Set up UptimeRobot with health check URL

### This Week (30 minutes)
- [ ] Create log-based metrics in Cloud Logging
- [ ] Enable Firebase Performance Monitoring
- [ ] Test health check endpoint

### Ongoing
- [ ] Weekly: Review Firebase Console dashboards
- [ ] Weekly: Manual usage check against free tier limits
- [ ] Monthly: Review audit logs for anomalies
- [ ] Quarterly: Review and update alert thresholds

---

## 9. Free Tier Limits Reference (Spark Plan)

| Resource | Limit | Monitoring Threshold (80%) |
|----------|-------|---------------------------|
| Firestore Reads | 50,000/day | 40,000/day |
| Firestore Writes | 20,000/day | 16,000/day |
| Firestore Deletes | 20,000/day | 16,000/day |
| Firestore Storage | 1 GB | 800 MB |
| Functions Invocations | 125K/month | 100K/month |
| Functions GB-seconds | 40,000/month | 32,000/month |
| Functions CPU-seconds | 200,000/month | 160,000/month |
| Auth MAU | 50,000 | 40,000 |
| Hosting Storage | 10 GB | 8 GB |
| Hosting Transfer | 10 GB/month | 8 GB/month |

---

## 10. Emergency Contacts

| Issue | Action | Contact |
|-------|--------|---------|
| Function down | Check logs, redeploy if needed | Firebase Console > Functions |
| Firestore quota exceeded | Check usage, optimize queries | Firebase Console > Firestore |
| Auth not working | Check Auth provider config | Firebase Console > Auth |
| Billing alert | Review usage immediately | Firebase Console > Billing |

---

**Last Updated:** 2026-11-27  
**Environment:** Production (Spark Plan - Free)