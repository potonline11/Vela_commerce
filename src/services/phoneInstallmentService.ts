import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  InstallmentBookingRecord,
  InstallmentBookingStatus,
  InstallmentContractRecord,
  InstallmentPaymentMethod,
  InstallmentPaymentRecord,
  PhoneCondition,
  PhoneInventoryItem,
} from '../types';
import {
  addMonthsToDateString,
  calculateInstallmentQuote,
  getTodayDateString,
} from '../utils/phoneInstallmentUtils';

const STARTER_PHONES: Array<{
  id: string;
  model: string;
  brand: string;
  storage: string;
  color: string;
  condition: PhoneCondition;
  fullPrice: number;
  startingDownPayment: number;
  defaultInterestRate: number;
  installmentPlans: string[];
  imageUrl: string;
  description: string;
  stock: number;
}> = [
  {
    id: 'phone_iphone16_pm_256',
    model: 'iPhone 16 Pro Max',
    brand: 'Apple',
    storage: '256GB',
    color: 'Desert Titanium',
    condition: 'new',
    fullPrice: 44900,
    startingDownPayment: 4900,
    defaultInterestRate: 1.25,
    installmentPlans: ['6:7167', '12:3834', '18:2723'],
    imageUrl: '/src/assets/images/phone_flagship_titanium_1796284755268.jpg',
    description:
      'เครื่องศูนย์ไทย มือหนึ่งแกะกล่อง ประกันศูนย์ 1 ปี ผ่อนง่ายใช้บัตรประชาชนใบเดียว รับเครื่องหน้าร้านหรือส่งด่วนได้ทันที',
    stock: 6,
  },
  {
    id: 'phone_s25_ultra_512',
    model: 'Samsung Galaxy S25 Ultra',
    brand: 'Samsung',
    storage: '512GB',
    color: 'Titanium Gray',
    condition: 'new',
    fullPrice: 42900,
    startingDownPayment: 4500,
    defaultInterestRate: 1.2,
    installmentPlans: ['6:6861', '12:3661', '18:2595'],
    imageUrl: '/src/assets/images/phone_ultra_slate_1796284754515.jpg',
    description:
      'กล้องซูม 100x พร้อมปากกา S Pen หน้าจอ Dynamic AMOLED 2X เครื่องแท้ประกันศูนย์ไทย รองรับผ่อนสบายสูงสุด 24 งวด',
    stock: 5,
  },
  {
    id: 'phone_iphone16_128',
    model: 'iPhone 16',
    brand: 'Apple',
    storage: '128GB',
    color: 'Ultramarine',
    condition: 'new',
    fullPrice: 29900,
    startingDownPayment: 2900,
    defaultInterestRate: 1.25,
    installmentPlans: ['6:4838', '12:2588', '18:1838'],
    imageUrl: '/src/assets/images/phone_compact_blue_1796284783417.jpg',
    description:
      'รุ่นยอดนิยม ชิป A18 กล้องคู่คมชัด วางดาวน์เริ่มต้นเพียง ฿2,900 ผ่อนสบายรายเดือน ไม่มีค่าธรรมเนียมแอบแฝง',
    stock: 8,
  },
];

function createDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`;
}

export function subscribePhoneInventory(
  isAdmin: boolean,
  cb: (items: PhoneInventoryItem[]) => void
): Unsubscribe {
  const path = 'phoneInventory';
  const ref = collection(db, path);
  const q = isAdmin ? query(ref) : query(ref, where('active', '==', true));

  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<PhoneInventoryItem, 'id'>) }))
        .sort((a, b) => {
          const aTime = (a.updatedAt as { toMillis?: () => number } | undefined)?.toMillis?.() || 0;
          const bTime = (b.updatedAt as { toMillis?: () => number } | undefined)?.toMillis?.() || 0;
          return bTime - aTime;
        });
      cb(items);
    },
    (err) => {
      if (err.code === 'permission-denied') {
        cb([]);
        return;
      }
      handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export function subscribeInstallmentBookings(
  uid: string | null,
  isAdmin: boolean,
  cb: (items: InstallmentBookingRecord[]) => void
): Unsubscribe {
  if (!uid) {
    cb([]);
    return () => {};
  }
  const path = 'installmentBookings';
  const ref = collection(db, path);
  const q = isAdmin ? query(ref) : query(ref, where('requesterUid', '==', uid));

  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<InstallmentBookingRecord, 'id'>) }))
        .sort((a, b) => {
          const aTime = (a.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() || 0;
          const bTime = (b.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() || 0;
          return bTime - aTime;
        });
      cb(items);
    },
    (err) => {
      if (err.code === 'permission-denied') {
        cb([]);
        return;
      }
      handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export function subscribeInstallmentContracts(
  uid: string | null,
  isAdmin: boolean,
  cb: (items: InstallmentContractRecord[]) => void
): Unsubscribe {
  if (!uid) {
    cb([]);
    return () => {};
  }
  const path = 'installmentContracts';
  const ref = collection(db, path);
  const q = isAdmin ? query(ref) : query(ref, where('memberUid', '==', uid));

  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<InstallmentContractRecord, 'id'>) }))
        .sort((a, b) => {
          const aTime = (a.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() || 0;
          const bTime = (b.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() || 0;
          return bTime - aTime;
        });
      cb(items);
    },
    (err) => {
      if (err.code === 'permission-denied') {
        cb([]);
        return;
      }
      handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export async function savePhoneInventoryItem(input: {
  id?: string;
  model: string;
  brand: string;
  storage: string;
  color: string;
  condition: PhoneCondition;
  fullPrice: number;
  startingDownPayment: number;
  defaultInterestRate: number;
  installmentPlans: string[];
  imageUrl: string;
  imageUrls?: string[];
  description: string;
  stock: number;
  active: boolean;
  existingCreatedAt?: unknown;
}): Promise<string> {
  const phoneId = input.id || createDocId('phone');
  const path = `phoneInventory/${phoneId}`;
  const fullPrice = Math.max(1, Math.round(Number(input.fullPrice) || 1));
  const startingDownPayment = Math.min(fullPrice, Math.max(0, Math.round(Number(input.startingDownPayment) || 0)));
  const defaultInterestRate = Math.min(100, Math.max(0, Number(input.defaultInterestRate) || 0));
  const stock = Math.max(0, Math.round(Number(input.stock) || 0));

  const cleanGallery = (Array.isArray(input.imageUrls) ? input.imageUrls : [])
    .map((u) => (u || '').trim())
    .filter((u) => u.length > 0 && u.length <= 179000)
    .slice(0, 6);
  const coverImage = (cleanGallery[0] || input.imageUrl || '').slice(0, 449000);
  if (cleanGallery.length === 0 && coverImage && coverImage.length <= 179000) {
    cleanGallery.push(coverImage);
  }

  const payload: Record<string, unknown> = {
    model: input.model.trim().slice(0, 140),
    brand: (input.brand.trim() || 'Smartphone').slice(0, 60),
    storage: (input.storage.trim() || '128GB').slice(0, 40),
    color: (input.color.trim() || 'ตามสต็อก').slice(0, 60),
    condition: input.condition,
    fullPrice,
    startingDownPayment,
    defaultInterestRate,
    installmentPlans: input.installmentPlans.slice(0, 8),
    imageUrl: coverImage,
    imageUrls: cleanGallery,
    description: (input.description || '').trim().slice(0, 1180),
    stock,
    active: Boolean(input.active),
    updatedAt: serverTimestamp(),
  };

  try {
    if (input.id && input.existingCreatedAt) {
      await updateDoc(doc(db, 'phoneInventory', phoneId), payload);
    } else {
      await setDoc(doc(db, 'phoneInventory', phoneId), {
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
    return phoneId;
  } catch (err) {
    handleFirestoreError(err, input.id ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function togglePhoneInventoryActive(phone: PhoneInventoryItem): Promise<void> {
  const path = `phoneInventory/${phone.id}`;
  try {
    await updateDoc(doc(db, 'phoneInventory', phone.id), {
      active: !phone.active,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deletePhoneInventoryItem(phoneId: string): Promise<void> {
  const path = `phoneInventory/${phoneId}`;
  try {
    await deleteDoc(doc(db, 'phoneInventory', phoneId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function seedStarterPhoneInventory(): Promise<number> {
  const batch = writeBatch(db);
  for (const item of STARTER_PHONES) {
    const ref = doc(db, 'phoneInventory', item.id);
    batch.set(ref, {
      model: item.model,
      brand: item.brand,
      storage: item.storage,
      color: item.color,
      condition: item.condition,
      fullPrice: item.fullPrice,
      startingDownPayment: item.startingDownPayment,
      defaultInterestRate: item.defaultInterestRate,
      installmentPlans: item.installmentPlans,
      imageUrl: item.imageUrl,
      description: item.description,
      stock: item.stock,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
    return STARTER_PHONES.length;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'phoneInventory');
  }
}

export async function submitInstallmentBooking(input: {
  user: User;
  phone: PhoneInventoryItem;
  desiredDownPayment: number;
  desiredMonths: number;
  estimatedMonthly: number;
  customerName: string;
  customerPhone: string;
  referralCode?: string;
  note?: string;
}): Promise<string> {
  const bookingId = createDocId('book');
  const path = `installmentBookings/${bookingId}`;

  const safeDown = Math.min(input.phone.fullPrice, Math.max(0, Math.round(input.desiredDownPayment)));
  const safeMonths = Math.min(60, Math.max(1, Math.round(input.desiredMonths)));
  const safeMonthly = Math.max(1, Math.round(input.estimatedMonthly));

  const payload: Record<string, unknown> = {
    requesterUid: input.user.uid,
    phoneId: input.phone.id,
    phoneModel: input.phone.model.slice(0, 140),
    storage: input.phone.storage.slice(0, 40),
    color: input.phone.color.slice(0, 60),
    fullPrice: input.phone.fullPrice,
    desiredDownPayment: safeDown,
    desiredMonths: safeMonths,
    estimatedMonthly: safeMonthly,
    customerName: input.customerName.trim().slice(0, 100),
    customerPhone: input.customerPhone.trim().slice(0, 32),
    status: 'pending',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const cleanRef = input.referralCode?.trim().toUpperCase().slice(0, 24);
  if (cleanRef) payload.referralCode = cleanRef;
  const cleanNote = input.note?.trim().slice(0, 500);
  if (cleanNote) payload.note = cleanNote;

  try {
    await setDoc(doc(db, 'installmentBookings', bookingId), payload);
    return bookingId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateInstallmentBookingStatus(
  bookingId: string,
  status: InstallmentBookingStatus,
  contractId?: string
): Promise<void> {
  const path = `installmentBookings/${bookingId}`;
  const payload: Record<string, unknown> = {
    status,
    updatedAt: serverTimestamp(),
  };
  if (contractId) {
    payload.contractId = contractId;
  }
  try {
    await updateDoc(doc(db, 'installmentBookings', bookingId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function createInstallmentContract(input: {
  phoneId?: string;
  bookingId?: string;
  memberUid?: string;
  referralCode?: string;
  customerName: string;
  customerPhone: string;
  phoneModel: string;
  storage?: string;
  color?: string;
  imei: string;
  phonePrice: number;
  downPayment: number;
  interestRatePercent: number;
  totalInstallments: number;
  startDate?: string;
  notes?: string;
}): Promise<{ contractId: string; contractNumber: string }> {
  const contractId = createDocId('ctr');
  const nowSuffix = String(Date.now()).slice(-6);
  const contractNumber = `CTR-${new Date().getFullYear()}-${nowSuffix}`;
  const quote = calculateInstallmentQuote(
    input.phonePrice,
    input.downPayment,
    input.interestRatePercent,
    input.totalInstallments
  );
  const startDate = input.startDate || getTodayDateString();
  const nextDueDate = addMonthsToDateString(startDate, 1);

  const payload: Record<string, unknown> = {
    contractNumber,
    customerName: input.customerName.trim().slice(0, 100),
    customerPhone: input.customerPhone.trim().slice(0, 32),
    phoneModel: input.phoneModel.trim().slice(0, 140),
    imei: input.imei.trim().slice(0, 32),
    phonePrice: quote.phonePrice,
    downPayment: quote.downPayment,
    financedAmount: quote.financedAmount,
    interestRatePercent: quote.interestRatePercent,
    totalInterest: quote.totalInterest,
    totalPayable: quote.totalPayable,
    totalInstallments: quote.totalInstallments,
    monthlyPayment: quote.monthlyPayment,
    paidInstallments: 0,
    paidAmount: 0,
    remainingBalance: quote.totalPayable,
    startDate,
    nextDueDate,
    status: quote.totalPayable <= 0 ? 'completed' : 'active',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (input.phoneId) payload.phoneId = input.phoneId;
  if (input.bookingId) payload.bookingId = input.bookingId;
  if (input.memberUid) payload.memberUid = input.memberUid;
  if (input.referralCode?.trim()) payload.referralCode = input.referralCode.trim().toUpperCase().slice(0, 24);
  if (input.storage?.trim()) payload.storage = input.storage.trim().slice(0, 40);
  if (input.color?.trim()) payload.color = input.color.trim().slice(0, 60);
  if (input.notes?.trim()) payload.notes = input.notes.trim().slice(0, 500);

  const batch = writeBatch(db);
  batch.set(doc(db, 'installmentContracts', contractId), payload);

  if (input.bookingId) {
    batch.update(doc(db, 'installmentBookings', input.bookingId), {
      status: 'converted',
      contractId,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return { contractId, contractNumber };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `installmentContracts/${contractId}`);
  }
}

export async function recordInstallmentPayment(input: {
  adminUser: User;
  contract: InstallmentContractRecord;
  amountPaid: number;
  paymentMethod: InstallmentPaymentMethod;
  note?: string;
}): Promise<InstallmentPaymentRecord> {
  const { contract, adminUser } = input;
  const amountPaid = Math.max(1, Math.round(Number(input.amountPaid) || contract.monthlyPayment));
  const nextInstallmentNumber = Math.min(contract.totalInstallments, contract.paidInstallments + 1);
  const newPaidAmount = contract.paidAmount + amountPaid;
  const remainingAfter = Math.max(0, contract.remainingBalance - amountPaid);
  const isCompleted = remainingAfter <= 0 || nextInstallmentNumber >= contract.totalInstallments;
  const nextDueDate = isCompleted
    ? contract.nextDueDate
    : addMonthsToDateString(contract.nextDueDate, 1);

  const paymentId = createDocId('pay');
  const receiptNumber = `RCP-${String(Date.now()).slice(-7)}`;

  const paymentDoc: Record<string, unknown> = {
    contractId: contract.id,
    contractNumber: contract.contractNumber,
    receiptNumber,
    installmentNumber: nextInstallmentNumber,
    amountPaid,
    paymentMethod: input.paymentMethod,
    remainingAfter,
    receivedByUid: adminUser.uid,
    paidAt: serverTimestamp(),
  };

  if (input.note?.trim()) {
    paymentDoc.note = input.note.trim().slice(0, 300);
  }

  const batch = writeBatch(db);
  batch.set(doc(db, 'installmentContracts', contract.id, 'payments', paymentId), paymentDoc);
  batch.update(doc(db, 'installmentContracts', contract.id), {
    paidInstallments: nextInstallmentNumber,
    paidAmount: newPaidAmount,
    remainingBalance: remainingAfter,
    nextDueDate,
    lastPaymentId: paymentId,
    status: isCompleted ? 'completed' : 'active',
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return {
      id: paymentId,
      contractId: contract.id,
      contractNumber: contract.contractNumber,
      receiptNumber,
      installmentNumber: nextInstallmentNumber,
      amountPaid,
      paymentMethod: input.paymentMethod,
      remainingAfter,
      receivedByUid: adminUser.uid,
      note: input.note?.trim() || undefined,
      paidAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `installmentContracts/${contract.id}/payments/${paymentId}`);
  }
}

export async function fetchContractPayments(contractId: string): Promise<InstallmentPaymentRecord[]> {
  const path = `installmentContracts/${contractId}/payments`;
  try {
    const q = query(collection(db, 'installmentContracts', contractId, 'payments'), orderBy('installmentNumber', 'desc'));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<InstallmentPaymentRecord, 'id'>),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}
