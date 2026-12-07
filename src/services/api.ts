import { Member, Group, YearConfig, MemberYearSubscription, PaymentRecord, Qitta, MarriageAid, Expense, FundSettings, SystemUser, PageId, CashTransaction, CashTransactionCategory, CashTransactionDirection, Due, DueType, AuditLog } from '../types';
import { toHalalas, fromHalalas, normalizeArabicSearch } from '../utils/formatters';
import { firestoreService, getCurrentActor } from './firestore';
import { AppAction, assertAuthorized } from './rbac';

function enforceApiAuth(action: AppAction, targetGroupId?: string | null): void {
  const check = assertAuthorized(getCurrentActor(), action, targetGroupId);
  if (!check.ok) {
    throw new Error(check.error);
  }
}

const API_BASE = '/api';

async function apiCall<T>(endpoint: string, options?: RequestInit): Promise<T> {
  const token = getCookie('sf_session');
  const headers: HeadersInit = {
    'Content-Type': 'application/json',
  };
  
  if (token) {
    (headers as Record<string, string>)['Authorization'] = `Bearer ${token}`;
  }
  
  const response = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers: {
      ...headers,
      ...options?.headers,
    },
  });
  
  if (!response.ok) {
    const error = await response.json().catch(() => ({ error: 'Request failed' }));
    throw new Error(error.error || `HTTP ${response.status}`);
  }
  
  return response.json();
}

function getCookie(name: string): string | null {
  const value = `; ${document.cookie}`;
  const parts = value.split(`; ${name}=`);
  if (parts.length === 2) return parts.pop()?.split(';').shift() || null;
  return null;
}

// ============================================================
// YEAR CONFIGS
// ============================================================
export async function listYearConfigs(): Promise<YearConfig[]> {
  const data = await apiCall<{ yearConfigs: YearConfig[] }>('/year-configs');
  return data.yearConfigs || [];
}

export async function getYearConfig(year: number): Promise<YearConfig | null> {
  const data = await apiCall<{ yearConfig: YearConfig | null }>(`/year-configs/${year}`);
  return data.yearConfig;
}

export async function createYearConfig(data: { year: number; foundingFee: number; monthlyFee: number; monthsCount: number }): Promise<{ success: boolean; message: string }> {
  return apiCall('/year-configs', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function updateYearConfig(year: number, data: Partial<{ foundingFee: number; monthlyFee: number; monthsCount: number }>): Promise<{ success: boolean; message: string }> {
  return apiCall(`/year-configs/${year}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

export async function deleteYearConfig(year: number): Promise<{ success: boolean; message: string }> {
  return apiCall(`/year-configs/${year}`, {
    method: 'DELETE',
  });
}

// ============================================================
// GROUPS (Direct Firestore)
// ============================================================
async function commitBatchedUpdates(
  ops: Array<(batch: ReturnType<typeof import('firebase/firestore').writeBatch>) => void>
): Promise<void> {
  if (ops.length === 0) return;
  const { db } = await import('../config/firebase');
  const { writeBatch } = await import('firebase/firestore');
  const CHUNK_SIZE = 400;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const batch = writeBatch(db);
    const slice = ops.slice(i, i + CHUNK_SIZE);
    slice.forEach((fn) => fn(batch));
    await batch.commit();
  }
}

export async function createGroup(data: {
  name: string;
  leaderId?: string;
  leaderUserId?: string;
  description: string;
}): Promise<any> {
  enforceApiAuth('group:write');
  const cleanName = String(data.name ?? '').trim();
  if (!cleanName) {
    throw new Error('INVALID_GROUP_NAME');
  }

  const { db } = await import('../config/firebase');
  const { collection, doc, getDoc, getDocs, writeBatch, serverTimestamp } = await import('firebase/firestore');

  // Check duplicate group name across non-deleted groups
  const allGroupsSnap = await getDocs(collection(db, 'groups'));
  const normalizedTarget = normalizeArabicSearch(cleanName);
  const duplicateGroup = allGroupsSnap.docs.find(
    (d) => d.data().status !== 'معطلة' && normalizeArabicSearch(d.data().name ?? '') === normalizedTarget
  );
  if (duplicateGroup) {
    throw new Error('DUPLICATE_GROUP_NAME');
  }

  let resolvedLeaderId = (data.leaderId ?? '').trim();
  const resolvedLeaderUserId = data.leaderUserId?.trim() || null;
  let resolvedLeaderName = '';

  if (resolvedLeaderUserId) {
    const userSnap = await getDoc(doc(db, 'system_users', resolvedLeaderUserId));
    if (!userSnap.exists()) {
      throw new Error('INVALID_GROUP_LEADER_USER');
    }
    const uData = userSnap.data();
    if (uData.role !== 'رئيس المجموعة' || uData.status !== 'نشط') {
      throw new Error('INVALID_GROUP_LEADER_USER');
    }
    const alreadyLeadingGroup = allGroupsSnap.docs.find(
      (d) => d.data().status !== 'معطلة' && d.data().leader_user_id === resolvedLeaderUserId
    );
    if (alreadyLeadingGroup) {
      throw new Error('LEADER_ALREADY_ASSIGNED');
    }
    if (uData.group_id) {
      const boundGroup = allGroupsSnap.docs.find(
        (d) => d.id === uData.group_id && d.data().status !== 'معطلة'
      );
      if (boundGroup) {
        throw new Error('LEADER_ALREADY_ASSIGNED');
      }
    }
    resolvedLeaderName = uData.name ?? '';
    if (!resolvedLeaderId && uData.linked_member_id) {
      resolvedLeaderId = uData.linked_member_id;
    }
  }

  if (resolvedLeaderId) {
    const leaderSnap = await getDoc(doc(db, 'members', resolvedLeaderId));
    if (leaderSnap.exists()) {
      resolvedLeaderName = leaderSnap.data().name || resolvedLeaderName;
    } else if (!resolvedLeaderUserId) {
      resolvedLeaderId = '';
    }
  }

  const id = crypto.randomUUID();
  const batch = writeBatch(db);
  batch.set(doc(db, 'groups', id), {
    name: cleanName,
    leader_id: resolvedLeaderId,
    leader_user_id: resolvedLeaderUserId,
    leader_name: resolvedLeaderName,
    description: (data.description ?? '').trim(),
    status: 'نشط',
    created_at: serverTimestamp(),
    updated_at: serverTimestamp(),
  });

  if (resolvedLeaderUserId) {
    batch.update(doc(db, 'system_users', resolvedLeaderUserId), {
      group_id: id,
      group_name: cleanName,
      updated_at: serverTimestamp(),
    });
  }

  await batch.commit();

  const actor = getCurrentActor();
  if (actor) {
    firestoreService.logAuditAction({
      action: 'group_created',
      performedByUid: actor.id,
      performedByName: actor.name,
      performedByRole: actor.role,
      targetEntityType: 'groups',
      targetEntityId: id,
      details: { name: cleanName, leaderName: resolvedLeaderName, leaderUserId: resolvedLeaderUserId },
    }).catch(() => {});
  }

  return { success: true, id };
}

export async function updateGroup(
  groupId: string,
  data: { name: string; description: string; leaderId?: string }
): Promise<any> {
  enforceApiAuth('group:write', groupId);
  const cleanName = String(data.name ?? '').trim();
  if (!cleanName || cleanName.length > 120) {
    throw new Error('INVALID_GROUP_NAME');
  }

  const { db } = await import('../config/firebase');
  const { collection, doc, getDoc, getDocs, query, where, serverTimestamp } = await import('firebase/firestore');

  const groupRef = doc(db, 'groups', groupId);
  const groupSnap = await getDoc(groupRef);
  if (!groupSnap.exists() || groupSnap.data().status === 'معطلة') {
    throw new Error('GROUP_NOT_FOUND');
  }

  const allGroupsSnap = await getDocs(collection(db, 'groups'));
  const normalizedTarget = normalizeArabicSearch(cleanName);
  const duplicateGroup = allGroupsSnap.docs.find(
    (d) =>
      d.id !== groupId &&
      d.data().status !== 'معطلة' &&
      normalizeArabicSearch(d.data().name ?? '') === normalizedTarget
  );
  if (duplicateGroup) {
    throw new Error('DUPLICATE_GROUP_NAME');
  }

  const oldName = groupSnap.data().name ?? '';
  const payload: Record<string, any> = {
    name: cleanName,
    description: (data.description ?? '').trim(),
    updated_at: serverTimestamp(),
  };

  if (data.leaderId !== undefined && data.leaderId !== groupSnap.data().leader_id) {
    const leaderSnap = data.leaderId ? await getDoc(doc(db, 'members', data.leaderId)) : null;
    payload.leader_id = data.leaderId;
    if (leaderSnap?.exists()) {
      payload.leader_name = leaderSnap.data().name || '';
    }
  }

  const ops: Array<(batch: any) => void> = [(batch) => batch.update(groupRef, payload)];

  if (cleanName !== oldName) {
    const [membersSnap, directorySnap, usersSnap, duesSnap, paymentsSnap, cashTxSnap] = await Promise.all([
      getDocs(query(collection(db, 'members'), where('group_id', '==', groupId))),
      getDocs(query(collection(db, 'member_directory'), where('group_id', '==', groupId))),
      getDocs(query(collection(db, 'system_users'), where('group_id', '==', groupId))),
      getDocs(query(collection(db, 'dues'), where('group_id', '==', groupId))),
      getDocs(query(collection(db, 'payments'), where('group_id', '==', groupId))),
      getDocs(query(collection(db, 'cash_transactions'), where('group_id', '==', groupId))),
    ]);

    membersSnap.docs.forEach((mDoc) => {
      ops.push((batch) => batch.update(mDoc.ref, { group_name: cleanName, updated_at: serverTimestamp() }));
    });
    directorySnap.docs.forEach((dDoc) => {
      ops.push((batch) => batch.update(dDoc.ref, { group_name: cleanName, updated_at: serverTimestamp() }));
    });
    usersSnap.docs.forEach((uDoc) => {
      ops.push((batch) => batch.update(uDoc.ref, { group_name: cleanName, updated_at: serverTimestamp() }));
    });
    duesSnap.docs.forEach((dueDoc) => {
      ops.push((batch) => batch.update(dueDoc.ref, { group_name: cleanName, updated_at: serverTimestamp() }));
    });
    paymentsSnap.docs.forEach((pDoc) => {
      ops.push((batch) => batch.update(pDoc.ref, { group_name: cleanName, updated_at: serverTimestamp() }));
    });
    cashTxSnap.docs.forEach((cDoc) => {
      ops.push((batch) => batch.update(cDoc.ref, { group_name: cleanName, updated_at: serverTimestamp() }));
    });
  }

  await commitBatchedUpdates(ops);

  const actor = getCurrentActor();
  if (actor) {
    firestoreService.logAuditAction({
      action: 'group_updated',
      performedByUid: actor.id,
      performedByName: actor.name,
      performedByRole: actor.role,
      targetEntityType: 'groups',
      targetEntityId: groupId,
      details: { oldName, newName: cleanName },
    }).catch(() => {});
  }

  return { success: true };
}

export async function archiveGroup(groupId: string): Promise<any> {
  enforceApiAuth('group:write', groupId);
  const { db } = await import('../config/firebase');
  const { doc, getDoc, updateDoc, serverTimestamp } = await import('firebase/firestore');
  const groupRef = doc(db, 'groups', groupId);
  const groupSnap = await getDoc(groupRef);
  if (!groupSnap.exists() || groupSnap.data().status === 'معطلة') {
    throw new Error('GROUP_NOT_FOUND');
  }
  await updateDoc(groupRef, { status: 'مؤرشفة', updated_at: serverTimestamp() });

  const actor = getCurrentActor();
  if (actor) {
    firestoreService.logAuditAction({
      action: 'group_archived',
      performedByUid: actor.id,
      performedByName: actor.name,
      performedByRole: actor.role,
      targetEntityType: 'groups',
      targetEntityId: groupId,
      details: { name: groupSnap.data().name ?? '' },
    }).catch(() => {});
  }
  return { success: true };
}

export async function restoreGroup(groupId: string): Promise<any> {
  enforceApiAuth('group:write', groupId);
  const { db } = await import('../config/firebase');
  const { doc, getDoc, updateDoc, serverTimestamp } = await import('firebase/firestore');
  const groupRef = doc(db, 'groups', groupId);
  const groupSnap = await getDoc(groupRef);
  if (!groupSnap.exists() || groupSnap.data().status === 'معطلة') {
    throw new Error('GROUP_NOT_FOUND');
  }
  await updateDoc(groupRef, { status: 'نشط', updated_at: serverTimestamp() });

  const actor = getCurrentActor();
  if (actor) {
    firestoreService.logAuditAction({
      action: 'group_restored',
      performedByUid: actor.id,
      performedByName: actor.name,
      performedByRole: actor.role,
      targetEntityType: 'groups',
      targetEntityId: groupId,
      details: { name: groupSnap.data().name ?? '' },
    }).catch(() => {});
  }
  return { success: true };
}

export async function deleteGroup(groupId: string): Promise<any> {
  enforceApiAuth('group:write', groupId);
  const { db } = await import('../config/firebase');
  const { collection, deleteDoc, doc, getDoc, getDocs, limit, query, where } = await import('firebase/firestore');

  const groupRef = doc(db, 'groups', groupId);
  const groupSnap = await getDoc(groupRef);
  if (!groupSnap.exists()) {
    throw new Error('GROUP_NOT_FOUND');
  }
  const groupName = groupSnap.data().name ?? '';

  const [membersSnap, paymentsSnap, duesSnap, subsSnap, usersSnap, cashTxSnap] = await Promise.all([
    getDocs(query(collection(db, 'members'), where('group_id', '==', groupId), limit(1))),
    getDocs(query(collection(db, 'payments'), where('group_id', '==', groupId), limit(1))),
    getDocs(query(collection(db, 'dues'), where('group_id', '==', groupId), limit(1))),
    getDocs(query(collection(db, 'member_subscriptions'), where('group_id', '==', groupId), limit(1))),
    getDocs(query(collection(db, 'system_users'), where('group_id', '==', groupId), limit(1))),
    getDocs(query(collection(db, 'cash_transactions'), where('group_id', '==', groupId), limit(1))),
  ]);

  if (
    !membersSnap.empty ||
    !paymentsSnap.empty ||
    !duesSnap.empty ||
    !subsSnap.empty ||
    !usersSnap.empty ||
    !cashTxSnap.empty
  ) {
    throw new Error('GROUP_HAS_LINKED_DATA');
  }

  await deleteDoc(groupRef);

  const actor = getCurrentActor();
  if (actor) {
    firestoreService.logAuditAction({
      action: 'group_deleted',
      performedByUid: actor.id,
      performedByName: actor.name,
      performedByRole: actor.role,
      targetEntityType: 'groups',
      targetEntityId: groupId,
      details: { name: groupName },
    }).catch(() => {});
  }
  return { success: true };
}

export async function changeGroupLeader(
  groupId: string,
  newLeaderId: string,
  newLeaderUserId?: string | null
): Promise<any> {
  enforceApiAuth('group:write', groupId);
  const { db } = await import('../config/firebase');
  const { collection, doc, getDoc, getDocs, query, where, writeBatch, serverTimestamp } = await import('firebase/firestore');

  const groupRef = doc(db, 'groups', groupId);
  const groupSnap = await getDoc(groupRef);
  if (!groupSnap.exists() || groupSnap.data().status === 'معطلة') {
    throw new Error('GROUP_NOT_FOUND');
  }

  const groupData = groupSnap.data();
  const cleanLeaderId = (newLeaderId ?? '').trim();
  const cleanLeaderUserId = newLeaderUserId ? newLeaderUserId.trim() : null;

  let resolvedLeaderName = '';
  if (cleanLeaderId) {
    const memberSnap = await getDoc(doc(db, 'members', cleanLeaderId));
    if (!memberSnap.exists()) {
      throw new Error('MEMBER_NOT_FOUND');
    }
    resolvedLeaderName = memberSnap.data().name ?? '';
  }

  if (cleanLeaderUserId) {
    const userSnap = await getDoc(doc(db, 'system_users', cleanLeaderUserId));
    if (!userSnap.exists()) {
      throw new Error('INVALID_GROUP_LEADER_USER');
    }
    const uData = userSnap.data();
    if (uData.role !== 'رئيس المجموعة' || uData.status !== 'نشط') {
      throw new Error('INVALID_GROUP_LEADER_USER');
    }

    const otherGroupsSnap = await getDocs(
      query(collection(db, 'groups'), where('leader_user_id', '==', cleanLeaderUserId))
    );
    const conflictGroup = otherGroupsSnap.docs.find(
      (d) => d.id !== groupId && d.data().status !== 'معطلة'
    );
    if (conflictGroup) {
      throw new Error('LEADER_ALREADY_ASSIGNED');
    }

    if (uData.group_id && uData.group_id !== groupId) {
      const boundSnap = await getDoc(doc(db, 'groups', uData.group_id));
      if (boundSnap.exists() && boundSnap.data().status !== 'معطلة') {
        throw new Error('LEADER_ALREADY_ASSIGNED');
      }
    }

    if (!resolvedLeaderName) {
      resolvedLeaderName = uData.name ?? '';
    }
  }

  const oldGroupUsersSnap = await getDocs(
    query(collection(db, 'system_users'), where('group_id', '==', groupId))
  );

  const batch = writeBatch(db);

  // Clear previous leader user(s) bound to this group and revoke their active sessions
  const clearedUids = new Set<string>();
  oldGroupUsersSnap.docs.forEach((uDoc) => {
    if (uDoc.id !== cleanLeaderUserId && uDoc.data().role === 'رئيس المجموعة') {
      clearedUids.add(uDoc.id);
      batch.update(uDoc.ref, {
        group_id: null,
        group_name: '',
        sessions_revoked_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });
    }
  });

  if (
    groupData.leader_user_id &&
    groupData.leader_user_id !== cleanLeaderUserId &&
    !clearedUids.has(groupData.leader_user_id)
  ) {
    batch.update(doc(db, 'system_users', groupData.leader_user_id), {
      group_id: null,
      group_name: '',
      sessions_revoked_at: serverTimestamp(),
      updated_at: serverTimestamp(),
    });
  }

  // Assign new leader user if provided
  if (cleanLeaderUserId) {
    batch.update(doc(db, 'system_users', cleanLeaderUserId), {
      group_id: groupId,
      group_name: groupData.name ?? '',
      updated_at: serverTimestamp(),
    });
  }

  // Update group record
  batch.update(groupRef, {
    leader_id: cleanLeaderId,
    leader_user_id: cleanLeaderUserId,
    leader_name: resolvedLeaderName,
    updated_at: serverTimestamp(),
  });

  await batch.commit();

  const actor = getCurrentActor();
  if (actor) {
    firestoreService.logAuditAction({
      action: 'group_leader_changed',
      performedByUid: actor.id,
      performedByName: actor.name,
      performedByRole: actor.role,
      targetEntityType: 'groups',
      targetEntityId: groupId,
      details: {
        groupName: groupData.name ?? '',
        leaderId: cleanLeaderId,
        leaderUserId: cleanLeaderUserId,
        leaderName: resolvedLeaderName,
      },
    }).catch(() => {});
  }

  return { success: true, leaderName: resolvedLeaderName };
}

export async function assignMemberToGroup(memberId: string, groupId: string): Promise<any> {
  enforceApiAuth('member:write', groupId);
  const { db } = await import('../config/firebase');
  const { collection, doc, getDoc, getDocs, query, where, serverTimestamp } = await import('firebase/firestore');

  const cleanMemberId = String(memberId ?? '').trim();
  const cleanGroupId = String(groupId ?? '').trim();
  if (!cleanMemberId) throw new Error('MEMBER_NOT_FOUND');
  if (!cleanGroupId) throw new Error('GROUP_NOT_FOUND');

  const [groupSnap, memberSnap] = await Promise.all([
    getDoc(doc(db, 'groups', cleanGroupId)),
    getDoc(doc(db, 'members', cleanMemberId)),
  ]);
  if (!groupSnap.exists() || groupSnap.data().status === 'معطلة') {
    throw new Error('GROUP_NOT_FOUND');
  }
  if (groupSnap.data().status === 'مؤرشفة') {
    throw new Error('GROUP_ARCHIVED');
  }
  if (!memberSnap.exists()) {
    throw new Error('MEMBER_NOT_FOUND');
  }
  const groupName = groupSnap.data().name || '';

  const [duesSnap, subsSnap, paymentsSnap, cashTxSnap] = await Promise.all([
    getDocs(query(collection(db, 'dues'), where('member_id', '==', cleanMemberId))),
    getDocs(query(collection(db, 'member_subscriptions'), where('member_id', '==', cleanMemberId))),
    getDocs(query(collection(db, 'payments'), where('member_id', '==', cleanMemberId))),
    getDocs(query(collection(db, 'cash_transactions'), where('member_id', '==', cleanMemberId))),
  ]);

  const ops: Array<(batch: any) => void> = [
    (batch) =>
      batch.update(doc(db, 'members', cleanMemberId), {
        group_id: cleanGroupId,
        group_name: groupName,
        updated_at: serverTimestamp(),
      }),
    (batch) =>
      batch.set(
        doc(db, 'member_directory', cleanMemberId),
        {
          name: memberSnap.data().name ?? '',
          member_status: memberSnap.data().member_status ?? 'نشط',
          group_id: cleanGroupId,
          group_name: groupName,
          updated_at: serverTimestamp(),
        },
        { merge: true }
      ),
  ];

  duesSnap.docs.forEach((dDoc) => {
    ops.push((batch) =>
      batch.update(dDoc.ref, { group_id: cleanGroupId, group_name: groupName, updated_at: serverTimestamp() })
    );
  });
  subsSnap.docs.forEach((sDoc) => {
    ops.push((batch) =>
      batch.update(sDoc.ref, { group_id: cleanGroupId, updated_at: serverTimestamp() })
    );
  });
  paymentsSnap.docs.forEach((pDoc) => {
    ops.push((batch) =>
      batch.update(pDoc.ref, { group_id: cleanGroupId, group_name: groupName, updated_at: serverTimestamp() })
    );
  });
  cashTxSnap.docs.forEach((cDoc) => {
    ops.push((batch) =>
      batch.update(cDoc.ref, { group_id: cleanGroupId, group_name: groupName, updated_at: serverTimestamp() })
    );
  });

  await commitBatchedUpdates(ops);

  const actor = getCurrentActor();
  if (actor) {
    firestoreService.logAuditAction({
      action: 'member_group_changed',
      performedByUid: actor.id,
      performedByName: actor.name,
      performedByRole: actor.role,
      targetEntityType: 'members',
      targetEntityId: cleanMemberId,
      details: { groupId: cleanGroupId, groupName },
    }).catch(() => {});
  }

  return { success: true };
}

export async function removeMemberFromGroup(_memberId: string): Promise<any> {
  enforceApiAuth('member:write');
  throw new Error('MEMBER_MUST_BELONG_TO_GROUP');
}

export async function batchMoveMembers(memberIds: string[], targetGroupId: string): Promise<any> {
  enforceApiAuth('member:write', targetGroupId);
  const { db } = await import('../config/firebase');
  const { collection, doc, getDoc, getDocs, query, where, serverTimestamp } = await import('firebase/firestore');

  const cleanGroupId = String(targetGroupId ?? '').trim();
  const cleanMemberIds = Array.from(new Set(memberIds.map((id) => String(id).trim()).filter(Boolean)));
  if (!cleanGroupId) throw new Error('GROUP_NOT_FOUND');
  if (cleanMemberIds.length === 0) return { success: true, movedCount: 0 };

  const groupSnap = await getDoc(doc(db, 'groups', cleanGroupId));
  if (!groupSnap.exists() || groupSnap.data().status === 'معطلة') {
    throw new Error('GROUP_NOT_FOUND');
  }
  if (groupSnap.data().status === 'مؤرشفة') {
    throw new Error('GROUP_ARCHIVED');
  }
  const groupName = groupSnap.data().name || '';

  const memberSnaps = await Promise.all(cleanMemberIds.map((mId) => getDoc(doc(db, 'members', mId))));
  const validIds: string[] = [];
  const memberDataMap = new Map<string, Record<string, any>>();
  memberSnaps.forEach((snap) => {
    if (snap.exists()) {
      validIds.push(snap.id);
      memberDataMap.set(snap.id, snap.data());
    }
  });
  if (validIds.length === 0) {
    throw new Error('MEMBER_NOT_FOUND');
  }

  const ops: Array<(batch: any) => void> = [];
  for (const memberId of validIds) {
    const mData = memberDataMap.get(memberId)!;
    const [duesSnap, subsSnap, paymentsSnap, cashTxSnap] = await Promise.all([
      getDocs(query(collection(db, 'dues'), where('member_id', '==', memberId))),
      getDocs(query(collection(db, 'member_subscriptions'), where('member_id', '==', memberId))),
      getDocs(query(collection(db, 'payments'), where('member_id', '==', memberId))),
      getDocs(query(collection(db, 'cash_transactions'), where('member_id', '==', memberId))),
    ]);

    ops.push((batch) =>
      batch.update(doc(db, 'members', memberId), {
        group_id: cleanGroupId,
        group_name: groupName,
        updated_at: serverTimestamp(),
      })
    );
    ops.push((batch) =>
      batch.set(
        doc(db, 'member_directory', memberId),
        {
          name: mData.name ?? '',
          member_status: mData.member_status ?? 'نشط',
          group_id: cleanGroupId,
          group_name: groupName,
          updated_at: serverTimestamp(),
        },
        { merge: true }
      )
    );
    duesSnap.docs.forEach((dDoc) => {
      ops.push((batch) =>
        batch.update(dDoc.ref, { group_id: cleanGroupId, group_name: groupName, updated_at: serverTimestamp() })
      );
    });
    subsSnap.docs.forEach((sDoc) => {
      ops.push((batch) =>
        batch.update(sDoc.ref, { group_id: cleanGroupId, updated_at: serverTimestamp() })
      );
    });
    paymentsSnap.docs.forEach((pDoc) => {
      ops.push((batch) =>
        batch.update(pDoc.ref, { group_id: cleanGroupId, group_name: groupName, updated_at: serverTimestamp() })
      );
    });
    cashTxSnap.docs.forEach((cDoc) => {
      ops.push((batch) =>
        batch.update(cDoc.ref, { group_id: cleanGroupId, group_name: groupName, updated_at: serverTimestamp() })
      );
    });
  }

  await commitBatchedUpdates(ops);
  return { success: true, movedCount: validIds.length };
}

// ============================================================
// DUES
// ============================================================
export interface DuesFilters {
  year?: number;
  groupId?: string;
  memberId?: string;
  type?: string;
  status?: string;
}

export async function listDues(filters?: DuesFilters): Promise<any[]> {
  const params = new URLSearchParams();
  if (filters?.year) params.set('year', filters.year.toString());
  if (filters?.groupId) params.set('groupId', filters.groupId);
  if (filters?.memberId) params.set('memberId', filters.memberId);
  if (filters?.type) params.set('type', filters.type);
  if (filters?.status) params.set('status', filters.status);
  
  const query = params.toString() ? `?${params.toString()}` : '';
  const data = await apiCall<{ dues: any[] }>(`/dues${query}`);
  return data.dues || [];
}

export async function getDuesByMemberYear(memberId: string, year: number): Promise<any[]> {
  const data = await apiCall<{ dues: any[] }>(`/dues/member/${memberId}/year/${year}`);
  return data.dues || [];
}

export async function createDuesForYear(year: number): Promise<{ success: boolean; created: number; message: string }> {
  return apiCall(`/dues/create/${year}`, {
    method: 'POST',
  });
}

export async function updateDuesStatus(duesId: string, data: { paidAmountHalalas: number; status?: string }): Promise<any> {
  return apiCall(`/dues/${duesId}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

export async function refreshDues(year: number): Promise<{ success: boolean; created: number; skipped: number; message: string }> {
  return apiCall(`/dues/refresh/${year}`, {
    method: 'POST',
  });
}

// ============================================================
// PAYMENTS
// ============================================================
export interface PaymentRecordInput {
  memberId: string;
  year: number;
  allocatedToFounding: number;
  allocatedMonthIndices: number[];
  amount: number;
  paymentMethod: string;
  date: string;
  notes?: string;
  idempotencyKey: string;
}

export async function recordPayment(data: PaymentRecordInput): Promise<{ success: boolean; paymentId: string; message: string }> {
  return apiCall('/payments', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export interface PaymentsFilters {
  memberId?: string;
  year?: number;
  groupId?: string;
  dateFrom?: string;
  dateTo?: string;
  limit?: number;
}

export async function listPayments(filters?: PaymentsFilters): Promise<any[]> {
  const params = new URLSearchParams();
  if (filters?.memberId) params.set('memberId', filters.memberId);
  if (filters?.year) params.set('year', filters.year.toString());
  if (filters?.groupId) params.set('groupId', filters.groupId);
  if (filters?.dateFrom) params.set('dateFrom', filters.dateFrom);
  if (filters?.dateTo) params.set('dateTo', filters.dateTo);
  if (filters?.limit) params.set('limit', filters.limit.toString());
  
  const query = params.toString() ? `?${params.toString()}` : '';
  const data = await apiCall<{ payments: any[] }>(`/payments${query}`);
  return data.payments || [];
}

export async function getPaymentDetails(paymentId: string): Promise<any | null> {
  try {
    const data = await apiCall<{ payment: any }>(`/payments/${paymentId}`);
    return data.payment;
  } catch {
    return null;
  }
}

// ============================================================
// OVERDUE
// ============================================================
export interface OverdueFilters {
  year?: number;
  groupId?: string;
  memberId?: string;
  type?: string;
  status?: string;
}

export async function getOverdueDues(filters?: OverdueFilters): Promise<any[]> {
  const params = new URLSearchParams();
  if (filters?.year) params.set('year', filters.year.toString());
  if (filters?.groupId) params.set('groupId', filters.groupId);
  if (filters?.memberId) params.set('memberId', filters.memberId);
  if (filters?.type) params.set('type', filters.type);
  if (filters?.status) params.set('status', filters.status);
  
  const query = params.toString() ? `?${params.toString()}` : '';
  const data = await apiCall<{ overdue: any[] }>(`/overdue${query}`);
  return data.overdue || [];
}

export async function getOverdueSummary(year?: number): Promise<any> {
  const query = year ? `?year=${year}` : '';
  const data = await apiCall<{ summary: any }>(`/overdue/summary${query}`);
  return data.summary;
}

export async function getMemberOverdueDetails(memberId: string, year?: number): Promise<any> {
  const query = year ? `?year=${year}` : '';
  const data = await apiCall<{ details: any }>(`/overdue/member/${memberId}${query}`);
  return data.details;
}

// ============================================================
// USERS
// ============================================================
export async function createUser(data: { name: string; username: string; password: string; role: string; groupId?: string; groupName: string; permissions: string[]; status: string }): Promise<any> {
  return apiCall('/users', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function updateUser(userId: string, data: { name: string; username: string; role: string; groupId?: string; groupName: string; permissions: string[]; status: string }): Promise<any> {
  return apiCall(`/users/${userId}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

export async function disableUser(userId: string): Promise<any> {
  return apiCall(`/users/${userId}`, {
    method: 'DELETE',
  });
}

export async function listUsers(): Promise<any[]> {
  const data = await apiCall<{ users: any[] }>('/users');
  return data.users || [];
}

// ============================================================
// QITTAT
// ============================================================
export interface QittaParticipant {
  member_id: string;
  member_name: string;
  share_amount?: number;
}

export interface CreateQittaData {
  name: string;
  reason: string;
  description?: string;
  total_amount: number;
  distribution_mode: 'equal' | 'custom';
  participants: QittaParticipant[];
}

export async function listQittat(filters?: { status?: string; limit?: number }): Promise<any[]> {
  const params = new URLSearchParams();
  if (filters?.status) params.set('status', filters.status);
  if (filters?.limit) params.set('limit', filters.limit.toString());
  
  const query = params.toString() ? `?${params.toString()}` : '';
  const data = await apiCall<{ qittat: any[] }>(`/qittat${query}`);
  return data.qittat || [];
}

export async function getQittaDetails(qittaId: string): Promise<any | null> {
  try {
    const data = await apiCall<{ qitta: any }>(`/qittat/${qittaId}`);
    return data.qitta;
  } catch {
    return null;
  }
}

export async function createQitta(data: CreateQittaData): Promise<{ success: boolean; qittaId: string; message: string }> {
  return apiCall('/qittat', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function recordQittaPayment(data: { qittaId: string; memberId: string; amount: number; notes?: string }): Promise<any> {
  return apiCall('/qittat/payment', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function updateQitta(qittaId: string, data: Partial<{ name: string; reason: string; description: string; status: string }>): Promise<any> {
  return apiCall(`/qittat/${qittaId}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

// ============================================================
// MARRIAGE AID
// ============================================================
export async function listMarriageAids(filters?: { status?: string; year?: number; limit?: number }): Promise<any[]> {
  const params = new URLSearchParams();
  if (filters?.status) params.set('status', filters.status);
  if (filters?.year) params.set('year', filters.year.toString());
  if (filters?.limit) params.set('limit', filters.limit.toString());
  
  const query = params.toString() ? `?${params.toString()}` : '';
  const data = await apiCall<{ aids: any[] }>(`/marriage-aids${query}`);
  return data.aids || [];
}

export async function createMarriageAid(data: { memberId: string; amount: number; dueDate: string; notes?: string }): Promise<any> {
  return apiCall('/marriage-aids', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function disburseMarriageAid(aidId: string, disbursementDate?: string): Promise<any> {
  return apiCall(`/marriage-aids/${aidId}/disburse`, {
    method: 'POST',
    body: JSON.stringify({ disbursementDate }),
  });
}

export async function updateMarriageAid(aidId: string, data: Partial<{ amount: number; dueDate: string; status: string; notes: string }>): Promise<any> {
  return apiCall(`/marriage-aids/${aidId}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

export async function getMarriageAidStats(): Promise<any> {
  const data = await apiCall<{ stats: any }>('/marriage-aids/stats');
  return data.stats;
}

// ============================================================
// EXPENSES
// ============================================================
export interface ExpenseFilters {
  year?: number;
  category?: string;
  dateFrom?: string;
  dateTo?: string;
  limit?: number;
}

export async function listExpenses(filters?: ExpenseFilters): Promise<any[]> {
  const params = new URLSearchParams();
  if (filters?.year) params.set('year', filters.year.toString());
  if (filters?.category) params.set('category', filters.category);
  if (filters?.dateFrom) params.set('dateFrom', filters.dateFrom);
  if (filters?.dateTo) params.set('dateTo', filters.dateTo);
  if (filters?.limit) params.set('limit', filters.limit.toString());
  
  const query = params.toString() ? `?${params.toString()}` : '';
  const data = await apiCall<{ expenses: any[] }>(`/expenses${query}`);
  return data.expenses || [];
}

export async function getExpenseDetails(expenseId: string): Promise<any | null> {
  try {
    const data = await apiCall<{ expense: any }>(`/expenses/${expenseId}`);
    return data.expense;
  } catch {
    return null;
  }
}

export interface CreateExpenseData {
  title: string;
  reason: string;
  category: string;
  amount: number;
  date: string;
  year?: number;
  notes?: string;
}

export async function createExpense(data: CreateExpenseData): Promise<any> {
  return apiCall('/expenses', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function updateExpense(expenseId: string, data: Partial<{ title: string; reason: string; category: string; amount: number; date: string; notes: string }>): Promise<any> {
  return apiCall(`/expenses/${expenseId}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

export async function deleteExpense(expenseId: string): Promise<any> {
  return apiCall(`/expenses/${expenseId}`, {
    method: 'DELETE',
  });
}

export async function getBalance(): Promise<any> {
  const data = await apiCall<{ balance: any }>('/balance');
  return data.balance;
}

// ============================================================
// CASH TRANSACTIONS (Unified Cash Ledger)
// ============================================================
export interface CashTransactionFilters {
  year?: number;
  memberId?: string;
  groupId?: string;
  category?: string;
  direction?: string;
  dateFrom?: string;
  dateTo?: string;
  limit?: number;
}

export async function listCashTransactions(filters?: CashTransactionFilters): Promise<any[]> {
  const params = new URLSearchParams();
  if (filters?.year) params.set('year', filters.year.toString());
  if (filters?.memberId) params.set('memberId', filters.memberId);
  if (filters?.groupId) params.set('groupId', filters.groupId);
  if (filters?.category) params.set('category', filters.category);
  if (filters?.direction) params.set('direction', filters.direction);
  if (filters?.dateFrom) params.set('dateFrom', filters.dateFrom);
  if (filters?.dateTo) params.set('dateTo', filters.dateTo);
  if (filters?.limit) params.set('limit', filters.limit.toString());
  
  const query = params.toString() ? `?${params.toString()}` : '';
  const data = await apiCall<{ transactions: any[] }>(`/cash-transactions${query}`);
  return data.transactions || [];
}

export async function getCashTransactionsByYear(year: number): Promise<any[]> {
  const data = await apiCall<{ transactions: any[] }>(`/cash-transactions/by-year/${year}`);
  return data.transactions || [];
}

export async function getCashTransactionsByMember(memberId: string): Promise<any[]> {
  const data = await apiCall<{ transactions: any[] }>(`/cash-transactions/by-member/${memberId}`);
  return data.transactions || [];
}

export async function getCashTransactionsByGroup(groupId: string): Promise<any[]> {
  const data = await apiCall<{ transactions: any[] }>(`/cash-transactions/by-group/${groupId}`);
  return data.transactions || [];
}

export async function getCashTransactionDetails(transactionId: string): Promise<any | null> {
  try {
    const data = await apiCall<{ transaction: any }>(`/cash-transactions/${transactionId}`);
    return data.transaction;
  } catch {
    return null;
  }
}

export interface CreateCashTransactionData {
  direction: 'income' | 'expense';
  category: string;
  amount: number;
  date: string;
  year: number;
  memberId?: string;
  memberName?: string;
  groupId?: string;
  groupName?: string;
  sourceType: string;
  sourceId: string;
  description?: string;
  notes?: string;
  idempotencyKey: string;
}

export async function createCashTransaction(data: CreateCashTransactionData): Promise<any> {
  return apiCall('/cash-transactions', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function checkCashTransactionIdempotency(idempotencyKey: string): Promise<{ exists: boolean; existingId?: string }> {
  return apiCall('/cash-transactions/check-idempotency', {
    method: 'POST',
    body: JSON.stringify({ idempotencyKey }),
  });
}

export async function getFundBalance(): Promise<any> {
  const data = await apiCall<{ balance: any }>('/balance');
  return data.balance;
}

// ============================================================
// MEMBERS IMPORT
// ============================================================
export interface ImportMemberData {
  name: string;
  nationalId: string;
  birthDate: string;
  groupId: string;
  groupName: string;
  memberStatus: 'نشط' | 'موقوف';
  joinDate: string;
}

export interface ImportMembersResult {
  imported: number;
  skipped: number;
  errors: string[];
  details: string[];
}

export async function importMembers(members: ImportMemberData[]): Promise<ImportMembersResult> {
  const data = await apiCall<{ result: ImportMembersResult }>('/members/import', {
    method: 'POST',
    body: JSON.stringify({ members }),
  });
  return data.result;
}

export async function createMember(data: { name: string; nationalId: string; birthDate: string; groupId: string }): Promise<any> {
  return apiCall('/members', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

// ============================================================
// REPORTS
// ============================================================
export async function getDashboardStats(): Promise<any> {
  const data = await apiCall<{ stats: any }>('/reports/dashboard');
  return data.stats;
}

export async function getFinancialReport(params: { year?: number; groupId?: string; dateFrom?: string; dateTo?: string }): Promise<any> {
  const searchParams = new URLSearchParams();
  if (params?.year) searchParams.set('year', params.year.toString());
  if (params?.groupId) searchParams.set('groupId', params.groupId);
  if (params?.dateFrom) searchParams.set('dateFrom', params.dateFrom);
  if (params?.dateTo) searchParams.set('dateTo', params.dateTo);
  
  const query = searchParams.toString() ? `?${searchParams.toString()}` : '';
  const data = await apiCall<{ report: any }>(`/reports/financial${query}`);
  return data.report;
}

export async function getMemberFinancialReport(memberId: string): Promise<any> {
  const data = await apiCall<{ report: any }>(`/reports/member/${memberId}`);
  return data.report;
}