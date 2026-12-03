import React, { useRef, useState } from 'react';
import { ClipboardPaste, Image as ImageIcon, Link2, Trash2, Upload } from 'lucide-react';
import { compressImageToBase64 } from '../utils/phoneInstallmentUtils';

interface PhoneImageUploaderProps {
  value: string;
  onChange: (nextUrl: string) => void;
  label?: string;
}

export function PhoneImageUploader({
  value,
  onChange,
  label = 'รูปภาพสินค้า (รองรับ 3 วิธี: วาง Ctrl+V / อัปโหลดไฟล์ / วางลิงก์ URL)',
}: PhoneImageUploaderProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [urlInput, setUrlInput] = useState(value.startsWith('http') || value.startsWith('/') ? value : '');
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [pasteActive, setPasteActive] = useState(false);
  const [imgLoadFailed, setImgLoadFailed] = useState(false);

  const handleImageBlob = async (blob: Blob, sourceLabel: string) => {
    setBusy(true);
    setErrorMsg('');
    setStatusMsg('');
    setImgLoadFailed(false);
    try {
      const base64 = await compressImageToBase64(blob);
      onChange(base64);
      setUrlInput('');
      setStatusMsg(`นำเข้ารูปภาพสำเร็จ (${sourceLabel}) · ขนาด ${Math.round(base64.length / 1024)} KB`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ไม่สามารถประมวลผลรูปภาพได้');
    } finally {
      setBusy(false);
    }
  };

  const handlePaste = async (e: React.ClipboardEvent<HTMLDivElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;

    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      if (item.type.startsWith('image/')) {
        e.preventDefault();
        const file = item.getAsFile();
        if (file) {
          await handleImageBlob(file, 'วางจาก Clipboard');
        }
        return;
      }
    }

    // If user pasted a direct image URL into the paste box
    const pastedText = e.clipboardData.getData('text')?.trim();
    if (pastedText && /^https?:\/\/.+/i.test(pastedText)) {
      e.preventDefault();
      setUrlInput(pastedText);
      setImgLoadFailed(false);
      setErrorMsg('');
      setStatusMsg('ดึงรูปจากลิงก์ URL ที่วางแล้ว');
      onChange(pastedText);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg('กรุณาเลือกไฟล์รูปภาพ (JPG, PNG, WEBP)');
      return;
    }
    await handleImageBlob(file, `ไฟล์ ${file.name}`);
    e.target.value = '';
  };

  const handleApplyUrl = (nextVal: string) => {
    setUrlInput(nextVal);
    setImgLoadFailed(false);
    setErrorMsg('');
    const trimmed = nextVal.trim();
    if (!trimmed) {
      if (!value.startsWith('data:')) onChange('');
      return;
    }
    if (/^(https?:\/\/|\/src\/|\/assets\/)/i.test(trimmed)) {
      onChange(trimmed);
      setStatusMsg('เชื่อมลิงก์รูปภาพเรียบร้อย');
    }
  };

  const handleClear = () => {
    onChange('');
    setUrlInput('');
    setStatusMsg('');
    setErrorMsg('');
    setImgLoadFailed(false);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <label className="text-sm font-semibold text-slate-800">{label}</label>
        {value && (
          <button
            type="button"
            onClick={handleClear}
            className="inline-flex items-center gap-1 text-xs font-medium text-red-600 hover:text-red-700"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>ลบรูปภาพ</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
        {/* Left: 3 Input Methods */}
        <div className="md:col-span-7 space-y-3">
          {/* Method 1: Click & Paste (Ctrl+V / Cmd+V) */}
          <div
            tabIndex={0}
            role="region"
            aria-label="พื้นที่วางรูปจากคลิปบอร์ด"
            onPaste={handlePaste}
            onFocus={() => setPasteActive(true)}
            onBlur={() => setPasteActive(false)}
            className={`rounded-xl border-2 border-dashed p-4 transition-colors cursor-pointer outline-none ${
              pasteActive
                ? 'border-blue-600 bg-blue-50/80'
                : 'border-blue-300 bg-blue-50/40 hover:border-blue-500 hover:bg-blue-50/70'
            }`}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
                <ClipboardPaste className="w-5 h-5" />
              </div>
              <div className="space-y-0.5 text-sm">
                <div className="font-semibold text-blue-950">
                  วิธีที่ 1: คลิกช่องนี้แล้วกด Ctrl+V (วางรูปจาก Facebook ได้ทันที)
                </div>
                <div className="text-xs text-slate-600">
                  คลิกขวาคัดลอกรูปภาพจากหน้าเพจ Facebook แล้วมากดวางที่นี่ ระบบจะย่อขนาดให้อัตโนมัติ
                </div>
              </div>
            </div>
          </div>

          {/* Method 2: Upload File */}
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold text-blue-700 bg-white border-2 border-blue-200 rounded-xl hover:bg-blue-50 hover:border-blue-400 transition-colors disabled:opacity-50"
            >
              <Upload className="w-4 h-4" />
              <span>{busy ? 'กำลังย่อขนาดรูป...' : 'วิธีที่ 2: อัปโหลดไฟล์รูปจากเครื่อง / มือถือ'}</span>
            </button>
          </div>

          {/* Method 3: Image URL */}
          <div className="relative">
            <Link2 className="w-4 h-4 text-blue-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="url"
              value={urlInput}
              onChange={(e) => handleApplyUrl(e.target.value)}
              placeholder="วิธีที่ 3: วางลิงก์รูปภาพ URL (https://...)"
              className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
            />
          </div>

          {statusMsg && <div className="text-xs font-medium text-blue-700">{statusMsg}</div>}
          {errorMsg && <div className="text-xs font-medium text-red-600">{errorMsg}</div>}
        </div>

        {/* Right: Instant Preview */}
        <div className="md:col-span-5 rounded-xl border border-slate-200 bg-slate-50 flex flex-col items-center justify-center p-3 min-h-[190px] overflow-hidden">
          {value && !imgLoadFailed ? (
            <div className="w-full h-full flex flex-col items-center justify-center gap-2">
              <img
                src={value}
                alt="ตัวอย่างรูปภาพสินค้า"
                referrerPolicy="no-referrer"
                onError={() => setImgLoadFailed(true)}
                className="max-h-44 w-full object-contain rounded-lg bg-white border border-slate-200"
              />
              <span className="text-[11px] font-medium text-slate-500">
                ตัวอย่างรูปภาพที่จะแสดงบนหน้าร้านออนไลน์
              </span>
            </div>
          ) : (
            <div className="text-center space-y-2 py-6 px-3">
              <ImageIcon className="w-8 h-8 text-blue-300 mx-auto" />
              <div className="text-xs font-medium text-slate-500">
                {imgLoadFailed
                  ? 'โหลดรูปจาก URL ไม่สำเร็จ กรุณาลองวางรูปด้วย Ctrl+V หรืออัปโหลดไฟล์แทน'
                  : 'ยังไม่มีรูปภาพ · แสดงตัวอย่างทันทีเมื่อใส่รูป'}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
