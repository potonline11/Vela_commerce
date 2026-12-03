import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  Calculator,
  CalendarClock,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  FilePlus2,
  FileText,
  PackagePlus,
  Plus,
  Printer,
  Receipt,
  Search,
  Smartphone,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  InstallmentBookingRecord,
  InstallmentContractRecord,
  InstallmentDueStatus,
  InstallmentPaymentMethod,
  InstallmentPaymentRecord,
  InstallmentPlanOption,
  PhoneCondition,
  PhoneInventoryItem,
} from '../types';
import {
  addMonthsToDateString,
  calculateInstallmentQuote,
  computeContractDueStatus,
  decodeInstallmentPlans,
  encodeInstallmentPlans,
  formatThaiDate,
  formatThb,
  getPhoneGallery,
  getTodayDateString,
  parseFacebookPhonePost,
} from '../utils/phoneInstallmentUtils';
import {
  createInstallmentContract,
  deletePhoneInventoryItem,
  fetchContractPayments,
  recordInstallmentPayment,
  savePhoneInventoryItem,
  seedStarterPhoneInventory,
  togglePhoneInventoryActive,
  updateInstallmentBookingStatus,
} from '../services/phoneInstallmentService';
import { PhoneImageUploader } from './PhoneImageUploader';

type AdminPhoneTab = 'dashboard' | 'new_contract' | 'payments' | 'fb_import';

interface PhoneInstallmentAdminViewProps {
  user: User;
  phones: PhoneInventoryItem[];
  bookings: InstallmentBookingRecord[];
  contracts: InstallmentContractRecord[];
}

const SAMPLE_FB_POST = `🔥 เข้าใหม่พร้อมส่ง! iPhone 16 Pro Max 256GB สี Desert Titanium มือหนึ่งศูนย์ไทยประกันเต็มปี
💰 ราคาเต็ม 44,900 บาท
✨ ยอดดาวน์เริ่มต้น 4,900 บาท รับเครื่องได้เลย!
ตารางผ่อนสบายๆ:
- 7150*6เดือน
- 3840*12เดือน
- 2730*18เดือน
ใช้บัตรประชาชนใบเดียว อนุมัติไวใน 15 นาที`;

const DUE_STATUS_META: Record<
  InstallmentDueStatus,
  { label: string; className: string }
> = {
  normal: { label: 'ปกติ', className: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
  due_today: { label: 'ครบกำหนดวันนี้', className: 'text-blue-700 bg-blue-50 border-blue-200' },
  due_soon: { label: 'ใกล้ครบกำหนด', className: 'text-amber-700 bg-amber-50 border-amber-200' },
  overdue: { label: 'เกินกำหนดชำระ', className: 'text-red-700 bg-red-50 border-red-200' },
  completed: { label: 'ปิดสัญญาแล้ว', className: 'text-slate-600 bg-slate-100 border-slate-200' },
};

const PAYMENT_METHOD_LABEL: Record<InstallmentPaymentMethod, string> = {
  promptpay: 'PromptPay / สแกน QR',
  bank_transfer: 'โอนผ่านบัญชีธนาคาร',
  cash: 'เงินสดหน้าร้าน',
};

export function PhoneInstallmentAdminView({
  user,
  phones,
  bookings,
  contracts,
}: PhoneInstallmentAdminViewProps) {
  const [activeTab, setActiveTab] = useState<AdminPhoneTab>('dashboard');
  const [bannerMsg, setBannerMsg] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  // --- TAB 2: NEW CONTRACT FORM STATE ---
  const [selectedPhoneId, setSelectedPhoneId] = useState('');
  const [linkedBookingId, setLinkedBookingId] = useState('');
  const [linkedMemberUid, setLinkedMemberUid] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [phoneModel, setPhoneModel] = useState('');
  const [storage, setStorage] = useState('256GB');
  const [color, setColor] = useState('');
  const [imei, setImei] = useState('');
  const [phonePrice, setPhonePrice] = useState<number>(35900);
  const [downPayment, setDownPayment] = useState<number>(3900);
  const [interestRate, setInterestRate] = useState<number>(1.25);
  const [totalInstallments, setTotalInstallments] = useState<number>(12);
  const [startDate, setStartDate] = useState<string>(getTodayDateString());
  const [contractRefCode, setContractRefCode] = useState('');
  const [contractNotes, setContractNotes] = useState('');
  const [savingContract, setSavingContract] = useState(false);

  // --- TAB 3: PAYMENT TRACKING & RECEIPT STATE ---
  const [paymentSearch, setPaymentSearch] = useState('');
  const [dueFilter, setDueFilter] = useState<'all' | 'normal' | 'due_soon' | 'overdue' | 'completed'>('all');
  const [payModalContract, setPayModalContract] = useState<InstallmentContractRecord | null>(null);
  const [payAmount, setPayAmount] = useState<number>(0);
  const [payMethod, setPayMethod] = useState<InstallmentPaymentMethod>('promptpay');
  const [payNote, setPayNote] = useState('');
  const [recordingPay, setRecordingPay] = useState(false);
  const [receiptModal, setReceiptModal] = useState<{
    contract: InstallmentContractRecord;
    payment: InstallmentPaymentRecord;
  } | null>(null);
  const [copiedReceipt, setCopiedReceipt] = useState(false);
  const [historyModal, setHistoryModal] = useState<{
    contract: InstallmentContractRecord;
    payments: InstallmentPaymentRecord[];
    loading: boolean;
  } | null>(null);

  // --- TAB 4: FACEBOOK IMPORT & INVENTORY CRUD STATE ---
  const [fbRawText, setFbRawText] = useState('');
  const [parseSummary, setParseSummary] = useState('');
  const [editingPhoneId, setEditingPhoneId] = useState<string | null>(null);
  const [editingCreatedAt, setEditingCreatedAt] = useState<unknown>(undefined);
  const [invModel, setInvModel] = useState('');
  const [invBrand, setInvBrand] = useState('Apple');
  const [invStorage, setInvStorage] = useState('256GB');
  const [invColor, setInvColor] = useState('');
  const [invCondition, setInvCondition] = useState<PhoneCondition>('new');
  const [invFullPrice, setInvFullPrice] = useState<number>(0);
  const [invDownPayment, setInvDownPayment] = useState<number>(0);
  const [invInterestRate, setInvInterestRate] = useState<number>(1.25);
  const [invStock, setInvStock] = useState<number>(3);
  const [invActive, setInvActive] = useState<boolean>(true);
  const [invImageUrls, setInvImageUrls] = useState<string[]>([]);
  const [invDescription, setInvDescription] = useState('');
  const [invPlans, setInvPlans] = useState<InstallmentPlanOption[]>([]);
  const [newPlanMonths, setNewPlanMonths] = useState<number>(12);
  const [newPlanAmount, setNewPlanAmount] = useState<number>(0);
  const [savingInventory, setSavingInventory] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [seedingPhones, setSeedingPhones] = useState(false);

  const todayStr = getTodayDateString();

  // Dashboard Aggregations
  const contractStats = useMemo(() => {
    let dueTodayAmount = 0;
    let dueTodayCount = 0;
    let totalOutstandingBalance = 0;
    let overdueBalance = 0;
    let overdueCount = 0;
    let activeCount = 0;

    for (const c of contracts) {
      if (c.status === 'cancelled') continue;
      const { dueStatus } = computeContractDueStatus(c, todayStr);
      if (dueStatus !== 'completed') {
        activeCount += 1;
        totalOutstandingBalance += c.remainingBalance;
      }
      if (dueStatus === 'due_today' || dueStatus === 'overdue') {
        dueTodayAmount += Math.min(c.monthlyPayment, c.remainingBalance);
        dueTodayCount += 1;
      }
      if (dueStatus === 'overdue') {
        overdueCount += 1;
        overdueBalance += Math.min(c.monthlyPayment, c.remainingBalance);
      }
    }

    return {
      dueTodayAmount,
      dueTodayCount,
      totalOutstandingBalance,
      overdueBalance,
      overdueCount,
      activeCount,
    };
  }, [contracts, todayStr]);

  const pendingBookings = useMemo(
    () => bookings.filter((b) => b.status === 'pending' || b.status === 'approved'),
    [bookings]
  );

  const liveQuote = useMemo(
    () => calculateInstallmentQuote(phonePrice, downPayment, interestRate, totalInstallments),
    [phonePrice, downPayment, interestRate, totalInstallments]
  );

  const filteredContracts = useMemo(() => {
    const q = paymentSearch.trim().toLowerCase();
    return contracts.filter((c) => {
      const { dueStatus } = computeContractDueStatus(c, todayStr);
      if (dueFilter === 'normal' && dueStatus !== 'normal') return false;
      if (dueFilter === 'due_soon' && dueStatus !== 'due_soon' && dueStatus !== 'due_today') return false;
      if (dueFilter === 'overdue' && dueStatus !== 'overdue') return false;
      if (dueFilter === 'completed' && dueStatus !== 'completed') return false;

      if (!q) return true;
      return (
        c.customerName.toLowerCase().includes(q) ||
        c.customerPhone.toLowerCase().includes(q) ||
        c.phoneModel.toLowerCase().includes(q) ||
        c.imei.toLowerCase().includes(q) ||
        c.contractNumber.toLowerCase().includes(q)
      );
    });
  }, [contracts, paymentSearch, dueFilter, todayStr]);

  // Pre-fill New Contract from Inventory Selection
  const handleSelectInventoryPhone = (id: string) => {
    setSelectedPhoneId(id);
    const found = phones.find((p) => p.id === id);
    if (!found) return;
    setPhoneModel(found.model);
    setStorage(found.storage);
    setColor(found.color);
    setPhonePrice(found.fullPrice);
    setDownPayment(found.startingDownPayment);
    setInterestRate(found.defaultInterestRate);
  };

  // Pre-fill New Contract from Customer Booking Request
  const handleConvertBookingToContract = (booking: InstallmentBookingRecord) => {
    setLinkedBookingId(booking.id);
    setLinkedMemberUid(booking.requesterUid);
    setSelectedPhoneId(booking.phoneId);
    setCustomerName(booking.customerName);
    setCustomerPhone(booking.customerPhone);
    setPhoneModel(booking.phoneModel);
    setStorage(booking.storage);
    setColor(booking.color);
    setPhonePrice(booking.fullPrice);
    setDownPayment(booking.desiredDownPayment);
    setTotalInstallments(booking.desiredMonths);
    const matchedPhone = phones.find((p) => p.id === booking.phoneId);
    setInterestRate(matchedPhone ? matchedPhone.defaultInterestRate : 1.25);
    setContractRefCode(booking.referralCode || '');
    setContractNotes(booking.note || '');
    setImei('');
    setStartDate(getTodayDateString());
    setActiveTab('new_contract');
    setBannerMsg(`โหลดข้อมูลคำขอจองของ ${booking.customerName} แล้ว กรุณากรอกเลข IMEI เครื่องเพื่อยืนยันเปิดสัญญา`);
  };

  const handleBookingDecision = async (bookingId: string, status: 'approved' | 'rejected') => {
    setBusyId(bookingId);
    try {
      await updateInstallmentBookingStatus(bookingId, status);
      setBannerMsg(
        status === 'approved'
          ? 'อนุมัติคำขอจองผ่อนแล้ว กด "ทำสัญญาจากคำขอนี้" เมื่อลูกค้ามารับเครื่อง'
          : 'ปฏิเสธคำขอจองผ่อนเรียบร้อยแล้ว'
      );
    } catch (err) {
      setBannerMsg(err instanceof Error ? err.message : 'อัปเดตสถานะไม่สำเร็จ');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateContract = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName.trim() || !customerPhone.trim() || !phoneModel.trim() || !imei.trim()) {
      setBannerMsg('กรุณากรอก ชื่อลูกค้า, เบอร์โทร, รุ่นมือถือ และเลข IMEI ให้ครบถ้วน');
      return;
    }
    setSavingContract(true);
    setBannerMsg('');
    try {
      const { contractNumber } = await createInstallmentContract({
        phoneId: selectedPhoneId || undefined,
        bookingId: linkedBookingId || undefined,
        memberUid: linkedMemberUid || undefined,
        referralCode: contractRefCode.trim() || undefined,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        phoneModel: phoneModel.trim(),
        storage: storage.trim() || undefined,
        color: color.trim() || undefined,
        imei: imei.trim(),
        phonePrice,
        downPayment,
        interestRatePercent: interestRate,
        totalInstallments,
        startDate,
        notes: contractNotes.trim() || undefined,
      });

      // Reset form and switch to payment tracking
      setLinkedBookingId('');
      setLinkedMemberUid('');
      setSelectedPhoneId('');
      setCustomerName('');
      setCustomerPhone('');
      setPhoneModel('');
      setImei('');
      setContractNotes('');
      setBannerMsg(`บันทึกสัญญาผ่อนใหม่สำเร็จ! เลขที่สัญญา ${contractNumber}`);
      setActiveTab('payments');
    } catch (err) {
      setBannerMsg(err instanceof Error ? err.message : 'บันทึกสัญญาไม่สำเร็จ');
    } finally {
      setSavingContract(false);
    }
  };

  const openPaymentModal = (contract: InstallmentContractRecord) => {
    setPayModalContract(contract);
    setPayAmount(Math.min(contract.monthlyPayment, contract.remainingBalance));
    setPayMethod('promptpay');
    setPayNote('');
  };

  const handleConfirmReceivePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payModalContract) return;
    setRecordingPay(true);
    try {
      const payment = await recordInstallmentPayment({
        adminUser: user,
        contract: payModalContract,
        amountPaid: payAmount,
        paymentMethod: payMethod,
        note: payNote,
      });
      const updatedContractSnapshot: InstallmentContractRecord = {
        ...payModalContract,
        paidInstallments: payment.installmentNumber,
        paidAmount: payModalContract.paidAmount + payment.amountPaid,
        remainingBalance: payment.remainingAfter,
        nextDueDate:
          payment.remainingAfter <= 0 || payment.installmentNumber >= payModalContract.totalInstallments
            ? payModalContract.nextDueDate
            : addMonthsToDateString(payModalContract.nextDueDate, 1),
        status:
          payment.remainingAfter <= 0 || payment.installmentNumber >= payModalContract.totalInstallments
            ? 'completed'
            : 'active',
      };
      setPayModalContract(null);
      setReceiptModal({ contract: updatedContractSnapshot, payment });
      setBannerMsg(
        `รับชำระค่างวดที่ ${payment.installmentNumber} ของ ${payModalContract.customerName} เรียบร้อย (${payment.receiptNumber})`
      );
    } catch (err) {
      setBannerMsg(err instanceof Error ? err.message : 'บันทึกรับชำระเงินไม่สำเร็จ');
    } finally {
      setRecordingPay(false);
    }
  };

  const handleOpenHistory = async (contract: InstallmentContractRecord) => {
    setHistoryModal({ contract, payments: [], loading: true });
    try {
      const list = await fetchContractPayments(contract.id);
      setHistoryModal({ contract, payments: list, loading: false });
    } catch {
      setHistoryModal({ contract, payments: [], loading: false });
    }
  };

  const buildMiniReceiptText = (
    contract: InstallmentContractRecord,
    payment: InstallmentPaymentRecord
  ): string => {
    return [
      '=== ใบเสร็จรับชำระค่างวดมือถือ (แบบย่อ) ===',
      `เลขที่ใบเสร็จ: ${payment.receiptNumber}`,
      `เลขที่สัญญา: ${contract.contractNumber}`,
      `ลูกค้า: ${contract.customerName} (${contract.customerPhone})`,
      `รุ่นเครื่อง: ${contract.phoneModel} ${contract.storage || ''}`.trim(),
      `IMEI: ${contract.imei}`,
      `ชำระงวดที่: ${payment.installmentNumber} / ${contract.totalInstallments}`,
      `ยอดชำระครั้งนี้: ${formatThb(payment.amountPaid)} (${PAYMENT_METHOD_LABEL[payment.paymentMethod]})`,
      `ยอดคงเหลือสุทธิ: ${formatThb(payment.remainingAfter)}`,
      payment.remainingAfter > 0
        ? `กำหนดชำระงวดถัดไป: ${formatThaiDate(contract.nextDueDate)}`
        : 'สถานะ: ปิดสัญญาผ่อนชำระครบถ้วนแล้ว',
      'ขอบคุณที่ใช้บริการครับ',
    ].join('\n');
  };

  const handleCopyReceipt = async () => {
    if (!receiptModal) return;
    try {
      await navigator.clipboard.writeText(
        buildMiniReceiptText(receiptModal.contract, receiptModal.payment)
      );
      setCopiedReceipt(true);
      setTimeout(() => setCopiedReceipt(false), 2200);
    } catch {
      // Ignore
    }
  };

  // --- OFFLINE JAVASCRIPT REGEX PARSER (ZERO API CALLS) ---
  const handleParseFacebookPostOffline = () => {
    if (!fbRawText.trim()) {
      setParseSummary('กรุณาวางข้อความจากโพสต์ Facebook ก่อนกดวิเคราะห์');
      return;
    }
    const parsed = parseFacebookPhonePost(fbRawText);
    setInvBrand(parsed.brand || 'Smartphone');
    setInvModel(parsed.model || '');
    setInvStorage(parsed.storage || '128GB');
    setInvColor(parsed.color || 'ตามสต็อกหน้าร้าน');
    setInvCondition(parsed.condition);
    setInvFullPrice(parsed.fullPrice !== null ? parsed.fullPrice : 0);
    setInvDownPayment(parsed.startingDownPayment !== null ? parsed.startingDownPayment : 0);
    setInvPlans(parsed.installmentPlans);
    setInvDescription(parsed.description);

    setParseSummary(
      parsed.detectedFields.length > 0
        ? `แยกข้อมูลจากโพสต์สำเร็จทันที: ${parsed.detectedFields.join(' · ')}`
        : 'วิเคราะห์ข้อความแล้ว กรุณาตรวจสอบและเติมรายละเอียดที่ขาดด้านล่าง'
    );
  };

  const resetInventoryForm = () => {
    setEditingPhoneId(null);
    setEditingCreatedAt(undefined);
    setInvModel('');
    setInvBrand('Apple');
    setInvStorage('256GB');
    setInvColor('');
    setInvCondition('new');
    setInvFullPrice(0);
    setInvDownPayment(0);
    setInvInterestRate(1.25);
    setInvStock(3);
    setInvActive(true);
    setInvImageUrls([]);
    setInvDescription('');
    setInvPlans([]);
    setParseSummary('');
  };

  const handleLoadPhoneForEdit = (phone: PhoneInventoryItem) => {
    setEditingPhoneId(phone.id);
    setEditingCreatedAt(phone.createdAt);
    setInvModel(phone.model);
    setInvBrand(phone.brand);
    setInvStorage(phone.storage);
    setInvColor(phone.color);
    setInvCondition(phone.condition);
    setInvFullPrice(phone.fullPrice);
    setInvDownPayment(phone.startingDownPayment);
    setInvInterestRate(phone.defaultInterestRate);
    setInvStock(phone.stock);
    setInvActive(phone.active);
    setInvImageUrls(getPhoneGallery(phone));
    setInvDescription(phone.description);
    setInvPlans(decodeInstallmentPlans(phone.installmentPlans));
    setParseSummary(`กำลังแก้ไขสินค้า: ${phone.model} (${phone.storage})`);
  };

  const handleAddManualPlan = () => {
    if (newPlanMonths < 1 || newPlanMonths > 60 || newPlanAmount <= 0) return;
    setInvPlans((prev) => {
      const withoutDup = prev.filter((p) => p.months !== newPlanMonths);
      return [...withoutDup, { months: Math.round(newPlanMonths), monthlyPayment: Math.round(newPlanAmount) }].sort(
        (a, b) => a.months - b.months
      );
    });
    setNewPlanAmount(0);
  };

  const handleSaveInventory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invModel.trim() || invFullPrice <= 0) {
      setBannerMsg('กรุณากรอกชื่อรุ่นมือถือและราคาเต็มให้ถูกต้อง');
      return;
    }
    setSavingInventory(true);
    setBannerMsg('');
    try {
      await savePhoneInventoryItem({
        id: editingPhoneId || undefined,
        existingCreatedAt: editingCreatedAt,
        model: invModel.trim(),
        brand: invBrand.trim() || 'Smartphone',
        storage: invStorage.trim() || '128GB',
        color: invColor.trim() || 'ตามสต็อก',
        condition: invCondition,
        fullPrice: invFullPrice,
        startingDownPayment: invDownPayment,
        defaultInterestRate: invInterestRate,
        installmentPlans: encodeInstallmentPlans(invPlans),
        imageUrl: invImageUrls[0] || '',
        imageUrls: invImageUrls,
        description: invDescription,
        stock: invStock,
        active: invActive,
      });
      setBannerMsg(
        editingPhoneId
          ? `อัปเดตสินค้า "${invModel.trim()}" ในคลังเรียบร้อยแล้ว`
          : `เพิ่มสินค้า "${invModel.trim()}" ลงคลังและแสดงบนหน้าร้านออนไลน์แล้ว`
      );
      resetInventoryForm();
      setFbRawText('');
    } catch (err) {
      setBannerMsg(err instanceof Error ? err.message : 'บันทึกสินค้าลงคลังไม่สำเร็จ');
    } finally {
      setSavingInventory(false);
    }
  };

  const handleSeedStarters = async () => {
    setSeedingPhones(true);
    try {
      const count = await seedStarterPhoneInventory();
      setBannerMsg(`เพิ่มมือถือตัวอย่าง ${count} รุ่นพร้อมรูปภาพลงคลังสินค้าเรียบร้อยแล้ว`);
    } catch (err) {
      setBannerMsg(err instanceof Error ? err.message : 'เพิ่มมือถือตัวอย่างไม่สำเร็จ');
    } finally {
      setSeedingPhones(false);
    }
  };

  const subTabs: Array<{ id: AdminPhoneTab; label: string; icon: React.ReactNode; count?: number }> = [
    {
      id: 'dashboard',
      label: 'แดชบอร์ด & คำขอจอง',
      icon: <ClipboardList className="w-4 h-4" />,
      count: pendingBookings.length,
    },
    {
      id: 'new_contract',
      label: 'คำนวณ & ทำสัญญาใหม่',
      icon: <FilePlus2 className="w-4 h-4" />,
    },
    {
      id: 'payments',
      label: 'ติดตามการชำระเงิน',
      icon: <Receipt className="w-4 h-4" />,
      count: contractStats.activeCount,
    },
    {
      id: 'fb_import',
      label: 'นำเข้าจากโพสต์ FB & คลังสินค้า',
      icon: <PackagePlus className="w-4 h-4" />,
      count: phones.length,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Blue-and-White Module Header */}
      <div className="rounded-2xl bg-gradient-to-r from-blue-700 to-blue-600 text-white p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-blue-100">
            <Smartphone className="w-4 h-4" />
            <span>ระบบจัดการร้านผ่อนมือถือ · Mobile Installment Operations</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight">
            จัดการสัญญาผ่อน รับชำระรายงวด และนำเข้าสินค้าจากโพสต์ Facebook
          </h2>
        </div>
        <div className="text-xs font-mono bg-white/15 border border-white/25 rounded-xl px-4 py-2.5 shrink-0">
          วันนี้: <span className="font-bold text-white">{formatThaiDate(todayStr)}</span>
        </div>
      </div>

      {/* Large Touch-Friendly Sub-Navigation */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        {subTabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center justify-center gap-2 px-4 py-3.5 rounded-xl text-sm font-bold border-2 transition-all ${
                active
                  ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                  : 'bg-white text-slate-700 border-slate-200 hover:border-blue-300 hover:text-blue-700'
              }`}
            >
              {tab.icon}
              <span className="truncate">{tab.label}</span>
              {typeof tab.count === 'number' && tab.count > 0 && (
                <span
                  className={`px-2 py-0.5 rounded-md text-xs font-mono tabular-nums ${
                    active ? 'bg-blue-800 text-white' : 'bg-blue-50 text-blue-700'
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {bannerMsg && (
        <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 text-sm font-medium text-blue-900 flex items-center justify-between gap-3">
          <span>{bannerMsg}</span>
          <button
            type="button"
            onClick={() => setBannerMsg('')}
            className="text-blue-700 hover:text-blue-900 font-bold text-xs shrink-0"
          >
            ปิด
          </button>
        </div>
      )}

      {/* ================================================================
          TAB 1: DASHBOARD SUMMARY & CUSTOMER BOOKING APPROVALS
         ================================================================ */}
      {activeTab === 'dashboard' && (
        <div className="space-y-6">
          {/* 3 Primary KPI Cards requested by user */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="bg-white border border-blue-200 rounded-2xl p-6 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-slate-600">ยอดเงินที่ต้องเก็บในวันนี้</span>
                <CalendarClock className="w-5 h-5 text-blue-600" />
              </div>
              <div className="text-3xl font-extrabold text-blue-700 tabular-nums">
                {formatThb(contractStats.dueTodayAmount)}
              </div>
              <div className="text-xs text-slate-500 tabular-nums">
                {contractStats.dueTodayCount} สัญญาที่ครบกำหนดวันนี้หรือค้างชำระ
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-slate-600">ยอดค้างชำระทั้งหมด</span>
                <AlertTriangle className="w-5 h-5 text-amber-600" />
              </div>
              <div className="text-3xl font-extrabold text-slate-900 tabular-nums">
                {formatThb(contractStats.totalOutstandingBalance)}
              </div>
              <div className="text-xs text-red-600 font-medium tabular-nums">
                เกินกำหนด {contractStats.overdueCount} ราย ({formatThb(contractStats.overdueBalance)})
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-slate-600">จำนวนสัญญาที่กำลังผ่อนอยู่</span>
                <FileText className="w-5 h-5 text-blue-600" />
              </div>
              <div className="text-3xl font-extrabold text-slate-900 tabular-nums">
                {contractStats.activeCount} <span className="text-base font-semibold text-slate-500">สัญญา</span>
              </div>
              <div className="text-xs text-slate-500 tabular-nums">
                ทั้งหมด {contracts.length} สัญญา · ปิดแล้ว {contracts.filter((c) => c.status === 'completed').length} สัญญา
              </div>
            </div>
          </div>

          {/* Pending Online Booking Requests Queue */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-6 py-4 bg-blue-50/70 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  คำขอจองผ่อนจากหน้าร้านออนไลน์ (รออนุมัติ / ทำสัญญา)
                </h3>
                <p className="text-xs text-slate-600">
                  เมื่อลูกค้ากด "สนใจผ่อนรุ่นนี้" รายการจะเข้ามาที่นี่ กดปุ่มเพื่อเปิดสัญญาใหม่ได้ทันที
                </p>
              </div>
              <span className="text-sm font-bold text-blue-700 tabular-nums">
                {pendingBookings.length} รายการ
              </span>
            </div>

            {pendingBookings.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                ยังไม่มีคำขอจองผ่อนที่รออนุมัติในขณะนี้
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {pendingBookings.map((b) => (
                  <div
                    key={b.id}
                    className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-base font-bold text-slate-900">{b.customerName}</span>
                        <span className="text-sm font-mono font-semibold text-blue-700">
                          {b.customerPhone}
                        </span>
                        <span className="text-xs font-semibold px-2 py-0.5 rounded bg-blue-50 text-blue-700">
                          {b.status === 'approved' ? 'อนุมัติแล้ว' : 'รออนุมัติ'}
                        </span>
                      </div>
                      <div className="text-sm text-slate-700">
                        รุ่น: <span className="font-semibold">{b.phoneModel}</span> ({b.storage} · {b.color})
                      </div>
                      <div className="text-xs text-slate-600 tabular-nums">
                        ราคาเต็ม {formatThb(b.fullPrice)} · ดาวน์ {formatThb(b.desiredDownPayment)} · ผ่อน{' '}
                        {b.desiredMonths} งวด (~{formatThb(b.estimatedMonthly)}/เดือน)
                        {b.referralCode && ` · รหัสแนะนำ: ${b.referralCode}`}
                      </div>
                      {b.note && <div className="text-xs text-slate-500">หมายเหตุ: {b.note}</div>}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleConvertBookingToContract(b)}
                        className="px-4 py-2.5 text-sm font-bold text-white bg-blue-600 rounded-xl hover:bg-blue-700 transition-colors"
                      >
                        ทำสัญญาจากคำขอนี้
                      </button>
                      {b.status === 'pending' && (
                        <button
                          type="button"
                          disabled={busyId === b.id}
                          onClick={() => handleBookingDecision(b.id, 'approved')}
                          className="px-4 py-2.5 text-sm font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-xl hover:bg-blue-100 disabled:opacity-50"
                        >
                          อนุมัติ
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busyId === b.id}
                        onClick={() => handleBookingDecision(b.id, 'rejected')}
                        className="px-3.5 py-2.5 text-sm font-semibold text-slate-600 bg-slate-100 rounded-xl hover:bg-slate-200 disabled:opacity-50"
                      >
                        ปฏิเสธ
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Quick Due / Overdue Action List */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">รายการที่ครบกำหนด / เกินกำหนดชำระ</h3>
              <button
                type="button"
                onClick={() => setActiveTab('payments')}
                className="text-sm font-semibold text-blue-700 hover:underline"
              >
                ดูตารางทั้งหมด →
              </button>
            </div>
            {contracts.filter((c) => {
              const { dueStatus } = computeContractDueStatus(c, todayStr);
              return dueStatus === 'overdue' || dueStatus === 'due_today' || dueStatus === 'due_soon';
            }).length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                ยังไม่มีสัญญาที่ใกล้ครบกำหนดหรือเกินกำหนดชำระ
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {contracts
                  .filter((c) => {
                    const { dueStatus } = computeContractDueStatus(c, todayStr);
                    return dueStatus === 'overdue' || dueStatus === 'due_today' || dueStatus === 'due_soon';
                  })
                  .slice(0, 6)
                  .map((c) => {
                    const { dueStatus, daysDiff } = computeContractDueStatus(c, todayStr);
                    const meta = DUE_STATUS_META[dueStatus];
                    return (
                      <div
                        key={c.id}
                        className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-slate-900">{c.customerName}</span>
                            <span className="text-xs font-mono text-slate-500">{c.customerPhone}</span>
                            <span className={`px-2 py-0.5 rounded border text-xs font-semibold ${meta.className}`}>
                              {meta.label}
                              {dueStatus === 'overdue' ? ` (${Math.abs(daysDiff)} วัน)` : ''}
                            </span>
                          </div>
                          <div className="text-xs text-slate-600 tabular-nums">
                            {c.phoneModel} · งวดที่ {c.paidInstallments + 1}/{c.totalInstallments} · ครบกำหนด{' '}
                            {formatThaiDate(c.nextDueDate)}
                          </div>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <span className="text-base font-extrabold text-blue-700 tabular-nums">
                            {formatThb(Math.min(c.monthlyPayment, c.remainingBalance))}
                          </span>
                          <button
                            type="button"
                            onClick={() => openPaymentModal(c)}
                            className="px-4 py-2.5 text-sm font-bold text-white bg-blue-600 rounded-xl hover:bg-blue-700"
                          >
                            รับชำระเงิน
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================
          TAB 2: INSTALLMENT CALCULATOR & NEW CONTRACT FORM
         ================================================================ */}
      {activeTab === 'new_contract' && (
        <form onSubmit={handleCreateContract} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">กรอกข้อมูลทำสัญญาผ่อนใหม่</h3>
                <p className="text-xs text-slate-500">
                  เลือกเครื่องจากคลังสินค้าหรือพิมพ์รุ่นเอง ระบบจะคำนวณค่างวดให้อัตโนมัติ
                </p>
              </div>
              {linkedBookingId && (
                <span className="text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-2.5 py-1 rounded-lg">
                  เชื่อมคำขอจอง #{linkedBookingId.slice(-5)}
                </span>
              )}
            </div>

            {/* Optional Inventory Picker */}
            {phones.length > 0 && (
              <div>
                <label className="text-sm font-semibold text-slate-800 block mb-1.5">
                  เลือกรุ่นมือถือจากคลังสินค้าของร้าน (ดึงราคาอัตโนมัติ)
                </label>
                <select
                  value={selectedPhoneId}
                  onChange={(e) => handleSelectInventoryPhone(e.target.value)}
                  className="w-full px-4 py-3 text-sm font-medium bg-blue-50/50 border border-blue-200 rounded-xl focus:outline-none focus:border-blue-600"
                >
                  <option value="">-- เลือกจากคลังสินค้า (หรือพิมพ์รุ่นเองด้านล่าง) --</option>
                  {phones.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.model} · {p.storage} ({p.color}) — ราคา {formatThb(p.fullPrice)} / ดาวน์{' '}
                      {formatThb(p.startingDownPayment)}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-sm font-semibold text-slate-800 block mb-1.5">ชื่อ-นามสกุลลูกค้า *</label>
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="เช่น คุณสมหญิง รักดี"
                  className="w-full px-4 py-3 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
                />
              </div>
              <div>
                <label className="text-sm font-semibold text-slate-800 block mb-1.5">เบอร์โทรศัพท์ *</label>
                <input
                  type="tel"
                  required
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="08X-XXX-XXXX"
                  className="w-full px-4 py-3 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-sm font-semibold text-slate-800 block mb-1.5">รุ่นมือถือ *</label>
                <input
                  type="text"
                  required
                  value={phoneModel}
                  onChange={(e) => setPhoneModel(e.target.value)}
                  placeholder="เช่น iPhone 16 Pro Max"
                  className="w-full px-4 py-3 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
                />
              </div>
              <div>
                <label className="text-sm font-semibold text-slate-800 block mb-1.5">หมายเลข IMEI เครื่อง *</label>
                <input
                  type="text"
                  required
                  value={imei}
                  onChange={(e) => setImei(e.target.value)}
                  placeholder="เช่น 356789104567890"
                  className="w-full px-4 py-3 text-sm font-mono border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-sm font-semibold text-slate-800 block mb-1.5">ความจุ</label>
                <input
                  type="text"
                  value={storage}
                  onChange={(e) => setStorage(e.target.value)}
                  placeholder="256GB"
                  className="w-full px-4 py-3 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
                />
              </div>
              <div>
                <label className="text-sm font-semibold text-slate-800 block mb-1.5">สีตัวเครื่อง</label>
                <input
                  type="text"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  placeholder="Desert Titanium"
                  className="w-full px-4 py-3 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>

            {/* Financial Inputs */}
            <div className="grid grid-cols-2 gap-4 pt-2 border-t border-slate-100">
              <div>
                <label className="text-sm font-semibold text-slate-800 block mb-1.5">ราคาเครื่อง (บาท) *</label>
                <input
                  type="number"
                  required
                  min={1}
                  value={phonePrice}
                  onChange={(e) => setPhonePrice(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-4 py-3 text-base font-bold border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600 tabular-nums"
                />
              </div>
              <div>
                <label className="text-sm font-semibold text-slate-800 block mb-1.5">เงินดาวน์ (บาท)</label>
                <input
                  type="number"
                  min={0}
                  max={phonePrice}
                  value={downPayment}
                  onChange={(e) =>
                    setDownPayment(Math.min(phonePrice, Math.max(0, Number(e.target.value) || 0)))
                  }
                  className="w-full px-4 py-3 text-base font-bold border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600 tabular-nums"
                />
              </div>
              <div>
                <label className="text-sm font-semibold text-slate-800 block mb-1.5">ดอกเบี้ย (% ต่อเดือน)</label>
                <input
                  type="number"
                  step="0.05"
                  min={0}
                  max={100}
                  value={interestRate}
                  onChange={(e) => setInterestRate(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-4 py-3 text-base font-bold border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600 tabular-nums"
                />
              </div>
              <div>
                <label className="text-sm font-semibold text-slate-800 block mb-1.5">จำนวนงวด (เดือน) *</label>
                <input
                  type="number"
                  required
                  min={1}
                  max={60}
                  value={totalInstallments}
                  onChange={(e) => setTotalInstallments(Math.min(60, Math.max(1, Number(e.target.value) || 1)))}
                  className="w-full px-4 py-3 text-base font-bold border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600 tabular-nums"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {[3, 6, 9, 12, 18, 24].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setTotalInstallments(m)}
                  className={`px-3.5 py-2 rounded-lg text-xs font-bold border tabular-nums ${
                    totalInstallments === m
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-blue-400'
                  }`}
                >
                  {m} เดือน
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-sm font-semibold text-slate-800 block mb-1.5">วันที่ทำสัญญา</label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full px-4 py-3 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
                />
              </div>
              <div>
                <label className="text-sm font-semibold text-slate-800 block mb-1.5">
                  รหัสผู้แนะนำสมาชิก (ถ้ามี)
                </label>
                <input
                  type="text"
                  value={contractRefCode}
                  onChange={(e) => setContractRefCode(e.target.value.toUpperCase())}
                  placeholder="VELAXXXX"
                  className="w-full px-4 py-3 text-sm font-mono border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>

            <div>
              <label className="text-sm font-semibold text-slate-800 block mb-1.5">หมายเหตุสัญญา</label>
              <textarea
                rows={2}
                value={contractNotes}
                onChange={(e) => setContractNotes(e.target.value)}
                placeholder="เช่น แถมฟิล์มกระจก+เคส, ลูกค้ารับเครื่องหน้าร้าน"
                className="w-full px-4 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          {/* Live Blue Calculation Summary Card */}
          <div className="lg:col-span-5 bg-white border-2 border-blue-200 rounded-2xl p-6 space-y-5 sticky top-24">
            <div className="flex items-center gap-2 text-blue-700 font-bold text-base">
              <Calculator className="w-5 h-5" />
              <span>สรุปผลการคำนวณค่างวดอัตโนมัติ</span>
            </div>

            <div className="rounded-2xl bg-blue-600 text-white p-5 text-center space-y-1">
              <div className="text-xs font-medium text-blue-100">ค่างวดที่ต้องชำระต่อเดือน</div>
              <div className="text-4xl font-extrabold tabular-nums">
                {formatThb(liveQuote.monthlyPayment)}
              </div>
              <div className="text-xs text-blue-100 tabular-nums">
                ผ่อนชำระจำนวน {liveQuote.totalInstallments} งวด
              </div>
            </div>

            <div className="space-y-3 text-sm tabular-nums">
              <div className="flex justify-between py-2 border-b border-slate-100">
                <span className="text-slate-600">ราคาเครื่องเต็ม</span>
                <span className="font-bold text-slate-900">{formatThb(liveQuote.phonePrice)}</span>
              </div>
              <div className="flex justify-between py-2 border-b border-slate-100">
                <span className="text-slate-600">หักเงินดาวน์รับวันนี้</span>
                <span className="font-bold text-emerald-700">- {formatThb(liveQuote.downPayment)}</span>
              </div>
              <div className="flex justify-between py-2 border-b border-slate-100">
                <span className="text-slate-600">ยอดจัดผ่อน (เงินต้น)</span>
                <span className="font-bold text-slate-900">{formatThb(liveQuote.financedAmount)}</span>
              </div>
              <div className="flex justify-between py-2 border-b border-slate-100">
                <span className="text-slate-600">
                  ดอกเบี้ยรวม ({liveQuote.interestRatePercent}% × {liveQuote.totalInstallments} เดือน)
                </span>
                <span className="font-bold text-slate-900">{formatThb(liveQuote.totalInterest)}</span>
              </div>
              <div className="flex justify-between py-2 border-b border-slate-100 text-base">
                <span className="font-bold text-slate-900">ยอดที่ต้องผ่อนชำระรวมทั้งหมด</span>
                <span className="font-extrabold text-blue-700">{formatThb(liveQuote.totalPayable)}</span>
              </div>
              <div className="flex justify-between py-1 text-xs text-slate-600">
                <span>วันครบกำหนดงวดแรก</span>
                <span className="font-semibold text-slate-900">
                  {formatThaiDate(addMonthsToDateString(startDate, 1))}
                </span>
              </div>
            </div>

            <button
              type="submit"
              disabled={savingContract}
              className="w-full py-4 px-5 text-base font-bold text-white bg-blue-600 rounded-xl hover:bg-blue-700 disabled:opacity-50 transition-colors shadow-sm"
            >
              {savingContract ? 'กำลังบันทึกสัญญา...' : 'ยืนยันและบันทึกสัญญาผ่อนใหม่'}
            </button>
          </div>
        </form>
      )}

      {/* ================================================================
          TAB 3: PAYMENT TRACKING TABLE & MINI RECEIPT
         ================================================================ */}
      {activeTab === 'payments' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-blue-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={paymentSearch}
                onChange={(e) => setPaymentSearch(e.target.value)}
                placeholder="ค้นหาชื่อลูกค้า, เบอร์โทร, รุ่นมือถือ, IMEI, เลขสัญญา..."
                className="w-full pl-10 pr-4 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-blue-600"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  ['all', 'ทั้งหมด'],
                  ['normal', 'ปกติ'],
                  ['due_soon', 'ใกล้ครบกำหนด / วันนี้'],
                  ['overdue', 'เกินกำหนดชำระ'],
                  ['completed', 'ปิดสัญญาแล้ว'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setDueFilter(key)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
                    dueFilter === key
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-blue-50 hover:text-blue-700'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            {filteredContracts.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <div className="text-sm text-slate-500">ไม่พบสัญญาผ่อนชำระในหมวดนี้</div>
                <button
                  type="button"
                  onClick={() => setActiveTab('new_contract')}
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-bold text-white bg-blue-600 rounded-xl hover:bg-blue-700"
                >
                  <FilePlus2 className="w-4 h-4" />
                  <span>ทำสัญญาผ่อนใหม่</span>
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-blue-50/70 text-xs font-bold text-slate-700 border-b border-slate-200">
                    <tr>
                      <th className="py-3.5 px-4">ลูกค้า / เลขสัญญา</th>
                      <th className="py-3.5 px-4">รุ่นมือถือ / IMEI</th>
                      <th className="py-3.5 px-4 text-right">ค่างวด/เดือน</th>
                      <th className="py-3.5 px-4 text-center">งวดที่จ่าย</th>
                      <th className="py-3.5 px-4 text-right">คงเหลือ</th>
                      <th className="py-3.5 px-4">ครบกำหนด / สถานะ</th>
                      <th className="py-3.5 px-4 text-right">ดำเนินการ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredContracts.map((c) => {
                      const { dueStatus, daysDiff } = computeContractDueStatus(c, todayStr);
                      const meta = DUE_STATUS_META[dueStatus];
                      return (
                        <tr key={c.id} className="hover:bg-blue-50/30">
                          <td className="py-4 px-4">
                            <div className="font-bold text-slate-900">{c.customerName}</div>
                            <div className="text-xs font-mono text-slate-600">{c.customerPhone}</div>
                            <div className="text-[11px] font-mono text-blue-700">{c.contractNumber}</div>
                          </td>
                          <td className="py-4 px-4">
                            <div className="font-semibold text-slate-900">
                              {c.phoneModel} {c.storage || ''}
                            </div>
                            <div className="text-xs font-mono text-slate-500">IMEI: {c.imei}</div>
                          </td>
                          <td className="py-4 px-4 text-right font-bold text-slate-900 tabular-nums">
                            {formatThb(c.monthlyPayment)}
                          </td>
                          <td className="py-4 px-4 text-center font-mono font-bold text-blue-700 tabular-nums">
                            {c.paidInstallments}/{c.totalInstallments}
                          </td>
                          <td className="py-4 px-4 text-right font-bold text-slate-900 tabular-nums">
                            {formatThb(c.remainingBalance)}
                          </td>
                          <td className="py-4 px-4">
                            <span
                              className={`inline-block px-2.5 py-1 rounded-lg border text-xs font-bold whitespace-nowrap ${meta.className}`}
                            >
                              {meta.label}
                              {dueStatus === 'overdue' ? ` (${Math.abs(daysDiff)} วัน)` : ''}
                            </span>
                            {dueStatus !== 'completed' && (
                              <div className="text-xs text-slate-500 mt-1">
                                {formatThaiDate(c.nextDueDate)}
                              </div>
                            )}
                          </td>
                          <td className="py-4 px-4 text-right whitespace-nowrap space-x-2">
                            {dueStatus !== 'completed' && (
                              <button
                                type="button"
                                onClick={() => openPaymentModal(c)}
                                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold text-white bg-blue-600 rounded-xl hover:bg-blue-700 shadow-xs"
                              >
                                <Banknote className="w-4 h-4" />
                                <span>รับชำระเงิน</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleOpenHistory(c)}
                              className="inline-flex items-center gap-1 px-3 py-2.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-xl hover:bg-blue-100"
                            >
                              <Receipt className="w-3.5 h-3.5" />
                              <span>ใบเสร็จ</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================
          TAB 4: IMPORT FROM FACEBOOK POST (OFFLINE REGEX) & INVENTORY CRUD
         ================================================================ */}
      {activeTab === 'fb_import' && (
        <div className="space-y-6">
          {/* Step 1: Paste FB Post + Offline Regex Parse Button */}
          <div className="bg-white border-2 border-blue-200 rounded-2xl p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  นำเข้าสินค้าจากโพสต์ Facebook (แยกข้อความอัตโนมัติแบบออฟไลน์)
                </h3>
                <p className="text-xs text-slate-600">
                  วางข้อความที่ก๊อปปี้มาจากหน้าเพจ Facebook แล้วกดปุ่ม ระบบจะใช้ JavaScript Regex ดึงชื่อรุ่น ความจุ สี ราคาเต็ม ยอดดาวน์ และตารางผ่อน (เช่น 3340*12เดือน) ทันทีโดยไม่ต้องเรียก API
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFbRawText(SAMPLE_FB_POST)}
                className="px-3.5 py-2 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-xl hover:bg-blue-100 whitespace-nowrap self-start"
              >
                วางข้อความตัวอย่างทดสอบ
              </button>
            </div>

            <textarea
              rows={5}
              value={fbRawText}
              onChange={(e) => setFbRawText(e.target.value)}
              placeholder="วางข้อความโพสต์ขายมือถือจากเพจ Facebook ที่นี่ เช่น iPhone 16 Pro Max 256GB สีดำ ราคาเต็ม 44,900 ดาวน์เริ่มต้น 4,900 ผ่อน 3340*12เดือน..."
              className="w-full p-4 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={handleParseFacebookPostOffline}
                className="inline-flex items-center justify-center gap-2 px-6 py-3.5 text-sm font-bold text-white bg-blue-600 rounded-xl hover:bg-blue-700 transition-colors shadow-xs"
              >
                <Sparkles className="w-4 h-4" />
                <span>วิเคราะห์ข้อมูลด้วย AI (ดึงข้อมูลทันทีแบบออฟไลน์)</span>
              </button>

              {parseSummary && (
                <div className="text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 px-3.5 py-2 rounded-xl">
                  {parseSummary}
                </div>
              )}
            </div>
          </div>

          {/* Step 2: Inspect, Add Image (3 methods), Edit & Save to Inventory */}
          <form onSubmit={handleSaveInventory} className="bg-white border border-slate-200 rounded-2xl p-6 space-y-6">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  {editingPhoneId ? 'แก้ไขข้อมูลสินค้าในคลัง' : 'ตรวจสอบข้อมูลสินค้าและบันทึกลงคลังของร้าน'}
                </h3>
                <p className="text-xs text-slate-500">
                  รองรับการใส่รูปภาพสินค้า 3 วิธี (วาง Ctrl+V / อัปโหลดไฟล์ / วางลิงก์ URL) พร้อมตัวอย่างทันที
                </p>
              </div>
              {editingPhoneId && (
                <button
                  type="button"
                  onClick={resetInventoryForm}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 rounded-xl hover:bg-slate-200"
                >
                  ยกเลิกการแก้ไข
                </button>
              )}
            </div>

            {/* 3-Method Multi-Image Uploader */}
            <PhoneImageUploader values={invImageUrls} onChange={setInvImageUrls} />

            {/* Core Phone Fields */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="sm:col-span-2">
                <label className="text-sm font-semibold text-slate-800 block mb-1.5">ชื่อรุ่นมือถือ *</label>
                <input
                  type="text"
                  required
                  value={invModel}
                  onChange={(e) => setInvModel(e.target.value)}
                  placeholder="เช่น iPhone 16 Pro Max"
                  className="w-full px-4 py-3 text-sm font-semibold border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
                />
              </div>
              <div>
                <label className="text-sm font-semibold text-slate-800 block mb-1.5">ยี่ห้อ</label>
                <input
                  type="text"
                  value={invBrand}
                  onChange={(e) => setInvBrand(e.target.value)}
                  placeholder="Apple / Samsung"
                  className="w-full px-4 py-3 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
                />
              </div>
              <div>
                <label className="text-sm font-semibold text-slate-800 block mb-1.5">สภาพเครื่อง</label>
                <select
                  value={invCondition}
                  onChange={(e) => setInvCondition(e.target.value as PhoneCondition)}
                  className="w-full px-4 py-3 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:border-blue-600"
                >
                  <option value="new">มือหนึ่งศูนย์ไทย</option>
                  <option value="like_new">สภาพนางฟ้า</option>
                  <option value="secondhand">มือสองคัดเกรด</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
              <div>
                <label className="text-sm font-semibold text-slate-800 block mb-1.5">ความจุ</label>
                <input
                  type="text"
                  value={invStorage}
                  onChange={(e) => setInvStorage(e.target.value)}
                  placeholder="256GB"
                  className="w-full px-4 py-3 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
                />
              </div>
              <div>
                <label className="text-sm font-semibold text-slate-800 block mb-1.5">สี</label>
                <input
                  type="text"
                  value={invColor}
                  onChange={(e) => setInvColor(e.target.value)}
                  placeholder="Desert Titanium"
                  className="w-full px-4 py-3 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
                />
              </div>
              <div>
                <label className="text-sm font-semibold text-slate-800 block mb-1.5">ราคาเต็ม (บาท) *</label>
                <input
                  type="number"
                  required
                  min={1}
                  value={invFullPrice || ''}
                  onChange={(e) => setInvFullPrice(Math.max(0, Number(e.target.value) || 0))}
                  placeholder="44900"
                  className="w-full px-4 py-3 text-sm font-bold border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600 tabular-nums"
                />
              </div>
              <div>
                <label className="text-sm font-semibold text-slate-800 block mb-1.5">ยอดดาวน์เริ่มต้น</label>
                <input
                  type="number"
                  min={0}
                  value={invDownPayment || ''}
                  onChange={(e) => setInvDownPayment(Math.max(0, Number(e.target.value) || 0))}
                  placeholder="4900"
                  className="w-full px-4 py-3 text-sm font-bold border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600 tabular-nums"
                />
              </div>
              <div>
                <label className="text-sm font-semibold text-slate-800 block mb-1.5">สต็อก / ดอกเบี้ย%</label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    min={0}
                    value={invStock}
                    onChange={(e) => setInvStock(Math.max(0, Number(e.target.value) || 0))}
                    title="จำนวนเครื่องในสต็อก"
                    className="w-full px-3 py-3 text-sm font-bold border border-slate-300 rounded-xl tabular-nums"
                  />
                  <input
                    type="number"
                    step="0.05"
                    min={0}
                    max={100}
                    value={invInterestRate}
                    onChange={(e) => setInvInterestRate(Math.max(0, Number(e.target.value) || 0))}
                    title="อัตราดอกเบี้ย % ต่อเดือน"
                    className="w-full px-3 py-3 text-sm font-bold border border-slate-300 rounded-xl tabular-nums"
                  />
                </div>
              </div>
            </div>

            {/* Editable Installment Plans Table (parsed from 3340*12เดือน etc.) */}
            <div className="rounded-xl bg-blue-50/50 border border-blue-200 p-4 space-y-3">
              <div className="text-sm font-bold text-blue-950">
                ตารางผ่อนที่ดึงจากโพสต์ / กำหนดเอง (แสดงบนการ์ดสินค้าหน้าร้าน)
              </div>
              {invPlans.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {invPlans.map((pl) => (
                    <div
                      key={pl.months}
                      className="inline-flex items-center gap-2 bg-white border border-blue-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 tabular-nums"
                    >
                      <span>
                        {pl.months} เดือน × {formatThb(pl.monthlyPayment)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setInvPlans((prev) => prev.filter((item) => item.months !== pl.months))}
                        className="text-red-500 hover:text-red-700"
                        aria-label="ลบแผนผ่อน"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={newPlanMonths}
                  onChange={(e) => setNewPlanMonths(Number(e.target.value) || 12)}
                  placeholder="จำนวนเดือน"
                  className="w-28 px-3 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg tabular-nums"
                />
                <span className="text-xs text-slate-600">เดือน · งวดละ</span>
                <input
                  type="number"
                  min={1}
                  value={newPlanAmount || ''}
                  onChange={(e) => setNewPlanAmount(Number(e.target.value) || 0)}
                  placeholder="ค่างวด (บาท)"
                  className="w-36 px-3 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg tabular-nums"
                />
                <button
                  type="button"
                  onClick={handleAddManualPlan}
                  className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-bold text-blue-700 bg-white border border-blue-300 rounded-lg hover:bg-blue-100"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>เพิ่มแผนผ่อน</span>
                </button>
              </div>
            </div>

            <div>
              <label className="text-sm font-semibold text-slate-800 block mb-1.5">รายละเอียดสินค้า</label>
              <textarea
                rows={3}
                value={invDescription}
                onChange={(e) => setInvDescription(e.target.value)}
                placeholder="รายละเอียดประกัน ของแถม หรือเงื่อนไขการรับเครื่อง..."
                className="w-full px-4 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-100">
              <label className="inline-flex items-center gap-2.5 text-sm font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={invActive}
                  onChange={(e) => setInvActive(e.target.checked)}
                  className="w-4 h-4 accent-blue-600 rounded"
                />
                <span>แสดงสินค้านี้บนหน้าร้านออนไลน์ทันที</span>
              </label>

              <button
                type="submit"
                disabled={savingInventory}
                className="px-7 py-3.5 text-base font-bold text-white bg-blue-600 rounded-xl hover:bg-blue-700 disabled:opacity-50 transition-colors shadow-xs"
              >
                {savingInventory
                  ? 'กำลังบันทึก...'
                  : editingPhoneId
                  ? 'บันทึกการแก้ไขสินค้า'
                  : 'บันทึกลงคลังสินค้าของร้าน'}
              </button>
            </div>
          </form>

          {/* Step 3: Store Phone Inventory List */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-6 py-4 bg-blue-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">คลังสินค้ามือถือของร้าน ({phones.length} รุ่น)</h3>
                <p className="text-xs text-slate-600">
                  กดปุ่ม "แก้ไข" เพื่อปรับราคา เปลี่ยนรูปภาพ (วาง Ctrl+V / อัปโหลด / URL) หรือเปิด-ปิดการแสดงหน้าร้าน
                </p>
              </div>
              {phones.length === 0 && (
                <button
                  type="button"
                  disabled={seedingPhones}
                  onClick={handleSeedStarters}
                  className="px-4 py-2.5 text-sm font-bold text-white bg-blue-600 rounded-xl hover:bg-blue-700 disabled:opacity-50"
                >
                  {seedingPhones ? 'กำลังเพิ่ม...' : '+ เพิ่มมือถือตัวอย่าง 3 รุ่นลงคลัง'}
                </button>
              )}
            </div>

            {phones.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                ยังไม่มีสินค้าในคลัง · วางข้อความจากโพสต์ Facebook ด้านบน หรือกดปุ่มเพิ่มมือถือตัวอย่าง 3 รุ่น
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {phones.map((p) => {
                  const plans = decodeInstallmentPlans(p.installmentPlans);
                  const gallery = getPhoneGallery(p);
                  return (
                    <div
                      key={p.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50/70"
                    >
                      <div className="flex items-center gap-4 min-w-0">
                        <div className="relative w-16 h-16 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden shrink-0">
                          {gallery[0] ? (
                            <img
                              src={gallery[0]}
                              alt={p.model}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-contain p-1"
                            />
                          ) : (
                            <Smartphone className="w-6 h-6 text-blue-300" />
                          )}
                          {gallery.length > 1 && (
                            <span className="absolute bottom-0.5 right-0.5 px-1.5 py-0.5 rounded bg-blue-600/90 text-white text-[10px] font-bold tabular-nums">
                              {gallery.length} รูป
                            </span>
                          )}
                        </div>
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-slate-900 truncate">
                              {p.model} ({p.storage})
                            </span>
                            <span
                              className={`text-[11px] font-bold px-2 py-0.5 rounded ${
                                p.active
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-slate-100 text-slate-500'
                              }`}
                            >
                              {p.active ? 'แสดงหน้าร้าน' : 'ซ่อนอยู่'}
                            </span>
                          </div>
                          <div className="text-xs text-slate-600 tabular-nums">
                            สี {p.color} · ราคาเต็ม <span className="font-bold">{formatThb(p.fullPrice)}</span> ·
                            ดาวน์เริ่ม <span className="font-bold text-blue-700">{formatThb(p.startingDownPayment)}</span> ·
                            สต็อก {p.stock}
                          </div>
                          {plans.length > 0 && (
                            <div className="text-[11px] text-slate-500 tabular-nums">
                              แผนผ่อน: {plans.map((pl) => `${pl.months}ด.×${formatThb(pl.monthlyPayment)}`).join(' · ')}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleLoadPhoneForEdit(p)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-blue-700 bg-blue-50 border border-blue-200 rounded-xl hover:bg-blue-100"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>แก้ไข / รูปภาพ</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => togglePhoneInventoryActive(p)}
                          className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 rounded-xl hover:bg-slate-200"
                        >
                          {p.active ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          <span>{p.active ? 'ซ่อน' : 'เปิดแสดง'}</span>
                        </button>
                        {confirmDeleteId === p.id ? (
                          <button
                            type="button"
                            onClick={async () => {
                              await deletePhoneInventoryItem(p.id);
                              setConfirmDeleteId(null);
                              setBannerMsg(`ลบ "${p.model}" ออกจากคลังแล้ว`);
                            }}
                            className="px-3 py-2 text-xs font-bold text-white bg-red-600 rounded-xl hover:bg-red-700"
                          >
                            ยืนยันลบ
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(p.id)}
                            className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-red-600 bg-red-50 rounded-xl hover:bg-red-100"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>ลบ</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================
          MODAL: RECEIVE INSTALLMENT PAYMENT
         ================================================================ */}
      {payModalContract && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 bg-blue-600 text-white flex items-center justify-between">
              <div>
                <div className="text-xs text-blue-100">รับชำระค่างวดและตัดยอด</div>
                <h3 className="text-lg font-bold">{payModalContract.customerName}</h3>
              </div>
              <button
                type="button"
                onClick={() => setPayModalContract(null)}
                className="p-2 rounded-lg hover:bg-blue-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmReceivePayment} className="p-6 space-y-4">
              <div className="rounded-xl bg-blue-50 border border-blue-100 p-4 text-xs space-y-1 tabular-nums">
                <div className="flex justify-between">
                  <span className="text-slate-600">เลขสัญญา</span>
                  <span className="font-mono font-bold text-blue-700">{payModalContract.contractNumber}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">รุ่นเครื่อง</span>
                  <span className="font-bold text-slate-900">{payModalContract.phoneModel}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">ชำระงวดที่</span>
                  <span className="font-bold text-slate-900">
                    {payModalContract.paidInstallments + 1} / {payModalContract.totalInstallments}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">ยอดคงเหลือก่อนตัด</span>
                  <span className="font-bold text-slate-900">
                    {formatThb(payModalContract.remainingBalance)}
                  </span>
                </div>
              </div>

              <div>
                <label className="text-sm font-semibold text-slate-800 block mb-1.5">
                  จำนวนเงินที่รับชำระ (บาท)
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  max={payModalContract.remainingBalance}
                  value={payAmount}
                  onChange={(e) => setPayAmount(Math.max(1, Number(e.target.value) || 0))}
                  className="w-full px-4 py-3 text-xl font-extrabold text-blue-700 border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600 tabular-nums"
                />
              </div>

              <div>
                <label className="text-sm font-semibold text-slate-800 block mb-1.5">ช่องทางรับชำระ</label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      ['promptpay', 'PromptPay'],
                      ['bank_transfer', 'โอนธนาคาร'],
                      ['cash', 'เงินสด'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setPayMethod(key)}
                      className={`py-2.5 px-2 rounded-xl text-xs font-bold border transition-colors ${
                        payMethod === key
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-blue-400'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-sm font-semibold text-slate-800 block mb-1.5">หมายเหตุ (ไม่บังคับ)</label>
                <input
                  type="text"
                  value={payNote}
                  onChange={(e) => setPayNote(e.target.value)}
                  placeholder="เช่น โอนเข้าบัญชี กสิกรไทย 14:20 น."
                  className="w-full px-4 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
                />
              </div>

              <button
                type="submit"
                disabled={recordingPay}
                className="w-full py-3.5 text-base font-bold text-white bg-blue-600 rounded-xl hover:bg-blue-700 disabled:opacity-50"
              >
                {recordingPay ? 'กำลังตัดยอดและออกใบเสร็จ...' : 'ยืนยันรับชำระเงิน & ออกใบเสร็จย่อ'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================
          MODAL: MINI RECEIPT (ใบเสร็จสรุปยอดแบบย่อ)
         ================================================================ */}
      {receiptModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 bg-blue-700 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-emerald-300" />
                <h3 className="text-base font-bold">ใบเสร็จสรุปยอดแบบย่อ</h3>
              </div>
              <button
                type="button"
                onClick={() => setReceiptModal(null)}
                className="p-1.5 rounded-lg hover:bg-blue-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="rounded-xl border-2 border-dashed border-blue-200 bg-blue-50/30 p-5 space-y-2.5 text-sm tabular-nums">
                <div className="text-center pb-3 border-b border-dashed border-blue-200 flex flex-col items-center gap-1.5">
                  <img
                    src="/assets/aistudio/FB_IMG_1772330012220_393fbc48.png"
                    alt="noinashop Logo"
                    className="w-12 h-12 rounded-full object-contain bg-white border border-blue-100"
                  />
                  <div className="font-extrabold text-blue-800 text-base">noinashop</div>
                  <div className="text-xs font-mono text-slate-500">
                    ใบเสร็จเลขที่ {receiptModal.payment.receiptNumber}
                  </div>
                </div>

                <div className="flex justify-between text-xs">
                  <span className="text-slate-500">เลขที่สัญญา</span>
                  <span className="font-mono font-bold text-slate-900">
                    {receiptModal.contract.contractNumber}
                  </span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-slate-500">ลูกค้า</span>
                  <span className="font-bold text-slate-900">{receiptModal.contract.customerName}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-slate-500">รุ่นมือถือ</span>
                  <span className="font-semibold text-slate-900">{receiptModal.contract.phoneModel}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-slate-500">IMEI</span>
                  <span className="font-mono text-slate-700">{receiptModal.contract.imei}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-slate-500">งวดที่ชำระ</span>
                  <span className="font-bold text-blue-700">
                    งวดที่ {receiptModal.payment.installmentNumber} / {receiptModal.contract.totalInstallments}
                  </span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-slate-500">ช่องทาง</span>
                  <span className="font-semibold text-slate-900">
                    {PAYMENT_METHOD_LABEL[receiptModal.payment.paymentMethod]}
                  </span>
                </div>

                <div className="pt-3 mt-2 border-t border-dashed border-blue-200 flex justify-between items-center">
                  <span className="font-bold text-slate-800">ยอดชำระครั้งนี้</span>
                  <span className="text-2xl font-extrabold text-blue-700">
                    {formatThb(receiptModal.payment.amountPaid)}
                  </span>
                </div>

                <div className="flex justify-between text-xs pt-1">
                  <span className="text-slate-600">ยอดค้างชำระคงเหลือ</span>
                  <span className="font-bold text-slate-900">
                    {formatThb(receiptModal.payment.remainingAfter)}
                  </span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-slate-600">
                    {receiptModal.payment.remainingAfter > 0 ? 'กำหนดงวดถัดไป' : 'สถานะสัญญา'}
                  </span>
                  <span className="font-bold text-emerald-700">
                    {receiptModal.payment.remainingAfter > 0
                      ? formatThaiDate(receiptModal.contract.nextDueDate)
                      : 'ปิดสัญญาครบถ้วนแล้ว'}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleCopyReceipt}
                  className="inline-flex items-center justify-center gap-1.5 py-3 px-4 text-sm font-bold text-white bg-blue-600 rounded-xl hover:bg-blue-700"
                >
                  {copiedReceipt ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  <span>{copiedReceipt ? 'คัดลอกแล้ว' : 'คัดลอกส่งแชท'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center justify-center gap-1.5 py-3 px-4 text-sm font-bold text-blue-700 bg-blue-50 border border-blue-200 rounded-xl hover:bg-blue-100"
                >
                  <Printer className="w-4 h-4" />
                  <span>พิมพ์ใบเสร็จ</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================
          MODAL: PAYMENT RECEIPT HISTORY
         ================================================================ */}
      {historyModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden max-h-[85vh] flex flex-col">
            <div className="px-6 py-4 bg-blue-600 text-white flex items-center justify-between">
              <div>
                <div className="text-xs text-blue-100">ประวัติการรับชำระเงิน</div>
                <h3 className="text-base font-bold">
                  {historyModal.contract.customerName} ({historyModal.contract.contractNumber})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setHistoryModal(null)}
                className="p-1.5 rounded-lg hover:bg-blue-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto divide-y divide-slate-100">
              {historyModal.loading ? (
                <div className="py-8 text-center text-sm text-slate-500">กำลังโหลดประวัติใบเสร็จ...</div>
              ) : historyModal.payments.length === 0 ? (
                <div className="py-8 text-center text-sm text-slate-500">ยังไม่มีประวัติการชำระเงินสำหรับสัญญานี้</div>
              ) : (
                historyModal.payments.map((pay) => (
                  <div key={pay.id} className="py-3.5 flex items-center justify-between gap-3">
                    <div className="space-y-0.5 text-xs">
                      <div className="font-bold text-slate-900">
                        งวดที่ {pay.installmentNumber} · <span className="font-mono text-blue-700">{pay.receiptNumber}</span>
                      </div>
                      <div className="text-slate-600 tabular-nums">
                        ชำระ {formatThb(pay.amountPaid)} ({PAYMENT_METHOD_LABEL[pay.paymentMethod]}) · คงเหลือ{' '}
                        {formatThb(pay.remainingAfter)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const ctr = historyModal.contract;
                        setHistoryModal(null);
                        setReceiptModal({ contract: ctr, payment: pay });
                      }}
                      className="px-3 py-1.5 text-xs font-bold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 shrink-0"
                    >
                      ดูใบเสร็จย่อ
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
