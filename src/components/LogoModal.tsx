import React, { useState } from 'react';
import { Download, X } from 'lucide-react';
import type { Lang } from '../i18n';
import type { ProductItem } from '../types';

interface LogoModalProps {
  open: boolean;
  onClose: () => void;
  lang: Lang;
  products?: ProductItem[];
}

const STORE_LOGO_SRC = '/assets/aistudio/FB_IMG_1772330012220_393fbc48.png';

const STORE_PHOTOS = [
  {
    key: 'store-exterior',
    titleTh: 'รูปถ่ายหน้าร้าน noinashop (ภายนอก)',
    titleEn: 'noinashop Flagship Exterior',
    src: '/src/assets/images/store_exterior_signage_1794905201716.jpg',
    filename: 'noinashop-store-exterior.png',
  },
  {
    key: 'store-interior',
    titleTh: 'รูปถ่ายโชว์รูมและจุดแพ็กสินค้า (ภายใน)',
    titleEn: 'noinashop Showroom & Studio',
    src: '/src/assets/images/store_interior_showroom_1794905200811.jpg',
    filename: 'noinashop-store-interior.png',
  },
  {
    key: 'store-display',
    titleTh: 'มุมจัดแสดงสินค้าภายในร้าน',
    titleEn: 'In-Store Product Display Table',
    src: '/src/assets/images/hero_storefront_showcase_1794899247913.jpg',
    filename: 'noinashop-store-display.png',
  },
];

export async function downloadRasterAsPng(src: string, filename: string): Promise<void> {
  const response = await fetch(src, { credentials: 'same-origin' });
  if (!response.ok) {
    throw new Error('Failed to load image asset');
  }
  const blob = await response.blob();
  if (!blob.type.startsWith('image/')) {
    throw new Error('Unexpected response format (not an image)');
  }

  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image decode failed'));
      el.src = objectUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth || 1024;
    canvas.height = img.naturalHeight || 1024;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('PNG encoding failed'))),
        'image/png',
        1.0
      );
    });

    const pngUrl = URL.createObjectURL(pngBlob);
    const link = document.createElement('a');
    link.href = pngUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(pngUrl), 3000);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}



export function LogoModal({ open, onClose, lang, products = [] }: LogoModalProps) {
  const [tab, setTab] = useState<'logos' | 'store' | 'products'>('store');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  if (!open) return null;

  const handleDownload = async (key: string, src: string, filename: string) => {
    setBusyKey(key);
    setErrorMsg('');
    try {
      await downloadRasterAsPng(src, filename);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Download failed');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 sm:p-6">
      <div className="w-full max-w-3xl max-h-[90vh] bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {lang === 'th'
                ? 'คลังภาพร้านค้า โลโก้ และสินค้า (noinashop)'
                : 'noinashop Store & Brand Media Kit'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {lang === 'th'
                ? 'แปลงเป็นไฟล์ .PNG แท้พร้อมใช้งานสำหรับการยืนยันร้านค้า Payment Gateway และอีเมล'
                : 'Exported as genuine lossless .PNG files ready for merchant verification and email attachments.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close media kit"
            className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 pt-4 border-b border-slate-200 flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setTab('store')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === 'store'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {lang === 'th' ? 'รูปถ่ายร้านค้า (3)' : 'Store Photos (3)'}
            </button>
            <button
              type="button"
              onClick={() => setTab('products')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === 'products'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {lang === 'th'
                ? `ภาพถ่ายสินค้า (${products.length})`
                : `Product Photos (${products.length})`}
            </button>
            <button
              type="button"
              onClick={() => setTab('logos')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === 'logos'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {lang === 'th' ? 'โลโก้ร้าน (noinashop)' : 'Store Logo (noinashop)'}
            </button>
          </div>
        </div>

        <div className="p-6 overflow-y-auto space-y-6">
          {tab === 'store' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              {STORE_PHOTOS.map((item) => (
                <div
                  key={item.key}
                  className="border border-slate-200 rounded-xl overflow-hidden bg-white flex flex-col justify-between"
                >
                  <div className="aspect-video bg-slate-100 overflow-hidden">
                    <img
                      src={item.src}
                      alt={lang === 'th' ? item.titleTh : item.titleEn}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="p-4 flex items-center justify-between gap-3">
                    <span className="text-xs font-medium text-slate-800">
                      {lang === 'th' ? item.titleTh : item.titleEn}
                    </span>
                    <button
                      type="button"
                      disabled={busyKey === item.key}
                      onClick={() => handleDownload(item.key, item.src, item.filename)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 shrink-0"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{busyKey === item.key ? '...' : 'PNG'}</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'products' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              {products.map((p) => {
                const title = lang === 'th' ? p.titleTh : p.title;
                const filename = `${p.sku.toLowerCase()}-product-photo.png`;
                return (
                  <div
                    key={p.sku}
                    className="border border-slate-200 rounded-xl overflow-hidden bg-white flex flex-col justify-between"
                  >
                    <div className="aspect-[4/3] bg-slate-100 overflow-hidden">
                      <img
                        src={p.imageUrl}
                        alt={title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="p-4 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <span className="text-[11px] font-mono text-slate-500 block">{p.sku}</span>
                        <span className="text-xs font-medium text-slate-800 truncate block">
                          {title}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={busyKey === p.sku}
                        onClick={() => handleDownload(p.sku, p.imageUrl, filename)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 shrink-0"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{busyKey === p.sku ? '...' : 'PNG'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'logos' && (
            <div className="space-y-6">
              <div className="max-w-sm mx-auto border border-slate-200 rounded-xl p-5 space-y-4 bg-white">
                <div className="aspect-square rounded-full overflow-hidden border border-slate-100 bg-white p-2">
                  <img
                    src={STORE_LOGO_SRC}
                    alt="noinashop Official Logo"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-700">
                    {lang === 'th' ? 'โลโก้ร้าน noinashop (ทางการ)' : 'noinashop Official Logo'}
                  </span>
                  <button
                    type="button"
                    disabled={busyKey === 'logo'}
                    onClick={() =>
                      handleDownload('logo', STORE_LOGO_SRC, 'noinashop-logo.png')
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{busyKey === 'logo' ? '...' : 'PNG'}</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700">
              {errorMsg}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
