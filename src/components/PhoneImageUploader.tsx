import React, { useRef, useState } from 'react';
import { ClipboardPaste, Image as ImageIcon, Link2, Plus, Star, Trash2, Upload, X } from 'lucide-react';
import { compressImageToBase64 } from '../utils/phoneInstallmentUtils';

const MAX_GALLERY_IMAGES = 6;

interface PhoneImageUploaderProps {
  values: string[];
  onChange: (nextUrls: string[]) => void;
  label?: string;
}

export function PhoneImageUploader({
  values,
  onChange,
  label = 'รูปภาพสินค้า (เพิ่มได้สูงสุด 6 รูป · รองรับ 3 วิธี: วาง Ctrl+V / อัปโหลดหลายไฟล์ / วางลิงก์ URL)',
}: PhoneImageUploaderProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [urlInput, setUrlInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [pasteActive, setPasteActive] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({});

  const remainingSlots = Math.max(0, MAX_GALLERY_IMAGES - values.length);
  const safeSelectedIndex = values.length > 0 ? Math.min(selectedIndex, values.length - 1) : 0;
  const activePreviewUrl = values[safeSelectedIndex] || '';

  const appendImages = (newUrls: string[], sourceLabel: string) => {
    if (newUrls.length === 0) return;
    const merged = [...values];
    let addedCount = 0;
    for (const url of newUrls) {
      if (merged.length >= MAX_GALLERY_IMAGES) break;
      if (url && !merged.includes(url)) {
        merged.push(url);
        addedCount += 1;
      }
    }
    if (addedCount > 0) {
      onChange(merged);
      setSelectedIndex(merged.length - 1);
      setStatusMsg(
        `เพิ่มรูปภาพสำเร็จ +${addedCount} รูป (${sourceLabel}) · รวมทั้งหมด ${merged.length}/${MAX_GALLERY_IMAGES} รูป`
      );
      setErrorMsg('');
    } else if (values.length >= MAX_GALLERY_IMAGES) {
      setErrorMsg(`ใส่รูปได้สูงสุด ${MAX_GALLERY_IMAGES} รูปต่อรายการ กรุณาลบรูปเดิมก่อนเพิ่มใหม่`);
    }
  };

  const handleImageBlobs = async (blobs: Blob[], sourceLabel: string) => {
    if (remainingSlots <= 0) {
      setErrorMsg(`ใส่รูปได้สูงสุด ${MAX_GALLERY_IMAGES} รูปต่อรายการ กรุณาลบรูปเดิมก่อนเพิ่มใหม่`);
      return;
    }
    setBusy(true);
    setErrorMsg('');
    try {
      const targetBlobs = blobs.slice(0, remainingSlots);
      const compressed: string[] = [];
      for (const blob of targetBlobs) {
        const base64 = await compressImageToBase64(blob, 680, 115_000);
        compressed.push(base64);
      }
      appendImages(compressed, sourceLabel);
      if (blobs.length > remainingSlots) {
        setErrorMsg(`เลือกมา ${blobs.length} รูป แต่เพิ่มได้อีกเพียง ${remainingSlots} รูป (สูงสุด ${MAX_GALLERY_IMAGES} รูป)`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ไม่สามารถประมวลผลรูปภาพได้');
    } finally {
      setBusy(false);
    }
  };

  const handlePaste = async (e: React.ClipboardEvent<HTMLDivElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;

    const imageFiles: Blob[] = [];
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) imageFiles.push(file);
      }
    }

    if (imageFiles.length > 0) {
      e.preventDefault();
      await handleImageBlobs(imageFiles, 'วางจาก Clipboard');
      return;
    }

    const pastedText = e.clipboardData.getData('text')?.trim();
    if (pastedText && /^https?:\/\/.+/i.test(pastedText)) {
      e.preventDefault();
      appendImages([pastedText], 'วางลิงก์ URL');
      setUrlInput('');
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files || []);
    if (fileList.length === 0) return;
    const validImages = fileList.filter((f) => f.type.startsWith('image/'));
    if (validImages.length === 0) {
      setErrorMsg('กรุณาเลือกไฟล์รูปภาพ (JPG, PNG, WEBP)');
      e.target.value = '';
      return;
    }
    await handleImageBlobs(
      validImages,
      validImages.length === 1 ? `ไฟล์ ${validImages[0].name}` : `${validImages.length} ไฟล์`
    );
    e.target.value = '';
  };

  const handleAddUrl = () => {
    const trimmed = urlInput.trim();
    if (!trimmed) return;
    if (!/^(https?:\/\/|\/src\/|\/assets\/)/i.test(trimmed)) {
      setErrorMsg('กรุณาวางลิงก์รูปภาพที่ขึ้นต้นด้วย https://');
      return;
    }
    appendImages([trimmed], 'ลิงก์ URL');
    setUrlInput('');
  };

  const handleRemoveAt = (idx: number) => {
    const next = values.filter((_, i) => i !== idx);
    onChange(next);
    setSelectedIndex((prev) => Math.max(0, Math.min(prev, next.length - 1)));
    setStatusMsg(next.length > 0 ? `คงเหลือ ${next.length}/${MAX_GALLERY_IMAGES} รูป` : '');
  };

  const handleMakeCover = (idx: number) => {
    if (idx <= 0 || idx >= values.length) return;
    const chosen = values[idx];
    const next = [chosen, ...values.filter((_, i) => i !== idx)];
    onChange(next);
    setSelectedIndex(0);
    setStatusMsg('ตั้งเป็นรูปปกหลักเรียบร้อยแล้ว');
  };

  const handleClearAll = () => {
    onChange([]);
    setUrlInput('');
    setStatusMsg('');
    setErrorMsg('');
    setSelectedIndex(0);
    setFailedUrls({});
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="text-sm font-semibold text-slate-800">{label}</label>
        <div className="flex items-center gap-3">
          <span className="text-xs font-bold text-blue-700 bg-blue-50 border border-blue-200 px-2.5 py-0.5 rounded-lg tabular-nums">
            {values.length} / {MAX_GALLERY_IMAGES} รูป
          </span>
          {values.length > 0 && (
            <button
              type="button"
              onClick={handleClearAll}
              className="inline-flex items-center gap-1 text-xs font-medium text-red-600 hover:text-red-700"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>ลบทั้งหมด</span>
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
        {/* Left: 3 Input Methods */}
        <div className="md:col-span-7 space-y-3">
          {/* Method 1: Click & Paste (Ctrl+V / Cmd+V) - Repeated paste adds multiple photos */}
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
                  วิธีที่ 1: คลิกช่องนี้แล้วกด Ctrl+V (วางเพิ่มได้หลายรูปต่อเนื่อง)
                </div>
                <div className="text-xs text-slate-600">
                  คัดลอกรูปจาก Facebook มาวางทีละรูปได้เลย ระบบจะเพิ่มเข้าอัลบั้มและย่อขนาดให้อัตโนมัติ (เหลือ {remainingSlots} ช่อง)
                </div>
              </div>
            </div>
          </div>

          {/* Method 2: Multi-File Upload */}
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              disabled={busy || remainingSlots <= 0}
              onClick={() => fileInputRef.current?.click()}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold text-blue-700 bg-white border-2 border-blue-200 rounded-xl hover:bg-blue-50 hover:border-blue-400 transition-colors disabled:opacity-50"
            >
              <Upload className="w-4 h-4" />
              <span>
                {busy
                  ? 'กำลังย่อขนาดรูป...'
                  : 'วิธีที่ 2: อัปโหลดไฟล์รูปจากเครื่อง / มือถือ (เลือกหลายรูปได้)'}
              </span>
            </button>
          </div>

          {/* Method 3: Append Image URL */}
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Link2 className="w-4 h-4 text-blue-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddUrl();
                  }
                }}
                placeholder="วิธีที่ 3: วางลิงก์รูปภาพ URL (https://...)"
                className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
              />
            </div>
            <button
              type="button"
              disabled={!urlInput.trim() || remainingSlots <= 0}
              onClick={handleAddUrl}
              className="inline-flex items-center gap-1 px-3.5 py-2.5 text-sm font-bold text-white bg-blue-600 rounded-xl hover:bg-blue-700 disabled:opacity-50 shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>เพิ่มรูป</span>
            </button>
          </div>

          {statusMsg && <div className="text-xs font-medium text-blue-700">{statusMsg}</div>}
          {errorMsg && <div className="text-xs font-medium text-red-600">{errorMsg}</div>}
        </div>

        {/* Right: Multi-Image Gallery Live Preview */}
        <div className="md:col-span-5 rounded-xl border border-slate-200 bg-slate-50 flex flex-col justify-between p-3 min-h-[210px] overflow-hidden gap-3">
          {values.length > 0 ? (
            <>
              <div className="relative flex-1 flex items-center justify-center bg-white border border-slate-200 rounded-lg overflow-hidden min-h-[140px]">
                {activePreviewUrl && !failedUrls[activePreviewUrl] ? (
                  <img
                    src={activePreviewUrl}
                    alt={`ตัวอย่างรูปสินค้า ${safeSelectedIndex + 1}`}
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setFailedUrls((prev) => ({ ...prev, [activePreviewUrl]: true }))
                    }
                    className="max-h-40 w-full object-contain"
                  />
                ) : (
                  <div className="text-xs text-slate-400 p-4 text-center">
                    โหลดรูปไม่สำเร็จ กรุณาลองวางด้วย Ctrl+V หรืออัปโหลดไฟล์
                  </div>
                )}
                <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-blue-600/90 text-white text-[11px] font-bold">
                  {safeSelectedIndex === 0 ? 'รูปปกหลัก' : `รูปที่ ${safeSelectedIndex + 1}`}
                </span>
                {safeSelectedIndex > 0 && (
                  <button
                    type="button"
                    onClick={() => handleMakeCover(safeSelectedIndex)}
                    className="absolute bottom-2 left-2 inline-flex items-center gap-1 px-2 py-1 rounded bg-white/95 border border-blue-200 text-[11px] font-bold text-blue-700 hover:bg-blue-50"
                  >
                    <Star className="w-3 h-3" />
                    <span>ตั้งเป็นรูปปก</span>
                  </button>
                )}
              </div>

              {/* Thumbnail Strip */}
              <div className="grid grid-cols-6 gap-1.5">
                {values.map((url, idx) => (
                  <div
                    key={`${idx}_${url.slice(0, 24)}`}
                    className={`relative aspect-square rounded-lg overflow-hidden border-2 bg-white cursor-pointer ${
                      idx === safeSelectedIndex ? 'border-blue-600' : 'border-slate-200 hover:border-blue-300'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedIndex(idx)}
                      className="w-full h-full block"
                      title={idx === 0 ? 'รูปปกหลัก' : `ดูรูปที่ ${idx + 1}`}
                    >
                      <img
                        src={url}
                        alt={`รูปที่ ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveAt(idx)}
                      aria-label={`ลบรูปที่ ${idx + 1}`}
                      className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-red-600 text-white flex items-center justify-center hover:bg-red-700"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center space-y-2 py-6 px-3">
              <ImageIcon className="w-8 h-8 text-blue-300" />
              <div className="text-xs font-medium text-slate-500">
                ยังไม่มีรูปภาพ · เพิ่มได้สูงสุด {MAX_GALLERY_IMAGES} รูป (รูปแรกจะเป็นรูปปกหลัก)
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
