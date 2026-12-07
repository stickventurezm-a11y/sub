# مقارنة خيارات نظام المصادقة والحسابات - صندوق الإشراف

**التاريخ:** 2026-11-21  
**القرار:** بانتظار اعتماد صاحب المشروع  
**المرجع:** المتطلبات المحددة في توجيهات المرحلة الأولى

---

## ملخص الخيارات الثلاثة

| المعيار | **الخيار 1: Firebase Authentication** | **الخيار 2: Cloudflare Workers** | **الخيار 3: Custom في Firestore** |
|----------|--------------------------------------|----------------------------------|----------------------------------|
| **طريقة المصادقة** | Firebase Auth (Email/Password) | Worker يتحقق من Firestore | تحقق مباشر من Firestore من العميل |
| **تخزين كلمات المرور** | Firebase (مشفّر، غير مرئي) | Firestore (مشفّر Argon2id) | Firestore (مشفّر Argon2id) |
| **إدارة الجلسات** | Firebase JWT (Access + Refresh) | Custom JWT من Worker | Custom Token في LocalStorage/Memory |
| **Custom Claims** | مدعوم أصلياً (`setCustomUserClaims`) | يُضبط يدوياً في Token | لا يوجد (يُخزن في Firestore فقط) |
| **الأمان** | ⭐⭐⭐⭐⭐ (Google-managed) | ⭐⭐⭐⭐ (يعتمد على التنفيذ) | ⭐⭐ (Client-side verification خطر) |
| **التكلفة على Spark** | ✅ مجاني (10k MAU) | ✅ مجاني (100k req/يوم) | ✅ مجاني |
| **التعقيد التقني** | منخفض | متوسط | عالي (مخاطر أمنية) |
| **الصيانة** | صفر (Managed) | متوسطة (Worker code) | عالية (Security updates) |
| **إعادة تعيين باسوورد** | مدمج (`sendPasswordResetEmail`) | مخصص (Email عبر Worker) | مخصص (إعادة تعيين يدوي/Worker) |
| **Multi-factor Auth** | مدعوم (SMS، TOTP) | غير مدعوم بسهولة | غير مدعوم |
| **موافقة صاحب المشروع** | ⬜ بانتظار | ⬜ بانتظار | ⬜ بانتظار |

---

## تحليل تفصيلي لكل خيار

---

## الخيار 1: Firebase Authentication (Email/Password) ✅ **الأكثر أماناً وأسهل**

### كيف يعمل:
```
1. المستخدم يدخل Email + Password في LoginPage
2. Firebase SDK: signInWithEmailAndPassword(email, password)
3. Firebase يعيد: UserCredential مع Access Token (JWT) + Refresh Token
4. العميل يقرأ: system_users/{uid} من Firestore للصلاحيات + البيانات
5. Custom Claims تضاف للـ Token عبر Admin SDK عند إنشاء المستخدم
```

### المزايا:
| الميزة | التفاصيل |
|---------|----------|
| **أمان عالي جداً** | Firebase يدير التشفير، التخزين، تدوير المفاتيح، حماية Brute-force |
| **صفر صيانة** | لا كود خادم للمصادقة، Google تدير البنية التحتية |
| **Custom Claims أصلي** | `admin.auth().setCustomUserClaims(uid, {role, group_id, permissions})` |
| **جلسة مستمرة** | Refresh Token تلقائي، Access Token يتجدد كل ساعة |
| **إعادة تعيين باسوورد** | `sendPasswordResetEmail` مدمج، واجهة قابلة للتخصيص |
| **App Check متكامل** | حماية من البوتات، reCAPTCHA Enterprise مجاني على Spark |
| **Multi-factor Auth** | SMS، TOTP، Email link - جاهز للتفعيل مستقبلاً |
| **Audit Logs** | Firebase Console يظهر تسجيلات الدخول، المحاولات الفاشلة |
| **مجاني على Spark** | 10,000 مستخدم نشط شهرياً (MAU) - كافي للصندوق |

### العيوب/القيود:
| القيد | التفاصيل | التخفيف |
|--------|----------|---------|
| **يتطلب Email** | Firebase Auth يستخدم Email كمعرف أساسي | استخدام `username@supervision-fund.local` كـ placeholder، و username الحقيقي في Firestore |
| **Custom Claims تتطلب Admin SDK** | لا يمكن ضبطها من العميل | تُضبط عند إنشاء المستخدم من واجهة `UsersPage` عبر Cloud Function أو سكريبت Admin محلي |
| **لا Username/Password أصلي** | Firebase يستخدم Email/Password | Mapping: `username` → `email` في الكود، `username` الحقيقي في Firestore |

### متطلبات التنفيذ:
```typescript
// 1. تفعيل Authentication في Firebase Console
// Authentication > Sign-in method > Email/Password > Enable

// 2. authService.ts
import { 
  signInWithEmailAndPassword, 
  signOut, 
  onAuthStateChanged,
  updatePassword,
  reauthenticateWithCredential,
  EmailAuthProvider,
  sendPasswordResetEmail
} from 'firebase/auth';
import { auth } from '../firebase/config';
import { getDoc, doc } from 'firebase/firestore';
import { db } from '../firebase/config';

export const authService = {
  async login(username: string, password: string) {
    // Mapping: username → email للـ Firebase
    const email = `${username.toLowerCase()}@supervision-fund.local`;
    const userCredential = await signInWithEmailAndPassword(auth, email, password);
    
    // قراءة البيانات الكاملة من Firestore
    const userDoc = await getDoc(doc(db, 'system_users', userCredential.user.uid));
    if (!userDoc.exists()) throw new Error('User profile not found');
    return userDoc.data() as SystemUser;
  },

  async logout() {
    await signOut(auth);
  },

  onAuthStateChanged(callback) {
    return onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser) {
        const userDoc = await getDoc(doc(db, 'system_users', fbUser.uid));
        callback(userDoc.exists() ? userDoc.data() as SystemUser : null);
      } else {
        callback(null);
      }
    });
  },

  async changePassword(currentPassword: string, newPassword: string) {
    const user = auth.currentUser;
    if (!user) throw new Error('No user logged in');
    
    const credential = EmailAuthProvider.credential(user.email!, currentPassword);
    await reauthenticateWithCredential(user, credential);
    await updatePassword(user, newPassword);
  },

  async resetPassword(username: string) {
    const email = `${username.toLowerCase()}@supervision-fund.local`;
    await sendPasswordResetEmail(auth, email);
  },
  
  getCurrentUser() {
    return auth.currentUser;
  }
};

// 3. عند إنشاء مستخدم من UsersPage (يتطلب Admin SDK):
// يتم عبر سكريبت محلي أو Cloud Function (للخيار 1) أو يدوياً من Firebase Console
```

### Custom Claims للـ RBAC:
```javascript
// عند إنشاء/تحديث مستخدم (من قبل Fund Manager):
// يُنفذ عبر: Firebase Console > Functions > Callable Function
// أو سكريبت Node.js محلي باستخدام firebase-admin

await admin.auth().setCustomUserClaims(uid, {
  role: 'fund_manager' | 'group_leader' | 'qitta_manager',
  group_id: 'grp-xyz' | null,
  permissions: ['dashboard', 'members', ...] // مصفوفة PageId
});

// الـ Claims تُضاف تلقائياً للـ Access Token عند التجديد (كل ساعة)
// أو فوراً عبر: await user.getIdToken(true)
```

---

## الخيار 2: Cloudflare Workers كوسيط للمصادقة ⚠️ **متوسط الأمان، يتطلب خبرة**

### كيف يعمل:
```
1. المستخدم يدخل Username + Password في LoginPage
2. العميل يرسل: POST https://auth.your-domain.workers.dev/login {username, password}
3. Worker:
   - يقرأ system_users من Firestore حيث username = input
   - يتحقق: Argon2id.verify(stored_hash, input_password)
   - إذا نجح: يُنشئ JWT موقع (RS256) مع Claims: {uid, role, group_id, permissions}
   - يعيد: {token, user_data}
4. العميل يخزن JWT في Memory (لا LocalStorage)
5. كل طلب لـ Firestore: يُمرر JWT في Header Authorization: Bearer <token>
6. Security Rules: تتحقق من JWT عبر `request.auth.token` (يتطلب Firebase Custom Token أو تبادل)
```

### المزايا:
| الميزة | التفاصيل |
|---------|----------|
| **مجاني بالكامل** | Cloudflare Workers: 100,000 طلب/يوم مجاناً |
| **فصل المسؤوليات** | المصادقة منفصلة عن Firebase، لا تعتمد على Firebase Auth |
| **تحكم كامل** | منطق مخصص: Rate limiting، IP blocking، Audit logs مفصلة |
| **لا Email إجباري** | يعمل بـ Username/Password طبيعي |
| **حماية DDoS** | Cloudflare يحمي Worker تلقائياً |

### العيوب/المخاطر الأمنية:
| المخاطرة | التفاصيل | الخطورة |
|----------|----------|---------|
| **تبادل التوكن مع Firestore** | Firestore لا يقبل JWT عشوائي، يحتاج Firebase Custom Token أو `signInWithCustomToken` | عالية - يتطلب `signInWithCustomToken` لكل طلب أو تبادل دوري |
| **تعقيد إدارة الجلسات** | Refresh Token، Access Token، Expiry - كل ذلك يدوي | عالية |
| **Security Rules مع Custom Token** | `request.auth` يعمل فقط مع Firebase Auth tokens | عالية - قد لا يعمل كما هو متوقع |
| **نقطة فشل واحدة** | إذا Worker Down → لا أحد يستطيع الدخول | متوسطة |
| **تسريب مفتاح التوقيع** | إذا مفتاح RS256 الخاص تسرب → يمكن تزوير أي توكن | حرجة |
| **CORS / CSP** | إعدادات معقدة للسماح للـ Web App بالاتصال | متوسطة |

### متطلبات التنفيذ (معقدة):
```typescript
// Worker (auth-worker/index.ts)
import { verify } from '@noble/hashes/argon2'; // أو argon2 library
import { SignJWT, jwtVerify } from 'jose';

export default {
  async fetch(request, env) {
    if (request.method === 'POST' && new URL(request.url).pathname === '/login') {
      const { username, password } = await request.json();
      
      // 1. جلب المستخدم من Firestore (via REST API أو Firebase Admin)
      const user = await getUserFromFirestore(username); // يحتوي password_hash
      
      // 2. تحقق Argon2id
      const valid = await verify(password, user.password_hash);
      if (!valid) return new Response(JSON.stringify({error: 'Invalid credentials'}), {status: 401});
      
      // 3. إنشاء JWT
      const token = await new SignJWT({
        uid: user.id,
        role: user.role,
        group_id: user.group_id,
        permissions: user.permissions
      })
        .setProtectedHeader({ alg: 'RS256' })
        .setIssuedAt()
        .setExpirationTime('1h')
        .sign(env.PRIVATE_KEY); // مفتاح خاص مخزن في Worker Secrets
      
      // 4. إنشاء Firebase Custom Token للـ Firestore Access
      const firebaseToken = await createCustomToken(user.id, {
        role: user.role,
        group_id: user.group_id,
        permissions: user.permissions
      });
      
      return Response.json({ token, firebaseToken, user: sanitizeUser(user) });
    }
  }
}

// Client-side: يجب استخدام firebaseToken مع signInWithCustomToken
import { signInWithCustomToken } from 'firebase/auth';
const { firebaseToken } = await login(username, password);
await signInWithCustomToken(auth, firebaseToken);
// الآن request.auth يعمل في Security Rules!
```

### حدود الخطة المجانية (Cloudflare Workers):
| المورد | الحد المجاني |
|---------|-------------|
| Requests/يوم | 100,000 |
| CPU Time/طلب | 10 ms (باستثناء I/O) |
| Duration | 30 ثانية كحد أقصى |
| KV Storage | 1 GB |
| Durable Objects | غير متاح في المجانية |
| Custom Domains | متاح |

**تحذير:** 100k طلب/يوم قد لا يكفي إذا كان هناك مستخدمون نشطون كثيرون مع Real-time listeners (كل مستمع = طلبات مستمرة).

---

## الخيار 3: Custom Authentication في Firestore مباشرة ❌ **غير مستحسن - مخاطر أمنية عالية**

### كيف يعمل:
```
1. المستخدم يدخل Username + Password في LoginPage
2. العميل يقرأ: system_users من Firestore حيث username = input (query علني أو Security Rule يسمح)
3. العميل ينفذ: Argon2id.verify(stored_hash, input_password) في المتصفح
4. إذا نجح: يُنشئ Session Token عشوائي، يخزن في Memory
5. العميل يضيف Header مخصص للطلبات: X-Session-Token: <token>
6. Security Rules: تتحقق من وجود token في قائمة مسموحة (مخزنة في Firestore)
```

### المزايا (وهمية):
| المزعم | الواقع |
|--------|--------|
| "بسيط، لا خدمات خارجية" | يتطلب منطق معقد في Client + Security Rules |
| "مجاني بالكامل" | نعم، لكن بثمن الأمان |
| "تحكم كامل" | تحكم كامل في الثغرات أيضاً |

### المخاطر الأمنية الحرجة (لا يمكن تجاهلها):

| المخاطرة | التفاصيل | لماذا لا يمكن تخفيفها بالكامل |
|----------|----------|------------------------------|
| **Client-side Verification** | `password_hash` و `verify()` يعملان في المتصفح | المهاجم يمكنه: رؤية الـ hash، تعديل الكود لتخطي التحقق، استخراج الـ hash للهجوم Offline |
| **Password Hash في Firestore** | الـ hash مخزن في وثيقة قابلة للقراءة (للاستعلام) | حتى مع Security Rules، أي ثغرة في Rules = تسريب جميع الـ hashes |
| **Offline Brute-force** | المهاجم يحمل الـ hash، يكسره Offline بلا Rate Limiting | Argon2id يبطئ لكن لا يمنع، خاصة مع كلمات مرور ضعيفة |
| **No Server-side Rate Limiting** | لا يمكن منع محاولات تسجيل دخول متكررة | Client-side فقط = قابل للتجاوز بتعديل الكود |
| **Session Management في Client** | Token في Memory = يختفي عند Refresh، أو LocalStorage = قابل للسرقة (XSS) | لا HttpOnly Cookie، لا Secure Flag |
| **No Token Rotation** | لا Refresh Token، لا Expiry تلقائي | الجلسة إما دائمة أو تنتهي بوقت ثابت |
| **Credential Stuffing** | لا حماية من قوائم كلمات مرور مسربة | لا HaveIBeenPwned check، لا CAPTCHA |
| **Audit Trail ضعيف** | لا سجل مركزي للمحاولات الفاشلة/الناجحة | صعب التتبع والمراجعة |
| **Impersonation** | إذا حصل مهاجم على Hash → يمكنه محاكاة المستخدم | خاصة إذا المستخدم Fund Manager |

### لماذا هذا الخيار **مرفوض أمنياً** للتطبيقات المالية:

```
┌─────────────────────────────────────────────────────────────────┐
│  معيار الأمان المالي:                                             │
│  ─────────────────────────────────────────────────────────────  │
│  • PCI DSS: لا يسمح بـ Client-side password verification       │
│  • OWASP ASVS: يتطلب Server-side authentication (V2)          │
│  • NIST 800-63B: يتطلب Rate limiting، MFA، Secure storage    │
│  • GDPR: حماية البيانات الشخصية بالتشفير المناسب              │
│                                                                  │
│  الخيار 3 ينتهك جميع ما سبق.                                    │
└─────────────────────────────────────────────────────────────────┘
```

### السيناريو الكارثي المتوقع:
```
1. مهاجم يحصل على قراءة لـ system_users (ثغرة في Security Rules، أو Misconfiguration)
2. يحصل على: username، password_hash (Argon2id)، role، permissions
3. يشغل: Hashcat/John the Ripper على الـ hashes Offline
4. يكشف: كلمات مرور ضعيفة (123456، ishraf2026، إلخ)
5. يدخل كـ: Fund Manager → صلاحيات كاملة على الصندوق
6. يسرق/يعدل: بيانات مالية، أعضاء، يحذف Audit Logs
7. لا أثر: لأن Client-side verification لا يسجل محاولات فاشلة مركزياً
```

---

## مقارنة التكلفة الحقيقية (الشهرية/السنوية)

| البند | الخيار 1: Firebase Auth | الخيار 2: Cloudflare Workers | الخيار 3: Custom |
|-------|------------------------|----------------------------|------------------|
| **Firebase Auth (Spark)** | مجاني (10k MAU) | غير مستخدم | غير مستخدم |
| **Cloudflare Workers** | غير مستخدم | مجاني (100k req/يوم) | غير مستخدم |
| **Firestore Reads/Writes** | ضمن حدود Spark | ضمن حدود Spark | ضمن حدود Spark |
| **تطوير أولي** | 2-3 أيام | 4-5 أيام | 5-7 أيام (مع أمان) |
| **صيانة سنوية** | 0 (Managed) | 1-2 أيام (تحديثات Worker) | 5-10 أيام (Security patches) |
| **تكلفة اختراق محتملة** | منخفضة جداً (Google) | متوسطة (مفتاح Worker) | **عالية جداً (Client-side)** |
| **إجمالي تكلفة الملكية (3 سنوات)** | **منخفض جداً** | **منخفض** | **عالي جداً (مخاطر)** |

---

## متطلبات الأمان غير القابلة للتفاوض (لأي خيار)

بغض النظر عن الخيار المختار، **يجب** توفر التالي:

| المتطلب | الخيار 1 | الخيار 2 | الخيار 3 |
|----------|---------|---------|---------|
| **Password Hashing** | ✅ Firebase (scrypt/bcrypt) | ✅ Argon2id في Worker | ✅ Argon2id في Firestore |
| **Rate Limiting على Login** | ✅ Firebase (مدمج) | ✅ Worker (مخصص) | ❌ Client-side فقط |
| **Brute-force Protection** | ✅ Firebase (مدمج) | ✅ Worker (مخصص) | ❌ لا يوجد |
| **Secure Session** | ✅ JWT + Refresh (HttpOnly) | ✅ JWT موقّع | ❌ Memory فقط |
| **Token Rotation/Expiry** | ✅ Automatic (1h Access) | ✅ مخصص | ❌ يدوي |
| **Password Reset آمن** | ✅ Email Link (Firebase) | ⚠️ مخصص (Worker + Email) | ❌ غير آمن |
| **Audit Log للمصادقة** | ✅ Firebase Console | ✅ Worker Logs | ❌ لا يوجد مركزي |
| **MFA جاهز للتفعيل** | ✅ SMS/TOTP | ❌ صعب | ❌ غير متاح |
| **Compliance (مالي)** | ✅ Google SOC2، ISO | ⚠️ Cloudflare SOC2 | ❌ لا يلتزم |

---

## التوصية المهنية

### 🥇 **الخيار الأول: Firebase Authentication** - **موصى به بشدة**

**الأسباب:**
1. **الأمان الأعلى** - تديره Google، خبرة 15+ سنة، SOC2 Type II، ISO 27001
2. **الأقل تعقيداً** - SDK واحد، صفر كود خادم للمصادقة
3. **الأرخص تكلفة ملكية** - صفر صيانة، مجاني على Spark
4. **الأسرع تنفيذاً** - 2-3 أيام مقابل 4-7 للخيارات الأخرى
5. **متوافق مع Security Rules** - `request.auth` يعمل أصلياً
6. **جاهز للمستقبل** - MFA، Social Login، Identity Platform ترقية سهلة

### 🥈 **الخيار الثاني: Cloudflare Workers** - **فقط إذا كان هناك مانع جوهري من Firebase Auth**

**الحالات الوحيدة المبررة:**
- متطلب تنظيمي يفرض فصل المصادقة عن بيانات التطبيق
- حاجة لمنطق مصادقة مخصص جداً لا يدعمه Firebase (مثل: ربط مع LDAP خارجي)
- فريق يمتلك خبرة عميقة في Workers/JWT/Cryptography

### 🚫 **الخيار الثالث: Custom في Firestore** - **مرفوض أمنياً**

**لا يُنصح به أبداً للتطبيقات المالية.** المخاطر لا يمكن تخفيفها بالكامل دون بناء نظام مصادقة كامل (أي إعادة اختراع Firebase Auth بشكل أقل أماناً).

---

## قرار مطلوب من صاحب المشروع

| المعلومة | مطلوبة؟ |
|------------|-------|
| **الخيار المختار** (1، 2، أو 3) | ✅ نعم - إلزامي للبدء |
| **إذا الخيار 1:** تأكيد تفعيل Email/Password في Firebase Console | ✅ نعم |
| **إذا الخيار 2:** نطاق Worker (subdomain)، مفاتيح RS256، Email provider | ✅ نعم |
| **إذا الخيار 3:** **موافقة مكتوبة على قبول المخاطر الأمنية** | ✅ نعم - إلزامي |

---

## الخطوات التالية بعد القرار

### إذا الخيار 1 (الموصى به):
1. تفعيل Firebase Auth > Email/Password في Console
2. إضافة `.env` keys للمشروع
3. تنفيذ `authService.ts` كما هو موثق
4. إنشاء مستخدم أول (Fund Manager) عبر Firebase Console أو Admin SDK
5. اختبار Login/Logout/Session/Change Password

### إذا الخيار 2:
1. إنشاء Cloudflare Worker مشروع
2. إعداد RS256 Keys في Worker Secrets
3. تنفيذ endpoints: `/login`، `/refresh`، `/verify`
4. إعداد Firebase Custom Token Exchange
5. تحديث Security Rules للعمل مع Custom Tokens
6. اختبار شامل للأمان

### إذا الخيار 3 (غير موصى به):
1. **توقيع إقرار بالمخاطر** من صاحب المشروع
2. تنفيذ Argon2id في Client (WASM) + Worker للـ Hash Generation
3. Rate Limiting مخصص في Security Rules (صعب)
4. Audit Log مخصص
5. **مراجعة أمنية خارجية إلزامية قبل الإنتاج**

---

**ملاحظة أخيرة:** هذا المستند للدراسة والمقارنة فقط. **لا يُنفذ أي كود** حتى اعتماد صاحب المشروع للخيار المختار كتابةً.