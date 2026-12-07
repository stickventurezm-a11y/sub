const FIRESTORE_EMULATOR = 'http://localhost:8081';
const AUTH_EMULATOR = 'http://localhost:9199';
const PROJECT_ID = 'supervision-fund';

async function sha256(str) {
  const encoder = new TextEncoder();
  const data = encoder.encode(str);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

const PASSWORD = '774067568';
const SALT = 'supervision-fund-salt-2024';
const PASSWORD_HASH = await sha256(PASSWORD + SALT);

console.log('Password hash:', PASSWORD_HASH);

const TEST_USERS = [
  {
    uid: 'test-fund-manager-uid',
    email: 'mohsen@supervision-fund.local',  // Generated email for Firebase Auth
    password: 'any-password',  // Firebase Auth password (not used for verification)
    username: 'mohsen',
    name: 'محسن - مدير الصندوق',
    role: 'مدير الصندوق',
    status: 'نشط',
    groupId: null,
    permissions: ['all'],
    firebaseAuthEmail: 'mohsen@supervision-fund.local',
    passwordHash: PASSWORD_HASH,  // PBKDF2/SHA-256 hash for Firestore verification
  },
  {
    uid: 'test-group-leader-uid',
    email: 'abod@supervision-fund.local',
    password: 'any-password',
    username: 'abod',
    name: 'عبود - رئيس مجموعة',
    role: 'رئيس المجموعة',
    status: 'نشط',
    groupId: 'test-group-1',
    permissions: ['view_members', 'view_payments', 'view_subscriptions', 'view_qittat'],
    firebaseAuthEmail: 'abod@supervision-fund.local',
    passwordHash: PASSWORD_HASH,
  },
];

const GROUPS = [
  {
    id: 'test-group-1',
    name: 'مجموعة الاختبار الأولى',
    leaderId: 'test-group-leader-uid',
    leaderUserId: 'test-group-leader-uid',
    description: 'مجموعة للاختبارات',
  },
];

const YEAR_CONFIGS = [
  {
    id: '2026',
    year: 2026,
    foundingFee: 10000,
    monthlyFee: 2000,
    monthsCount: 12,
    isActive: true,
  },
];

const MEMBERS = [
  {
    id: 'member-1',
    serial: 1,
    nationalId: '1000000001',
    name: 'أحمد محمد علي',
    birthDate: '1990-01-15',
    groupId: 'test-group-1',
    memberStatus: 'نشط',
    subscriptionStatus: 'مسدد',
    joinDate: '2026-01-01',
  },
  {
    id: 'member-2',
    serial: 2,
    nationalId: '1000000002',
    name: 'سعيد عبدالله سالم',
    birthDate: '1985-05-20',
    groupId: 'test-group-1',
    memberStatus: 'نشط',
    subscriptionStatus: 'متأخر',
    joinDate: '2026-01-15',
  },
  {
    id: 'member-3',
    serial: 3,
    nationalId: '1000000003',
    name: 'خالد حسن أحمد',
    birthDate: '1992-08-10',
    groupId: 'test-group-1',
    memberStatus: 'نشط',
    subscriptionStatus: 'مسدد',
    joinDate: '2026-02-01',
  },
];

function toFirestoreValue(val) {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'string') return { stringValue: val };
  if (typeof val === 'number') return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (val instanceof Date) return { timestampValue: val.toISOString() };
  if (Array.isArray(val)) return { arrayValue: { values: val.map(toFirestoreValue) } };
  if (typeof val === 'object') {
    const fields = {};
    for (const [k, v] of Object.entries(val)) {
      fields[k] = toFirestoreValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) }
}

async function writeDoc(collection, docId, data) {
  const url = `${FIRESTORE_EMULATOR}/v1/projects/${PROJECT_ID}/databases/(default)/documents/${collection}/${docId}`;
  const body = { fields: {} };
  for (const [k, v] of Object.entries(data)) {
    body.fields[k] = toFirestoreValue(v);
  }
  const res = await fetch(url, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Failed to write ${collection}/${docId}: ${res.status} ${text}`);
  }
  return res.json();
}

async function createAuthUser(user) {
  const url = `${AUTH_EMULATOR}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: user.email,
      password: user.password,
      displayName: user.name,
      returnSecureToken: true,
    }),
  });
  if (!res.ok) {
    const text = await res.text();
    if (text.includes('EMAIL_EXISTS')) {
      console.log(`⚠️ Auth user exists: ${user.username}`);
      return;
    }
    throw new Error(`Failed to create auth user ${user.username}: ${res.status} ${text}`);
  }
  console.log(`✅ Auth user created: ${user.username} (${user.email})`);
}

async function seedEmulator() {
  console.log('🌱 Starting emulator seed via REST API...');
  console.log('🔐 Password hash:', PASSWORD_HASH);

  // 1. Create Firebase Auth users with generated emails
  for (const user of TEST_USERS) {
    await createAuthUser(user);
  }

  // 2. Create system_users documents with password_hash
  for (const user of TEST_USERS) {
    await writeDoc('system_users', user.uid, {
      username: user.username,
      name: user.name,
      role: user.role,
      status: user.status,
      groupId: user.groupId,
      permissions: user.permissions,
      firebaseAuthEmail: user.firebaseAuthEmail,
      password_hash: user.passwordHash,  // SHA-256 hash for Firestore verification
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    console.log(`✅ system_users/${user.uid} (${user.username})`);
  }

  // 3. Create groups
  for (const group of GROUPS) {
    await writeDoc('groups', group.id, {
      ...group,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    console.log(`✅ groups/${group.id}`);
  }

  // 4. Create year_configs
  for (const year of YEAR_CONFIGS) {
    await writeDoc('year_configs', year.id, {
      ...year,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    console.log(`✅ year_configs/${year.id}`);
  }

  // 5. Create members
  for (const member of MEMBERS) {
    await writeDoc('members', member.id, {
      ...member,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    console.log(`✅ members/${member.id} (${member.name})`);
  }

  // 6. Create member_directory
  for (const member of MEMBERS) {
    await writeDoc('member_directory', member.id, {
      ...member,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    console.log(`✅ member_directory/${member.id}`);
  }

  // 7. Create subscriptions
  for (const member of MEMBERS) {
    for (const year of YEAR_CONFIGS) {
      const subId = `${member.id}_${year.id}`;
      await writeDoc('member_year_subscriptions', subId, {
        memberId: member.id,
        year: year.id,
        yearNumber: year.year,
        foundingFee: year.foundingFee,
        monthlyFee: year.monthlyFee,
        foundingStatus: member.id === 'member-1' ? 'مسدد' : 'مستحق',
        months: Array.from({ length: year.monthsCount }, (_, i) => ({
          monthIndex: i + 1,
          monthName: ['يناير', 'فبراير', 'مارس', 'إبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'][i],
          status: member.id === 'member-1' ? 'مسدد' : (i < 3 ? 'مسدد' : 'مستحق'),
          paidHalalas: member.id === 'member-1' ? year.monthlyFee : (i < 3 ? year.monthlyFee : 0),
        })),
        groupId: member.groupId,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    }
    console.log(`✅ subscriptions for ${member.name}`);
  }

  // 8. Create dues
  for (const member of MEMBERS) {
    for (const year of YEAR_CONFIGS) {
      const foundingDueId = `${member.id}_${year.id}_founding`;
      await writeDoc('dues', foundingDueId, {
        memberId: member.id,
        year: year.id,
        yearNumber: year.year,
        type: 'founding',
        monthKey: null,
        amountDueHalalas: year.foundingFee,
        amountPaidHalalas: member.id === 'member-1' ? year.foundingFee : 0,
        amountRemainingHalalas: member.id === 'member-1' ? 0 : year.foundingFee,
        status: member.id === 'member-1' ? 'مسدد' : 'مستحق',
        groupId: member.groupId,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      for (let m = 0; m < year.monthsCount; m++) {
        const monthKey = `${year.id}_${m + 1}`;
        const dueId = `${member.id}_${monthKey}`;
        const isPaid = member.id === 'member-1' || m < 3;
        await writeDoc('dues', dueId, {
          memberId: member.id,
          year: year.id,
          yearNumber: year.year,
          type: 'monthly',
          monthKey,
          monthIndex: m + 1,
          amountDueHalalas: year.monthlyFee,
          amountPaidHalalas: isPaid ? year.monthlyFee : 0,
          amountRemainingHalalas: isPaid ? 0 : year.monthlyFee,
          status: isPaid ? 'مسدد' : 'مستحق',
          groupId: member.groupId,
          createdAt: new Date(),
          updatedAt: new Date(),
        });
      }
    }
    console.log(`✅ dues for ${member.name}`);
  }

  // 9. Create fund_settings
  await writeDoc('fund_settings', 'main', {
    fundName: 'صندوق الإشراف - ذوي محسن',
    currency: 'SAR',
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  console.log('✅ fund_settings/main');

  // 10. Create counters
  await writeDoc('counters', 'member_serial', {
    current: MEMBERS.length,
    updatedAt: new Date(),
  });
  console.log('✅ counters/member_serial');

  console.log('\n🎉 Emulator seeding completed successfully!');
  console.log('\n📋 Test Users:');
  console.log('  Fund Manager: mohsen / 774067568');
  console.log('  Group Leader: abod / 774067568');
  console.log('\n📊 Data: 1 Group, 1 Year (2026), 3 Members with subscriptions & dues');
}

seedEmulator().catch(e => {
  console.error('❌ Seed failed:', e.message);
  process.exit(1);
});