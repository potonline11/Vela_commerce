import React, { useMemo, useState } from 'react';
import {
  Calculator,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Link2,
  Phone,
  Search,
  Share2,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  InstallmentBookingRecord,
  InstallmentContractRecord,
  MemberProfile,
  PhoneInventoryItem,
} from '../types';
import {
  calculateInstallmentQuote,
  computeContractDueStatus,
  decodeInstallmentPlans,
  formatThaiDate,
  formatThb,
  getPhoneGallery,
} from '../utils/phoneInstallmentUtils';
import { submitInstallmentBooking } from '../services/phoneInstallmentService';

interface PhoneStorefrontViewProps {
  user: User | null;
  profile: MemberProfile | null;
  capturedRefCode: string;
  phones: PhoneInventoryItem[];
  myBookings: InstallmentBookingRecord[];
  myContracts: InstallmentContractRecord[];
  isAdmin: boolean;
  onOpenAuthModal: (mode?: 'login' | 'register') => void;
  onOpenAdminInstallments?: () => void;
}

const CONDITION_LABEL: Record<PhoneInventoryItem['condition'], string> = {
  new: 'มือหนึ่งศูนย์ไทย',
  like_new: 'สภาพนางฟ้า',
  secondhand: 'มือสองคัดเกรด',
};

const BOOKING_STATUS_LABEL: Record<
  InstallmentBookingRecord['status'],
  { label: string; className: string }
> = {
  pending: { label: 'รอแอดมินอนุมัติ', className: 'text-amber-700 bg-amber-50 border-amber-200' },
  approved: { label: 'อนุมัติแล้ว · รอทำสัญญา', className: 'text-blue-700 bg-blue-50 border-blue-200' },
  converted: { label: 'เปิดสัญญาผ่อนแล้ว', className: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
  rejected: { label: 'ยกเลิก / ไม่ผ่านเงื่อนไข', className: 'text-slate-600 bg-slate-100 border-slate-200' },
};

const QUICK_MONTHS = [6, 9, 12, 18, 24];

export function PhoneStorefrontView({
  user,
  profile,
  capturedRefCode,
  phones,
  myBookings,
  myContracts,
  isAdmin,
  onOpenAuthModal,
  onOpenAdminInstallments,
}: PhoneStorefrontViewProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedBrand, setSelectedBrand] = useState('ALL');
  const [copiedRef, setCopiedRef] = useState(false);

  // Calculator Modal State
  const [calcPhone, setCalcPhone] = useState<PhoneInventoryItem | null>(null);
  const [calcDown, setCalcDown] = useState<number>(3000);
  const [calcMonths, setCalcMonths] = useState<number>(12);
  const [calcCustomMonthly, setCalcCustomMonthly] = useState<number | null>(null);

  // Booking Modal State
  const [bookingPhone, setBookingPhone] = useState<PhoneInventoryItem | null>(null);
  const [bookName, setBookName] = useState('');
  const [bookTel, setBookTel] = useState('');
  const [bookDown, setBookDown] = useState<number>(3000);
  const [bookMonths, setBookMonths] = useState<number>(12);
  const [bookMonthlyOverride, setBookMonthlyOverride] = useState<number | null>(null);
  const [bookRefCode, setBookRefCode] = useState('');
  const [bookNote, setBookNote] = useState('');
  const [submittingBooking, setSubmittingBooking] = useState(false);
  const [bookingError, setBookingError] = useState('');
  const [bookingSuccessId, setBookingSuccessId] = useState('');
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [cardPhotoIndex, setCardPhotoIndex] = useState<Record<string, number>>({});
  const [lightboxState, setLightboxState] = useState<{
    title: string;
    images: string[];
    index: number;
  } | null>(null);

  const activePhones = useMemo(() => phones.filter((p) => p.active), [phones]);

  const brands = useMemo(() => {
    const unique = Array.from(new Set(activePhones.map((p) => p.brand).filter(Boolean)));
    return ['ALL', ...unique];
  }, [activePhones]);

  const filteredPhones = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return activePhones.filter((p) => {
      if (selectedBrand !== 'ALL' && p.brand !== selectedBrand) return false;
      if (!q) return true;
      return (
        p.model.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.storage.toLowerCase().includes(q) ||
        p.color.toLowerCase().includes(q)
      );
    });
  }, [activePhones, selectedBrand, searchTerm]);

  const referralShareLink = profile
    ? `${window.location.origin}/?ref=${encodeURIComponent(profile.referralCode)}`
    : '';

  const handleCopyRefLink = async () => {
    if (!referralShareLink) return;
    try {
      await navigator.clipboard.writeText(referralShareLink);
      setCopiedRef(true);
      setTimeout(() => setCopiedRef(false), 2200);
    } catch {
      // Ignore clipboard failure
    }
  };

  const openCalculator = (phone: PhoneInventoryItem) => {
    const plans = decodeInstallmentPlans(phone.installmentPlans);
    setCalcPhone(phone);
    setCalcDown(phone.startingDownPayment);
    if (plans.length > 0) {
      const preferred = plans.find((p) => p.months === 12) || plans[0];
      setCalcMonths(preferred.months);
      setCalcCustomMonthly(preferred.monthlyPayment);
    } else {
      setCalcMonths(12);
      setCalcCustomMonthly(null);
    }
  };

  const openBookingModal = (
    phone: PhoneInventoryItem,
    presetDown?: number,
    presetMonths?: number,
    presetMonthly?: number | null
  ) => {
    const plans = decodeInstallmentPlans(phone.installmentPlans);
    const defaultPlan = plans.find((p) => p.months === 12) || plans[0];
    setBookingPhone(phone);
    setBookName(profile?.displayName || user?.displayName || '');
    setBookTel('');
    setBookDown(typeof presetDown === 'number' ? presetDown : phone.startingDownPayment);
    setBookMonths(
      typeof presetMonths === 'number' ? presetMonths : defaultPlan ? defaultPlan.months : 12
    );
    setBookMonthlyOverride(
      presetMonthly !== undefined ? presetMonthly : defaultPlan ? defaultPlan.monthlyPayment : null
    );
    setBookRefCode(capturedRefCode || '');
    setBookNote('');
    setBookingError('');
    setBookingSuccessId('');
  };

  const calcQuote = useMemo(() => {
    if (!calcPhone) return null;
    const base = calculateInstallmentQuote(
      calcPhone.fullPrice,
      calcDown,
      calcPhone.defaultInterestRate,
      calcMonths
    );
    if (calcCustomMonthly && calcDown === calcPhone.startingDownPayment) {
      return {
        ...base,
        monthlyPayment: calcCustomMonthly,
        totalPayable: calcCustomMonthly * calcMonths,
      };
    }
    return base;
  }, [calcPhone, calcDown, calcMonths, calcCustomMonthly]);

  const bookingQuote = useMemo(() => {
    if (!bookingPhone) return null;
    const base = calculateInstallmentQuote(
      bookingPhone.fullPrice,
      bookDown,
      bookingPhone.defaultInterestRate,
      bookMonths
    );
    if (bookMonthlyOverride && bookDown === bookingPhone.startingDownPayment) {
      return {
        ...base,
        monthlyPayment: bookMonthlyOverride,
      };
    }
    return base;
  }, [bookingPhone, bookDown, bookMonths, bookMonthlyOverride]);

  const handleSubmitBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookingPhone || !bookingQuote) return;
    if (!user) {
      onOpenAuthModal('register');
      return;
    }
    if (bookName.trim().length < 2) {
      setBookingError('กรุณากรอกชื่อ-นามสกุลผู้จอง');
      return;
    }
    if (bookTel.trim().length < 8) {
      setBookingError('กรุณากรอกเบอร์โทรศัพท์ที่ติดต่อได้');
      return;
    }

    setSubmittingBooking(true);
    setBookingError('');
    try {
      const id = await submitInstallmentBooking({
        user,
        phone: bookingPhone,
        desiredDownPayment: bookDown,
        desiredMonths: bookMonths,
        estimatedMonthly: bookingQuote.monthlyPayment,
        customerName: bookName.trim(),
        customerPhone: bookTel.trim(),
        referralCode: bookRefCode.trim() || undefined,
        note: bookNote.trim() || undefined,
      });
      setBookingSuccessId(id);
    } catch (err) {
      setBookingError(err instanceof Error ? err.message : 'ไม่สามารถส่งคำขอจองผ่อนได้');
    } finally {
      setSubmittingBooking(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Blue-and-White Hero Banner */}
      <section className="rounded-2xl bg-gradient-to-br from-blue-700 via-blue-600 to-blue-800 text-white p-6 sm:p-8 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-3 max-w-2xl">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-blue-100">
              <Smartphone className="w-4 h-4" />
              <span>หน้าร้านออนไลน์ · ระบบผ่อนมือถือเช็กค่างวดทันที</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight leading-tight">
              เลือกซื้อมือถือผ่อนสบาย วางดาวน์เริ่มต้นต่ำ รู้ยอดผ่อนต่อเดือนทันที
            </h1>
            <p className="text-sm sm:text-base text-blue-100 leading-relaxed">
              ดึงรายการเครื่องพร้อมส่งจากคลังสินค้าของร้านโดยตรง ทดลองคำนวณค่างวดและส่งคำขอจองผ่อนออนไลน์ได้ทันที พร้อมเชื่อมระบบสมาชิกและลิงก์แนะนำของร้าน
            </p>
          </div>

          {/* Member Affiliate Share Box or Quick Sign-in */}
          <div className="bg-white/10 backdrop-blur border border-white/20 rounded-xl p-4 sm:p-5 w-full lg:w-80 shrink-0 space-y-3">
            {profile ? (
              <>
                <div className="flex items-center justify-between text-xs text-blue-100">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <Share2 className="w-3.5 h-3.5" />
                    ลิงก์แนะนำสมาชิกของคุณ
                  </span>
                  <span className="font-mono font-bold text-white">{profile.referralCode}</span>
                </div>
                <div className="text-xs font-mono bg-blue-950/40 rounded-lg px-3 py-2 truncate text-blue-50">
                  {referralShareLink}
                </div>
                <button
                  type="button"
                  onClick={handleCopyRefLink}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-blue-700 bg-white rounded-xl hover:bg-blue-50 transition-colors"
                >
                  {copiedRef ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  <span>{copiedRef ? 'คัดลอกลิงก์แนะนำแล้ว' : 'คัดลอกลิงก์แนะนำเพื่อนผ่อนมือถือ'}</span>
                </button>
              </>
            ) : (
              <>
                <div className="text-sm font-semibold text-white">
                  เข้าสู่ระบบสมาชิกเพื่อจองผ่อน & รับลิงก์แนะนำ
                </div>
                <p className="text-xs text-blue-100">
                  {capturedRefCode
                    ? `ตรวจพบรหัสผู้แนะนำ ${capturedRefCode} พร้อมผูกบัญชีอัตโนมัติ`
                    : 'ติดตามสถานะคำขอจองผ่อนและยอดค่างวดของคุณได้ตลอด 24 ชม.'}
                </p>
                <button
                  type="button"
                  onClick={() => onOpenAuthModal('register')}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold text-blue-700 bg-white rounded-xl hover:bg-blue-50 transition-colors"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>เข้าสู่ระบบ / สมัครสมาชิก</span>
                </button>
              </>
            )}
          </div>
        </div>
      </section>

      {/* Search & Brand Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-blue-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="ค้นหารุ่นมือถือ เช่น iPhone 16, Samsung S25, 256GB..."
            className="w-full pl-10 pr-4 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1 md:pb-0">
          {brands.map((brand) => {
            const active = selectedBrand === brand;
            return (
              <button
                key={brand}
                type="button"
                onClick={() => setSelectedBrand(brand)}
                className={`px-4 py-2 rounded-xl text-sm font-semibold whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-blue-50 hover:text-blue-700'
                }`}
              >
                {brand === 'ALL' ? `ทั้งหมด (${activePhones.length})` : brand}
              </button>
            );
          })}
        </div>
      </div>

      {/* Product Catalog Grid */}
      {filteredPhones.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto">
            <Smartphone className="w-7 h-7" />
          </div>
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-slate-900">
              {activePhones.length === 0
                ? 'ยังไม่มีรายการมือถือในคลังสินค้าของร้าน'
                : 'ไม่พบรุ่นมือถือที่ตรงกับคำค้นหา'}
            </h2>
            <p className="text-sm text-slate-600 max-w-md mx-auto">
              {activePhones.length === 0
                ? 'แอดมินสามารถนำเข้าสินค้าจากโพสต์ Facebook หรือกดเพิ่มมือถือตัวอย่าง 3 รุ่นได้ในศูนย์ควบคุมร้านผ่อนมือถือ'
                : 'ลองล้างคำค้นหาหรือเลือกดูรุ่นทั้งหมดของทางร้าน'}
            </p>
          </div>
          {isAdmin && onOpenAdminInstallments && activePhones.length === 0 && (
            <button
              type="button"
              onClick={onOpenAdminInstallments}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-blue-600 rounded-xl hover:bg-blue-700 transition-colors"
            >
              <span>ไปที่คลังสินค้ามือถือ (Admin)</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredPhones.map((phone) => {
            const plans = decodeInstallmentPlans(phone.installmentPlans);
            const fallbackQuote = calculateInstallmentQuote(
              phone.fullPrice,
              phone.startingDownPayment,
              phone.defaultInterestRate,
              12
            );
            const lowestPlan =
              plans.length > 0
                ? plans.reduce((min, curr) =>
                    curr.monthlyPayment < min.monthlyPayment ? curr : min
                  )
                : { months: 12, monthlyPayment: fallbackQuote.monthlyPayment };

            const gallery = getPhoneGallery(phone);
            const activePhotoIdx = Math.min(cardPhotoIndex[phone.id] || 0, Math.max(0, gallery.length - 1));
            const currentPhoto = gallery[activePhotoIdx] || '';
            const imgKey = `${phone.id}_${activePhotoIdx}`;

            return (
              <article
                key={phone.id}
                className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col hover:border-blue-300 hover:shadow-md transition-all"
              >
                {/* Product Image Gallery */}
                <div className="bg-gradient-to-b from-blue-50/50 to-slate-50 border-b border-slate-100">
                  <div className="aspect-[4/3] relative flex items-center justify-center p-4 overflow-hidden">
                    {currentPhoto && !failedImages[imgKey] ? (
                      <button
                        type="button"
                        onClick={() =>
                          setLightboxState({
                            title: `${phone.model} (${phone.storage})`,
                            images: gallery,
                            index: activePhotoIdx,
                          })
                        }
                        className="w-full h-full flex items-center justify-center cursor-zoom-in"
                        title="คลิกเพื่อดูรูปขนาดใหญ่"
                      >
                        <img
                          src={currentPhoto}
                          alt={`${phone.model} ${phone.storage} รูปที่ ${activePhotoIdx + 1}`}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setFailedImages((prev) => ({ ...prev, [imgKey]: true }))
                          }
                          className="w-full h-full object-contain"
                        />
                      </button>
                    ) : (
                      <div className="flex flex-col items-center justify-center text-blue-300 gap-2">
                        <Smartphone className="w-12 h-12" />
                        <span className="text-xs font-medium text-slate-400">{phone.brand}</span>
                      </div>
                    )}

                    <span className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-white/95 border border-blue-100 text-xs font-semibold text-blue-700 pointer-events-none">
                      {CONDITION_LABEL[phone.condition]}
                    </span>
                    {phone.stock <= 3 && phone.stock > 0 && (
                      <span className="absolute top-3 right-3 px-2.5 py-1 rounded-lg bg-blue-600 text-white text-xs font-semibold tabular-nums pointer-events-none">
                        เหลือ {phone.stock} เครื่อง
                      </span>
                    )}

                    {gallery.length > 1 && (
                      <>
                        <button
                          type="button"
                          aria-label="รูปก่อนหน้า"
                          onClick={() =>
                            setCardPhotoIndex((prev) => ({
                              ...prev,
                              [phone.id]: (activePhotoIdx - 1 + gallery.length) % gallery.length,
                            }))
                          }
                          className="absolute left-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/90 border border-slate-200 text-slate-700 hover:bg-blue-600 hover:text-white flex items-center justify-center shadow-xs transition-colors"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          aria-label="รูปถัดไป"
                          onClick={() =>
                            setCardPhotoIndex((prev) => ({
                              ...prev,
                              [phone.id]: (activePhotoIdx + 1) % gallery.length,
                            }))
                          }
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/90 border border-slate-200 text-slate-700 hover:bg-blue-600 hover:text-white flex items-center justify-center shadow-xs transition-colors"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                        <span className="absolute bottom-2.5 right-3 px-2 py-0.5 rounded-md bg-slate-900/70 text-white text-[11px] font-semibold tabular-nums pointer-events-none">
                          {activePhotoIdx + 1} / {gallery.length}
                        </span>
                      </>
                    )}
                  </div>

                  {/* Clickable Thumbnail Strip when multiple photos exist */}
                  {gallery.length > 1 && (
                    <div className="px-3 pb-2.5 flex items-center gap-1.5 overflow-x-auto">
                      {gallery.map((thumbUrl, idx) => (
                        <button
                          key={`${phone.id}_t_${idx}`}
                          type="button"
                          onClick={() =>
                            setCardPhotoIndex((prev) => ({ ...prev, [phone.id]: idx }))
                          }
                          className={`w-11 h-11 rounded-lg overflow-hidden border-2 bg-white shrink-0 transition-all ${
                            idx === activePhotoIdx
                              ? 'border-blue-600'
                              : 'border-slate-200 opacity-75 hover:opacity-100'
                          }`}
                        >
                          <img
                            src={thumbUrl}
                            alt={`รูปที่ ${idx + 1}`}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Details */}
                <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-3">
                    <div>
                      <div className="text-xs font-semibold text-blue-600 uppercase tracking-wide">
                        {phone.brand} · {phone.storage} · {phone.color}
                      </div>
                      <h2 className="text-lg font-bold text-slate-900 mt-0.5 leading-snug">
                        {phone.model}
                      </h2>
                    </div>

                    {/* Price & Down Payment Highlight Box */}
                    <div className="grid grid-cols-2 gap-3 rounded-xl bg-blue-50/70 border border-blue-100 p-3.5">
                      <div>
                        <div className="text-[11px] font-medium text-slate-600">ยอดดาวน์เริ่มต้น</div>
                        <div className="text-xl font-bold text-blue-700 tabular-nums">
                          {formatThb(phone.startingDownPayment)}
                        </div>
                      </div>
                      <div className="border-l border-blue-200 pl-3">
                        <div className="text-[11px] font-medium text-slate-600">ราคาเต็ม</div>
                        <div className="text-base font-bold text-slate-900 tabular-nums">
                          {formatThb(phone.fullPrice)}
                        </div>
                        <div className="text-[11px] font-medium text-blue-700 tabular-nums">
                          ผ่อน ~{formatThb(lowestPlan.monthlyPayment)}/ด.
                        </div>
                      </div>
                    </div>

                    {/* Parsed FB Installment Plan Summary */}
                    {plans.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-xs font-semibold text-slate-500">ตารางผ่อนตามหน้าเพจ</div>
                        <div className="grid grid-cols-2 gap-1.5">
                          {plans.slice(0, 8).map((pl) => (
                            <div
                              key={pl.months}
                              className="text-xs bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 flex items-center justify-between tabular-nums"
                            >
                              <span className="text-slate-600">{pl.months} เดือน</span>
                              <span className="font-bold text-slate-900">
                                {formatThb(pl.monthlyPayment)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Large Touch-Friendly Action Buttons */}
                  <div className="grid grid-cols-2 gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={() => openCalculator(phone)}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-3 text-sm font-semibold text-blue-700 bg-white border-2 border-blue-200 rounded-xl hover:bg-blue-50 hover:border-blue-400 transition-colors"
                    >
                      <Calculator className="w-4 h-4 shrink-0" />
                      <span>คำนวณค่างวด</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openBookingModal(phone)}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-3 text-sm font-semibold text-white bg-blue-600 rounded-xl hover:bg-blue-700 transition-colors shadow-xs"
                    >
                      <Phone className="w-4 h-4 shrink-0" />
                      <span>สนใจผ่อนรุ่นนี้</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Customer's Own Bookings & Active Contracts */}
      {user && (myBookings.length > 0 || myContracts.length > 0) && (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* My Booking Requests */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-blue-50/50 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">คำขอจองผ่อนมือถือของฉัน</h3>
              <span className="text-xs font-semibold text-blue-700 tabular-nums">
                {myBookings.length} รายการ
              </span>
            </div>
            {myBookings.length === 0 ? (
              <div className="p-6 text-sm text-slate-500 text-center">ยังไม่มีคำขอจองผ่อน</div>
            ) : (
              <div className="divide-y divide-slate-100">
                {myBookings.map((b) => {
                  const st = BOOKING_STATUS_LABEL[b.status];
                  return (
                    <div key={b.id} className="p-4 flex items-start justify-between gap-4">
                      <div className="space-y-1">
                        <div className="text-sm font-bold text-slate-900">
                          {b.phoneModel} ({b.storage})
                        </div>
                        <div className="text-xs text-slate-600 tabular-nums">
                          ดาวน์ {formatThb(b.desiredDownPayment)} · ผ่อน {b.desiredMonths} งวด (~
                          {formatThb(b.estimatedMonthly)}/เดือน)
                        </div>
                        <div className="text-xs text-slate-500">
                          ผู้จอง: {b.customerName} ({b.customerPhone})
                        </div>
                      </div>
                      <span
                        className={`px-2.5 py-1 rounded-lg border text-xs font-semibold whitespace-nowrap ${st.className}`}
                      >
                        {st.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* My Active Installment Contracts */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-blue-50/50 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">สัญญาผ่อนมือถือของฉัน</h3>
              <span className="text-xs font-semibold text-blue-700 tabular-nums">
                {myContracts.length} สัญญา
              </span>
            </div>
            {myContracts.length === 0 ? (
              <div className="p-6 text-sm text-slate-500 text-center">ยังไม่มีสัญญาที่เปิดใช้งาน</div>
            ) : (
              <div className="divide-y divide-slate-100">
                {myContracts.map((c) => {
                  const { dueStatus } = computeContractDueStatus(c);
                  return (
                    <div key={c.id} className="p-4 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-sm font-bold text-slate-900">
                          {c.phoneModel} · <span className="font-mono text-xs text-blue-700">{c.contractNumber}</span>
                        </div>
                        <span
                          className={`text-xs font-semibold ${
                            dueStatus === 'completed'
                              ? 'text-emerald-700'
                              : dueStatus === 'overdue'
                              ? 'text-red-600'
                              : 'text-blue-700'
                          }`}
                        >
                          {dueStatus === 'completed'
                            ? 'ปิดสัญญาแล้ว'
                            : dueStatus === 'overdue'
                            ? 'เกินกำหนดชำระ'
                            : `งวดที่ ${c.paidInstallments}/${c.totalInstallments}`}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-xs bg-slate-50 rounded-xl p-3 tabular-nums">
                        <div>
                          <div className="text-slate-500">ค่างวด/เดือน</div>
                          <div className="font-bold text-slate-900">{formatThb(c.monthlyPayment)}</div>
                        </div>
                        <div>
                          <div className="text-slate-500">ยอดคงเหลือ</div>
                          <div className="font-bold text-blue-700">{formatThb(c.remainingBalance)}</div>
                        </div>
                        <div>
                          <div className="text-slate-500">ครบกำหนดถัดไป</div>
                          <div className="font-bold text-slate-900">{formatThaiDate(c.nextDueDate)}</div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      )}

      {/* CALCULATOR MODAL */}
      {calcPhone && calcQuote && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden max-h-[92vh] flex flex-col">
            <div className="px-6 py-4 bg-blue-600 text-white flex items-center justify-between">
              <div>
                <div className="text-xs text-blue-100">คำนวณค่างวดผ่อนชำระ</div>
                <h3 className="text-lg font-bold">
                  {calcPhone.model} ({calcPhone.storage})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCalcPhone(null)}
                className="p-2 rounded-lg hover:bg-blue-700 transition-colors"
                aria-label="ปิดหน้าต่าง"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5 overflow-y-auto">
              {/* Preset FB Plans if available */}
              {decodeInstallmentPlans(calcPhone.installmentPlans).length > 0 && (
                <div className="space-y-2">
                  <label className="text-xs font-semibold text-slate-600">
                    เลือกจากตารางผ่อนของร้าน (ดาวน์ {formatThb(calcPhone.startingDownPayment)})
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {decodeInstallmentPlans(calcPhone.installmentPlans).map((pl) => {
                      const active =
                        calcMonths === pl.months &&
                        calcDown === calcPhone.startingDownPayment &&
                        calcCustomMonthly === pl.monthlyPayment;
                      return (
                        <button
                          key={pl.months}
                          type="button"
                          onClick={() => {
                            setCalcDown(calcPhone.startingDownPayment);
                            setCalcMonths(pl.months);
                            setCalcCustomMonthly(pl.monthlyPayment);
                          }}
                          className={`p-2.5 rounded-xl border text-left transition-colors tabular-nums ${
                            active
                              ? 'border-blue-600 bg-blue-50 text-blue-800'
                              : 'border-slate-200 hover:border-blue-300'
                          }`}
                        >
                          <div className="text-xs text-slate-500">{pl.months} เดือน</div>
                          <div className="text-sm font-bold">{formatThb(pl.monthlyPayment)}/ด.</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Custom Down Payment */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <label className="font-semibold text-slate-800">เงินดาวน์ที่ต้องการวาง (บาท)</label>
                  <span className="font-bold text-blue-700 tabular-nums">{formatThb(calcDown)}</span>
                </div>
                <input
                  type="number"
                  min={0}
                  max={calcPhone.fullPrice}
                  step={500}
                  value={calcDown}
                  onChange={(e) => {
                    setCalcDown(Math.min(calcPhone.fullPrice, Math.max(0, Number(e.target.value) || 0)));
                    setCalcCustomMonthly(null);
                  }}
                  className="w-full px-4 py-3 text-base font-semibold border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600 tabular-nums"
                />
                <div className="flex flex-wrap gap-2">
                  {[
                    calcPhone.startingDownPayment,
                    Math.round(calcPhone.fullPrice * 0.2),
                    Math.round(calcPhone.fullPrice * 0.3),
                    Math.round(calcPhone.fullPrice * 0.5),
                  ]
                    .filter((v, idx, arr) => v >= 0 && v < calcPhone.fullPrice && arr.indexOf(v) === idx)
                    .map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => {
                          setCalcDown(amt);
                          setCalcCustomMonthly(null);
                        }}
                        className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-100 text-slate-700 hover:bg-blue-100 hover:text-blue-700 tabular-nums"
                      >
                        ดาวน์ {formatThb(amt)}
                      </button>
                    ))}
                </div>
              </div>

              {/* Select Months */}
              <div className="space-y-2">
                <label className="text-sm font-semibold text-slate-800 block">จำนวนงวดผ่อนชำระ</label>
                <div className="grid grid-cols-5 gap-2">
                  {QUICK_MONTHS.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => {
                        setCalcMonths(m);
                        setCalcCustomMonthly(null);
                      }}
                      className={`py-2.5 rounded-xl text-sm font-bold border transition-colors tabular-nums ${
                        calcMonths === m
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-blue-400'
                      }`}
                    >
                      {m} งวด
                    </button>
                  ))}
                </div>
              </div>

              {/* Live Calculation Result */}
              <div className="rounded-2xl bg-blue-50 border border-blue-200 p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-blue-900">ค่างวดประมาณการต่อเดือน</span>
                  <span className="text-3xl font-extrabold text-blue-700 tabular-nums">
                    {formatThb(calcQuote.monthlyPayment)}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 pt-3 border-t border-blue-200 text-xs tabular-nums">
                  <div>
                    <div className="text-slate-600">ราคาเครื่อง</div>
                    <div className="font-bold text-slate-900">{formatThb(calcPhone.fullPrice)}</div>
                  </div>
                  <div>
                    <div className="text-slate-600">ยอดจัดผ่อน</div>
                    <div className="font-bold text-slate-900">{formatThb(calcQuote.financedAmount)}</div>
                  </div>
                  <div>
                    <div className="text-slate-600">ดอกเบี้ย/เดือน</div>
                    <div className="font-bold text-slate-900">{calcPhone.defaultInterestRate}%</div>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  const chosen = calcPhone;
                  setCalcPhone(null);
                  openBookingModal(chosen, calcDown, calcMonths, calcCustomMonthly);
                }}
                className="w-full py-3.5 px-5 text-base font-bold text-white bg-blue-600 rounded-xl hover:bg-blue-700 transition-colors shadow-xs"
              >
                สนใจผ่อนรุ่นนี้ (จองด้วยแผน {calcMonths} งวด)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* BOOKING REQUEST MODAL */}
      {bookingPhone && bookingQuote && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden max-h-[92vh] flex flex-col">
            <div className="px-6 py-4 bg-blue-600 text-white flex items-center justify-between">
              <div>
                <div className="text-xs text-blue-100">ส่งคำขอจองผ่อนมือถือออนไลน์</div>
                <h3 className="text-lg font-bold">
                  {bookingPhone.model} · {bookingPhone.storage}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setBookingPhone(null)}
                className="p-2 rounded-lg hover:bg-blue-700 transition-colors"
                aria-label="ปิดหน้าต่าง"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto">
              {bookingSuccessId ? (
                <div className="py-6 text-center space-y-4">
                  <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-9 h-9" />
                  </div>
                  <div className="space-y-1">
                    <h4 className="text-xl font-bold text-slate-900">ส่งคำขอจองผ่อนเรียบร้อยแล้ว!</h4>
                    <p className="text-sm text-slate-600">
                      ข้อมูลของคุณถูกส่งเข้าสู่ระบบแอดมินแล้ว เจ้าหน้าที่จะติดต่อกลับที่เบอร์{' '}
                      <span className="font-bold text-slate-900">{bookTel}</span> เพื่อยืนยันการอนุมัติ
                    </p>
                  </div>
                  <div className="rounded-xl bg-blue-50 border border-blue-100 p-4 text-left text-xs space-y-1.5 tabular-nums">
                    <div className="flex justify-between">
                      <span className="text-slate-600">รหัสคำขอจอง</span>
                      <span className="font-mono font-bold text-blue-700">{bookingSuccessId}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">รุ่นที่จอง</span>
                      <span className="font-bold text-slate-900">
                        {bookingPhone.model} ({bookingPhone.storage})
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">แผนผ่อนที่เลือก</span>
                      <span className="font-bold text-slate-900">
                        ดาวน์ {formatThb(bookDown)} · {bookMonths} งวด (~{formatThb(bookingQuote.monthlyPayment)}/ด.)
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setBookingPhone(null)}
                    className="w-full py-3.5 text-sm font-bold text-white bg-blue-600 rounded-xl hover:bg-blue-700"
                  >
                    กลับไปหน้าร้านออนไลน์
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmitBooking} className="space-y-4">
                  {/* Selected Phone Summary */}
                  <div className="rounded-xl bg-blue-50 border border-blue-100 p-4 flex items-center justify-between gap-3 tabular-nums">
                    <div>
                      <div className="text-sm font-bold text-slate-900">
                        {bookingPhone.model} ({bookingPhone.storage})
                      </div>
                      <div className="text-xs text-slate-600">
                        สี {bookingPhone.color} · ราคาเต็ม {formatThb(bookingPhone.fullPrice)}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs text-blue-700 font-semibold">ประมาณการ</div>
                      <div className="text-lg font-extrabold text-blue-700">
                        {formatThb(bookingQuote.monthlyPayment)}/ด.
                      </div>
                    </div>
                  </div>

                  {!user && (
                    <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 space-y-2.5">
                      <div className="flex items-start gap-2 text-xs text-amber-900">
                        <Clock className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                        <span>
                          กรุณาเข้าสู่ระบบหรือสมัครสมาชิกก่อนส่งคำขอจอง เพื่อให้คุณติดตามสถานะอนุมัติและเชื่อมรหัสแนะนำได้อัตโนมัติ
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenAuthModal('register')}
                        className="w-full py-2.5 text-sm font-bold text-white bg-blue-600 rounded-xl hover:bg-blue-700"
                      >
                        เข้าสู่ระบบ / สมัครสมาชิกทันที
                      </button>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-semibold text-slate-700 block mb-1">
                        ชื่อ-นามสกุล *
                      </label>
                      <input
                        type="text"
                        required
                        value={bookName}
                        onChange={(e) => setBookName(e.target.value)}
                        placeholder="เช่น สมชาย ใจดี"
                        className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-slate-700 block mb-1">
                        เบอร์โทรศัพท์ติดต่อ *
                      </label>
                      <input
                        type="tel"
                        required
                        value={bookTel}
                        onChange={(e) => setBookTel(e.target.value)}
                        placeholder="08X-XXX-XXXX"
                        className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-semibold text-slate-700 block mb-1">
                        เงินดาวน์ที่ต้องการ (บาท)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={bookingPhone.fullPrice}
                        value={bookDown}
                        onChange={(e) => {
                          setBookDown(Math.min(bookingPhone.fullPrice, Math.max(0, Number(e.target.value) || 0)));
                          setBookMonthlyOverride(null);
                        }}
                        className="w-full px-3.5 py-2.5 text-sm font-semibold border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600 tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-slate-700 block mb-1">
                        จำนวนงวด (เดือน)
                      </label>
                      <select
                        value={bookMonths}
                        onChange={(e) => {
                          const nextM = Number(e.target.value);
                          setBookMonths(nextM);
                          const matchedPlan = decodeInstallmentPlans(bookingPhone.installmentPlans).find(
                            (p) => p.months === nextM
                          );
                          setBookMonthlyOverride(
                            matchedPlan && bookDown === bookingPhone.startingDownPayment
                              ? matchedPlan.monthlyPayment
                              : null
                          );
                        }}
                        className="w-full px-3.5 py-2.5 text-sm font-semibold border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600 bg-white"
                      >
                        {Array.from(
                          new Set([
                            3,
                            6,
                            9,
                            12,
                            15,
                            18,
                            24,
                            ...decodeInstallmentPlans(bookingPhone.installmentPlans).map((p) => p.months),
                          ])
                        )
                          .sort((a, b) => a - b)
                          .map((m) => (
                            <option key={m} value={m}>
                              {m} งวด
                            </option>
                          ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5 mb-1">
                      <Link2 className="w-3.5 h-3.5 text-blue-600" />
                      <span>รหัสผู้แนะนำสมาชิก (ไม่บังคับ)</span>
                    </label>
                    <input
                      type="text"
                      value={bookRefCode}
                      onChange={(e) => setBookRefCode(e.target.value.toUpperCase())}
                      placeholder="เช่น VELAXXXX"
                      className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-slate-700 block mb-1">
                      หมายเหตุเพิ่มเติม (เช่น สะดวกรับเครื่องวันไหน / ID LINE)
                    </label>
                    <textarea
                      rows={2}
                      value={bookNote}
                      onChange={(e) => setBookNote(e.target.value)}
                      placeholder="ระบุเวลาที่สะดวกให้เจ้าหน้าที่โทรกลับ หรือ LINE ID..."
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
                    />
                  </div>

                  {bookingError && (
                    <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-700">
                      {bookingError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submittingBooking || !user}
                    className="w-full py-3.5 px-5 text-base font-bold text-white bg-blue-600 rounded-xl hover:bg-blue-700 disabled:opacity-50 transition-colors shadow-xs"
                  >
                    {submittingBooking ? 'กำลังส่งคำขอจองผ่อน...' : 'ยืนยันส่งคำขอจองผ่อนให้แอดมินอนุมัติ'}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {/* FULL-SIZE GALLERY LIGHTBOX MODAL */}
      {lightboxState && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setLightboxState(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-3xl w-full overflow-hidden shadow-2xl border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-blue-700 text-white flex items-center justify-between gap-3">
              <div className="text-sm font-bold truncate">
                {lightboxState.title} · รูปที่ {lightboxState.index + 1} / {lightboxState.images.length}
              </div>
              <button
                type="button"
                onClick={() => setLightboxState(null)}
                className="p-1.5 rounded-lg hover:bg-blue-800"
                aria-label="ปิดรูปภาพ"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="relative bg-slate-50 flex items-center justify-center p-4 h-[60vh] max-h-[520px]">
              <img
                src={lightboxState.images[lightboxState.index]}
                alt={lightboxState.title}
                referrerPolicy="no-referrer"
                className="max-h-full max-w-full object-contain rounded-lg"
              />
              {lightboxState.images.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label="รูปก่อนหน้า"
                    onClick={() =>
                      setLightboxState((prev) =>
                        prev
                          ? { ...prev, index: (prev.index - 1 + prev.images.length) % prev.images.length }
                          : null
                      )
                    }
                    className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/95 border border-slate-200 text-slate-800 hover:bg-blue-600 hover:text-white flex items-center justify-center shadow"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    aria-label="รูปถัดไป"
                    onClick={() =>
                      setLightboxState((prev) =>
                        prev ? { ...prev, index: (prev.index + 1) % prev.images.length } : null
                      )
                    }
                    className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/95 border border-slate-200 text-slate-800 hover:bg-blue-600 hover:text-white flex items-center justify-center shadow"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </>
              )}
            </div>
            {lightboxState.images.length > 1 && (
              <div className="p-3 bg-white border-t border-slate-200 flex items-center justify-center gap-2 overflow-x-auto">
                {lightboxState.images.map((url, idx) => (
                  <button
                    key={`lb_${idx}`}
                    type="button"
                    onClick={() => setLightboxState((prev) => (prev ? { ...prev, index: idx } : null))}
                    className={`w-14 h-14 rounded-lg overflow-hidden border-2 shrink-0 ${
                      idx === lightboxState.index ? 'border-blue-600' : 'border-slate-200 opacity-70 hover:opacity-100'
                    }`}
                  >
                    <img src={url} alt={`รูปที่ ${idx + 1}`} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
