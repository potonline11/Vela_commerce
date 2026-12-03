import type {
  InstallmentContractRecord,
  InstallmentDueStatus,
  InstallmentPlanOption,
  PhoneCondition,
} from '../types';

export interface ParsedFacebookPhonePost {
  brand: string;
  model: string;
  storage: string;
  color: string;
  condition: PhoneCondition;
  fullPrice: number | null;
  fullPriceEstimated: boolean;
  startingDownPayment: number | null;
  installmentPlans: InstallmentPlanOption[];
  description: string;
  detectedFields: string[];
}

export interface InstallmentQuote {
  phonePrice: number;
  downPayment: number;
  financedAmount: number;
  interestRatePercent: number;
  totalInstallments: number;
  totalInterest: number;
  totalPayable: number;
  monthlyPayment: number;
}

const BRAND_RULES: Array<{ brand: string; pattern: RegExp }> = [
  { brand: 'Apple', pattern: /\b(?:iphone|ipad|apple)|ไอโฟน/i },
  { brand: 'Samsung', pattern: /\b(?:samsung|galaxy|z\s*fold|z\s*flip|s2[0-6])|ซัมซุง/i },
  { brand: 'OPPO', pattern: /\b(?:oppo|reno|find\s*x|find\s*n)|ออปโป้/i },
  { brand: 'vivo', pattern: /\b(?:vivo|iqoo|v[2-4]\d|x[12]\d0)|วีโว่/i },
  { brand: 'Xiaomi', pattern: /\b(?:xiaomi|redmi|poco|mi\s*\d+)|เสียวหมี่/i },
  { brand: 'realme', pattern: /\b(?:realme|gt\s*neo)|เรียลมี/i },
  { brand: 'HONOR', pattern: /\b(?:honor|magic\s*\d)/i },
  { brand: 'Huawei', pattern: /\b(?:huawei|pura|mate\s*\d+)/i },
  { brand: 'Google', pattern: /\b(?:pixel\s*\d)/i },
  { brand: 'OnePlus', pattern: /\b(?:oneplus)/i },
];

const COLOR_DICTIONARY: Array<{ label: string; pattern: RegExp }> = [
  { label: 'Desert Titanium', pattern: /desert\s*titanium|ไทเทเนียมทะเลทราย|สีทะเลทราย/i },
  { label: 'Natural Titanium', pattern: /natural\s*titanium|ไทเทเนียมธรรมชาติ|เนเชอรัล/i },
  { label: 'Black Titanium', pattern: /black\s*titanium|ไทเทเนียมดำ/i },
  { label: 'White Titanium', pattern: /white\s*titanium|ไทเทเนียมขาว/i },
  { label: 'Blue Titanium', pattern: /blue\s*titanium|ไทเทเนียมน้ำเงิน/i },
  { label: 'Titanium Gray', pattern: /titanium\s*gr[ae]y|ไทเทเนียมเทา/i },
  { label: 'Titanium Violet', pattern: /titanium\s*violet|ไทเทเนียมม่วง/i },
  { label: 'Ultramarine', pattern: /ultramarine|อัลตร้ามารีน/i },
  { label: 'Midnight', pattern: /\bmidnight\b|มิดไนท์/i },
  { label: 'Starlight', pattern: /\bstarlight\b|สตาร์ไลท์/i },
  { label: 'Deep Purple', pattern: /deep\s*purple|ม่วงเข้ม/i },
  { label: 'Space Black', pattern: /space\s*black|สเปซแบล็ค/i },
  { label: 'สีดำ (Black)', pattern: /สีดำ|(?:\bblack\b)/i },
  { label: 'สีขาว (White)', pattern: /สีขาว|(?:\bwhite\b)/i },
  { label: 'สีน้ำเงิน (Blue)', pattern: /สีน้ำเงิน|สีฟ้า|(?:\bblue\b)/i },
  { label: 'สีชมพู (Pink)', pattern: /สีชมพู|(?:\bpink\b)/i },
  { label: 'สีเขียว (Green)', pattern: /สีเขียว|(?:\bgreen\b)/i },
  { label: 'สีม่วง (Purple)', pattern: /สีม่วง|(?:\bpurple\b|\blavender\b)/i },
  { label: 'สีทอง (Gold)', pattern: /สีทอง|(?:\bgold\b)/i },
  { label: 'สีเงิน (Silver)', pattern: /สีเงิน|(?:\bsilver\b)/i },
  { label: 'สีเทา (Gray)', pattern: /สีเทา|(?:\bgr[ae]y\b|\bgraphite\b)/i },
  { label: 'สีแดง (Red)', pattern: /สีแดง|(?:\bred\b)/i },
  { label: 'สีเหลือง (Yellow)', pattern: /สีเหลือง|(?:\byellow\b)/i },
];

function parseNumericAmount(raw: string): number | null {
  const cleaned = raw.replace(/[,฿\s]/g, '');
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) && num > 0 ? Math.round(num) : null;
}

function normalizeText(input: string): string {
  return input
    .replace(/\r\n/g, '\n')
    .replace(/[×✕✖＊]/g, '*')
    .replace(/[：]/g, ':')
    .replace(/[–—]/g, '-')
    .replace(/\u200B/g, '');
}

/**
 * Strips ALL emojis, variation selectors (like ⭐️ = \u2B50\uFE0F), decorative symbols,
 * hashtags (#วางดาวน์รับเครื่อง, #ลาดพร้าว101), and Facebook UI labels ("ดูน้อยลง" / "ดูเพิ่มเติม")
 * so regex matching is 100% immune to any star, heart, diamond, flower, or icon changes!
 */
function stripEmojisAndNoise(input: string): string {
  return input
    .replace(/#[^\s#]+/g, ' ')
    .replace(/(?:ดูน้อยลง|ดูเพิ่มเติม|See more|See less)/gi, ' ')
    .replace(/\p{Extended_Pictographic}/gu, ' ')
    .replace(/[\uFE0E\uFE0F\u200D\u20E3]/g, '')
    .replace(/[\u2600-\u27BF]/g, ' ')
    .replace(/[•●○◉◎◇◆□■△▲▽▼▶►◄◀♦♣♠♥❤❥❣✔✓✗✘➜➔➝➞➟➠➡➢➣➤➥➦➧➨➩➪➫➬➭➮➯]/g, ' ')
    .replace(/[ \t]+/g, ' ');
}

function isInstallmentLine(line: string): boolean {
  return /(\d{1,2})\s*(?:เดือน|งวด|ด\.)|(?:ส่งต่อ|ส่ง|ผ่อน|งวดละ|เดือนละ)\s*(?:฿)?\s*\d/.test(line);
}

/**
 * 100% Offline JavaScript Regex/Text Parser for Thai & English Facebook Phone Posts.
 * Zero network calls, zero Gemini API dependency, completely emoji/symbol-agnostic.
 */
export function parseFacebookPhonePost(rawText: string): ParsedFacebookPhonePost {
  const normalized = normalizeText(rawText || '').trim();
  const cleanForParsing = stripEmojisAndNoise(normalized).trim();
  const lines = cleanForParsing
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  const detectedFields: string[] = [];

  // 1. Detect Brand
  let brand = '';
  for (const rule of BRAND_RULES) {
    if (rule.pattern.test(cleanForParsing)) {
      brand = rule.brand;
      break;
    }
  }

  // 2. Detect Storage (e.g. 64GB, 128 GB, 256GB, 512GB, 1TB, 2TB, 12/256GB, 256G)
  let storage = '';
  const ramRomMatch = cleanForParsing.match(/\b(\d{1,2})\s*[/+]\s*(64|128|256|512|1024)\s*(?:gb|g)?\b/i);
  const storageMatch = cleanForParsing.match(
    /(?:^|[^\d])(32|64|128|256|512)\s*(?:GB|G)(?:$|[^a-zA-Z])|(?:^|[^\d])([12])\s*TB(?:$|[^a-zA-Z])|ความจุ\s*[:=]?\s*(\d+\s*(?:GB|TB|G|กิก|กิ๊ก))/i
  );
  if (ramRomMatch) {
    storage = `${ramRomMatch[2]}GB`;
  } else if (storageMatch) {
    if (storageMatch[1]) storage = `${storageMatch[1]}GB`;
    else if (storageMatch[2]) storage = `${storageMatch[2]}TB`;
    else if (storageMatch[3]) {
      storage = storageMatch[3]
        .replace(/\s+/g, '')
        .replace(/กิก|กิ๊ก/gi, 'GB')
        .replace(/(\d)G$/i, '$1GB')
        .toUpperCase();
    }
  }
  if (storage) detectedFields.push(`ความจุ ${storage}`);

  // 3. Detect Color
  let color = '';
  const explicitColorMatch = cleanForParsing.match(
    /(?:สี|Color)[ \t]*[:=\-]?[ \t]*([ก-๙a-zA-Z ]{2,28})(?=[ \t]*(?:\n|,|\/|\||ราคา|ดาวน์|ความจุ|\d|$))/i
  );
  if (explicitColorMatch && explicitColorMatch[1]) {
    const candidate = explicitColorMatch[1].trim();
    if (candidate.length >= 2 && !/^(เครื่อง|สภาพ|สวย|เดิม|ครบ|ไหน|อะไร|ให้เลือก)$/i.test(candidate)) {
      color = candidate;
    }
  }
  if (!color) {
    for (const c of COLOR_DICTIONARY) {
      if (c.pattern.test(cleanForParsing)) {
        color = c.label;
        break;
      }
    }
  }
  if (color) detectedFields.push(`สี ${color}`);

  // 4. Detect Condition
  let condition: PhoneCondition = 'new';
  if (/มือสอง|มือ\s*2|second\s*hand|เครื่องมือสอง|สภาพ\s*9[0-9]%/i.test(cleanForParsing)) {
    condition = /9[89]%|นางฟ้า|เหมือนใหม่|like\s*new/i.test(cleanForParsing) ? 'like_new' : 'secondhand';
  } else if (/นางฟ้า|เหมือนใหม่|like\s*new|โชว์|demo/i.test(cleanForParsing)) {
    condition = 'like_new';
  }

  // 5. Detect Model Name
  let model = '';
  const explicitModelMatch = cleanForParsing.match(
    /(?:ชื่อรุ่น|Model|รุ่น(?!(?:นี้|อื่น|ไหน|ยอดนิยม|ใหม่|ฮิต|ขายดี|ท็อป|เรือธง)))\s*[:=\-]?\s*([^\n,|/]+)/i
  );
  if (explicitModelMatch && explicitModelMatch[1]) {
    model = explicitModelMatch[1].trim();
  } else {
    const knownModelPatterns = [
      /\b(iPhone\s*\d{1,2}\s*(?:Pro\s*Max|Pro|Plus|Mini|Air|e)?)/i,
      /(ไอโฟน\s*\d{1,2}\s*(?:โปรแม็กซ์|โปรแมกซ์|โปร|พลัส|มินิ|Pro\s*Max|Pro|Plus)?)/i,
      /\b((?:Samsung\s*)?Galaxy\s*(?:S\d{2}\s*(?:Ultra|Plus|\+|FE)?|Z\s*(?:Fold|Flip)\s*\d|A\d{2}\s*(?:5G)?))/i,
      /\b(OPPO\s*(?:Reno\s*\d+\s*(?:Pro|5G)?|Find\s*[XN]\d+\s*(?:Pro|Ultra)?|A\d+[a-z]?))/i,
      /\b(vivo\s*(?:V\d+\s*(?:Pro|e|5G)?|X\d+\s*(?:Pro|Ultra)?|Y\d+[a-z]?))/i,
      /\b((?:Xiaomi|Redmi\s*Note|Redmi|POCO)\s*[A-Z]?\d+\s*(?:Pro\s*Plus|Pro\+|Pro|Ultra|T|5G)?)/i,
      /\b(realme\s*(?:GT\s*\d+\s*(?:Pro)?|\d+\s*(?:Pro\+|Pro|5G)?|C\d+))/i,
      /\b(iPad\s*(?:Pro|Air|Mini)?\s*(?:M\d|\d{1,2}|Gen\s*\d{1,2})?)/i,
    ];

    for (const pat of knownModelPatterns) {
      const m = cleanForParsing.match(pat);
      if (m && m[1]) {
        model = m[1].replace(/\s+/g, ' ').trim();
        break;
      }
    }

    // Fallback to the first clean descriptive line
    if (!model && lines.length > 0) {
      const firstLine =
        lines.find((l) => l.length >= 4 && !/^(ราคา|ดาวน์|วางดาวน์|ผ่อน|ส่ง|ทัก|สนใจ|โปรโมชั่น)/i.test(l)) ||
        lines[0];
      model = firstLine
        .replace(/(?:^|[^\d])(32|64|128|256|512)\s*(?:GB|G)\b|\b[12]\s*TB\b/gi, ' ')
        .replace(/มือ\s*2|มือสอง/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 80);
    }
  }

  // Normalize common Thai/English mobile naming cleanly (e.g. "Iphone17" -> "iPhone 17", "iphone 12 promax" -> "iPhone 12 Pro Max")
  if (model) {
    model = model
      .replace(/^ไอโฟน/i, 'iPhone')
      .replace(/\biphone\s*(\d)/gi, 'iPhone $1')
      .replace(/\biphone\b/gi, 'iPhone')
      .replace(/\bipad\b/gi, 'iPad')
      .replace(/promax|โปรแม็กซ์|โปรแมกซ์/gi, ' Pro Max')
      .replace(/\bpro\b|โปร/gi, ' Pro')
      .replace(/\bplus\b|พลัส/gi, ' Plus')
      .replace(/\bultra\b/gi, ' Ultra')
      .replace(/\s+/g, ' ')
      .trim();
    if (!brand) {
      for (const rule of BRAND_RULES) {
        if (rule.pattern.test(model)) {
          brand = rule.brand;
          break;
        }
      }
    }
    detectedFields.push(`รุ่น ${model}`);
  }

  // 6. Detect Installment Plans (on emoji/hashtag-cleaned text)
  const planMap = new Map<number, number>();
  const addPlan = (monthsRaw: string, amountRaw: string) => {
    const months = Number(monthsRaw);
    const amount = parseNumericAmount(amountRaw);
    if (
      Number.isInteger(months) &&
      months >= 2 &&
      months <= 60 &&
      amount !== null &&
      amount >= 150 &&
      amount <= 200000
    ) {
      if (!planMap.has(months)) {
        planMap.set(months, amount);
      }
    }
  };

  let match: RegExpExecArray | null;

  // Pattern A: "ส่ง 3,710 จำนวน 12 เดือน" / "ผ่อน 3,710 นาน 12 เดือน" / "ส่งต่อ 2,020*10เดือน"
  const patternAmountThenMonthsWords =
    /(?:(?:ส่งต่อ|ส่ง|ผ่อน|จ่าย|ชำระ|ค่างวด|เดือนละ|งวดละ)(?:เดือนละ|งวดละ|เพียง|แค่)?\s*)?(?:฿)?\s*(\d{1,3}(?:,\d{3})+|\d{3,6})\s*(?:บาท|บ\.|฿|\.-)?\s*(?:จำนวน|นาน|ระยะเวลา|ทั้งหมด|ผ่อน|ส่ง|\/|\(|x|X|\*)\s*(\d{1,2})\s*(?:เดือน|งวด|ด\.)/gi;
  while ((match = patternAmountThenMonthsWords.exec(cleanForParsing)) !== null) {
    addPlan(match[2], match[1]);
  }

  // Pattern B: amount * months (even without Thai word "เดือน", e.g. "3340*12", "2,020*10เดือน")
  const patternAmountMultiplyMonths =
    /(\d{1,3}(?:,\d{3})+|\d{3,6})\s*(?:บาท|บ\.|฿)?\s*[*xX\/]\s*(\d{1,2})\s*(?:เดือน|งวด|ด\.?|m|months?)?/gi;
  while ((match = patternAmountMultiplyMonths.exec(cleanForParsing)) !== null) {
    const left = parseNumericAmount(match[1]);
    const right = Number(match[2]);
    if (left && left >= 150 && right >= 2 && right <= 60) {
      addPlan(String(right), match[1]);
    }
  }

  // Pattern C: months first -> amount (e.g. "12 เดือน ส่ง 3,710", "ผ่อน 12 งวดๆละ 3,340 บาท", "12ด. 3340")
  const patternMonthsFirst =
    /(?:ผ่อน\s*|ส่ง\s*)?(\d{1,2})\s*(?:เดือน|งวด|ด\.)\s*(?:ๆ?\s*ละ|งวดละ|เดือนละ|ส่ง(?:เดือนละ|งวดละ)?|ผ่อน(?:เดือนละ|งวดละ)?|จ่าย|[*xX:=\-/])*\s*(?:฿)?\s*(\d{1,3}(?:,\d{3})+|\d{3,6})\s*(?:บาท|บ\.|฿|\.-)?/gi;
  while ((match = patternMonthsFirst.exec(cleanForParsing)) !== null) {
    addPlan(match[1], match[2]);
  }

  // Pattern D: line-by-line fallback for lines containing both an amount and "X เดือน/งวด"
  for (const line of lines) {
    if (!/(?:เดือน|งวด|ด\.)/.test(line)) continue;
    const monthsInLine = line.match(/(\d{1,2})\s*(?:เดือน|งวด|ด\.)/);
    const amountsInLine = Array.from(line.matchAll(/(\d{1,3}(?:,\d{3})+|\d{3,6})/g))
      .map((m) => parseNumericAmount(m[1]))
      .filter((v): v is number => v !== null && v >= 150);
    if (monthsInLine && amountsInLine.length === 1) {
      const mVal = Number(monthsInLine[1]);
      if (mVal >= 2 && mVal <= 60 && amountsInLine[0] !== mVal) {
        addPlan(String(mVal), String(amountsInLine[0]));
      }
    }
  }

  const installmentPlans: InstallmentPlanOption[] = Array.from(planMap.entries())
    .map(([months, monthlyPayment]) => ({ months, monthlyPayment }))
    .sort((a, b) => a.months - b.months)
    .slice(0, 8);

  if (installmentPlans.length > 0) {
    detectedFields.push(`ตารางผ่อน ${installmentPlans.length} แผน`);
  }

  // 7. Detect Starting Down Payment (100% Emoji/Icon-Agnostic!)
  // Handles ALL styles:
  // - "⭐️ 1,400 ⭐️ รับเครื่อง" / "💎 1,400 💎 รับเครื่อง" / "1,400 รับเครื่อง"
  // - "วางดาวน์รับเครื่อง ไม่เช็คเครดิตบูโร \n 3,000 บาท"
  // - "ดาวน์เริ่มต้น 4,900 บาท" / "วางดาวน์ 3,000" / "ฟรีดาวน์"
  let startingDownPayment: number | null = null;
  if (/ฟรีดาวน์|ดาวน์\s*0\s*บาท|ไม่ใช้เงินดาวน์/i.test(cleanForParsing)) {
    startingDownPayment = 0;
  }

  if (startingDownPayment === null) {
    const downKeyword =
      /(?:ยอดดาวน์เริ่มต้น|ดาวน์เริ่มต้น|วางดาวน์รับเครื่อง|ดาวน์รับเครื่อง|วางดาวน์|เงินดาวน์|ดาวน์เพียง|ดาวน์แค่|ดาวน์|จ่ายรับเครื่อง|จ่ายวันรับเครื่อง|รับเครื่องเพียง|รับเครื่องแค่|รับเครื่อง|ออกเครื่อง|down(?:\s*payment)?)/i;
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      if (!downKeyword.test(line)) continue;

      const kwMatch = line.match(downKeyword);
      const afterKw = kwMatch && kwMatch.index !== undefined ? line.slice(kwMatch.index + kwMatch[0].length) : line;
      const beforeKw = kwMatch && kwMatch.index !== undefined ? line.slice(0, kwMatch.index) : '';

      // 7a. Number AFTER keyword on same line (e.g. "ดาวน์เริ่มต้น 4,900 บาท" or "รับเครื่อง 1,400")
      const sameLineNum = !isInstallmentLine(afterKw)
        ? afterKw.match(/(?:฿)?\s*(\d{1,3}(?:,\d{3})+|\d{3,6})\s*(?:บาท|บ\.|฿|\.-)?/)
        : null;
      if (sameLineNum && sameLineNum[1]) {
        const val = parseNumericAmount(sameLineNum[1]);
        if (val !== null && !installmentPlans.some((p) => p.monthlyPayment === val)) {
          startingDownPayment = val;
          break;
        }
      }

      // 7b. Number BEFORE keyword on same line (e.g. "1,400 รับเครื่อง" after stripping ANY star/emoji/icon!)
      const beforeLineNum = !isInstallmentLine(beforeKw)
        ? beforeKw.match(/(?:฿)?\s*(\d{1,3}(?:,\d{3})+|\d{3,6})\s*(?:บาท|บ\.|฿|\.-)?\s*$/)
        : null;
      if (beforeLineNum && beforeLineNum[1]) {
        const val = parseNumericAmount(beforeLineNum[1]);
        if (val !== null && !installmentPlans.some((p) => p.monthlyPayment === val)) {
          startingDownPayment = val;
          break;
        }
      }

      // 7c. Multi-line match: check next 1–2 lines (e.g. "วางดาวน์รับเครื่อง\n3,000 บาท")
      for (let offset = 1; offset <= 2 && i + offset < lines.length; offset += 1) {
        const nextLine = lines[i + offset];
        if (isInstallmentLine(nextLine)) break;
        if (/(?:ราคาเต็ม|ราคาสด|เงินสด|ราคาเครื่อง)/i.test(nextLine)) break;
        const nextNum = nextLine.match(/(?:฿)?\s*(\d{1,3}(?:,\d{3})+|\d{3,6})\s*(?:บาท|บ\.|฿|\.-)?/);
        if (nextNum && nextNum[1]) {
          const val = parseNumericAmount(nextNum[1]);
          if (val !== null && !installmentPlans.some((p) => p.monthlyPayment === val)) {
            startingDownPayment = val;
            break;
          }
        }
      }
      if (startingDownPayment !== null) break;
    }
  }

  // 7d. Smart Fallback: if post has installment plans + a standalone short line like "3,000 บาท" or "2,500"
  //     above the installment lines (without explicit keyword), treat it as down payment!
  if (startingDownPayment === null && installmentPlans.length > 0) {
    for (const line of lines) {
      if (isInstallmentLine(line)) break;
      if (/(?:ราคาเต็ม|ราคาสด|เงินสด|ราคาเครื่อง|GB|TB|iPhone|Samsung|Galaxy|OPPO|vivo|Xiaomi|realme|iPad)/i.test(line)) {
        continue;
      }
      const standaloneDown = line.match(/^(?:฿)?\s*(\d{1,3}(?:,\d{3})+|\d{3,5})\s*(?:บาท|บ\.|฿|\.-)?$/);
      if (standaloneDown && standaloneDown[1]) {
        const val = parseNumericAmount(standaloneDown[1]);
        if (val !== null && val >= 300 && val <= 15000 && !installmentPlans.some((p) => p.monthlyPayment === val)) {
          startingDownPayment = val;
          break;
        }
      }
    }
  }

  if (startingDownPayment !== null) {
    detectedFields.push(`ดาวน์ ฿${startingDownPayment.toLocaleString('th-TH')}`);
  }

  // 8. Detect Full Price (Explicit cash price on same line OR next line)
  let fullPrice: number | null = null;
  let fullPriceEstimated = false;
  const priceKeyword =
    /(?:ราคาเต็ม|ราคาสด|ราคาเงินสด|เงินสด|ราคาเครื่อง|ราคาศูนย์|ราคาปกติ|ราคาขาย|ราคาพิเศษ|full\s*price|cash\s*price)/i;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!priceKeyword.test(line)) continue;
    const kwMatch = line.match(priceKeyword);
    const afterKw = kwMatch && kwMatch.index !== undefined ? line.slice(kwMatch.index + kwMatch[0].length) : line;
    const sameLineNum = afterKw.match(/(?:฿)?\s*(\d{1,3}(?:,\d{3})+|\d{4,6})/);
    if (sameLineNum && sameLineNum[1]) {
      const val = parseNumericAmount(sameLineNum[1]);
      if (val !== null && val >= 1500 && val !== startingDownPayment) {
        fullPrice = val;
        break;
      }
    }
    if (i + 1 < lines.length && !isInstallmentLine(lines[i + 1])) {
      const nextNum = lines[i + 1].match(/(?:฿)?\s*(\d{1,3}(?:,\d{3})+|\d{4,6})/);
      if (nextNum && nextNum[1]) {
        const val = parseNumericAmount(nextNum[1]);
        if (val !== null && val >= 1500 && val !== startingDownPayment) {
          fullPrice = val;
          break;
        }
      }
    }
  }

  // Generic "ราคา : 39,900" fallback (making sure not a down payment or installment line)
  if (fullPrice === null) {
    for (const line of lines) {
      if (isInstallmentLine(line) || /ดาวน์|รับเครื่อง/.test(line)) continue;
      const m = line.match(/(?:ราคา|price)\s*[:=\-]?\s*(?:฿)?\s*(\d{1,3}(?:,\d{3})+|\d{4,6})/i);
      if (m && m[1]) {
        const val = parseNumericAmount(m[1]);
        if (val !== null && val >= 1500 && val !== startingDownPayment) {
          fullPrice = val;
          break;
        }
      }
    }
  }

  // Standalone large THB price not equal to down payment or installment amount
  if (fullPrice === null) {
    const standalonePrices: number[] = [];
    for (const line of lines) {
      if (isInstallmentLine(line) || /ดาวน์|รับเครื่อง/.test(line)) continue;
      const thbMatches = line.matchAll(
        /(?:฿\s*(\d{1,3}(?:,\d{3})+|\d{4,6})|(\d{1,3}(?:,\d{3})+|\d{4,6})\s*(?:บาท|บ\.|\.-))/g
      );
      for (const m of thbMatches) {
        const val = parseNumericAmount(m[1] || m[2] || '');
        if (
          val !== null &&
          val >= 5000 &&
          val !== startingDownPayment &&
          !installmentPlans.some((p) => p.monthlyPayment === val)
        ) {
          standalonePrices.push(val);
        }
      }
    }
    if (standalonePrices.length > 0) {
      fullPrice = Math.max(...standalonePrices);
    }
  }

  // If the FB post only shows down payment + installment table (no cash price listed on page),
  // compute a clean estimated total so the form can be saved right away & admin can adjust if desired.
  if (fullPrice === null && installmentPlans.length > 0) {
    const basePlan = installmentPlans[0];
    const down = startingDownPayment ?? 0;
    fullPrice = Math.round((down + basePlan.monthlyPayment * basePlan.months) / 100) * 100;
    fullPriceEstimated = true;
  }

  if (fullPrice !== null) {
    detectedFields.push(
      fullPriceEstimated
        ? `ราคาประมาณการ ฿${fullPrice.toLocaleString('th-TH')} (จากตารางผ่อน)`
        : `ราคาเต็ม ฿${fullPrice.toLocaleString('th-TH')}`
    );
  }

  return {
    brand: brand || 'Smartphone',
    model,
    storage: storage || '128GB',
    color: color || 'ตามสต็อกหน้าร้าน',
    condition,
    fullPrice,
    fullPriceEstimated,
    startingDownPayment,
    installmentPlans,
    description: normalized.slice(0, 1100),
    detectedFields,
  };
}

export function encodeInstallmentPlans(plans: InstallmentPlanOption[]): string[] {
  return plans
    .filter((p) => p.months >= 1 && p.months <= 60 && p.monthlyPayment > 0)
    .slice(0, 8)
    .map((p) => `${Math.round(p.months)}:${Math.round(p.monthlyPayment)}`);
}

export function decodeInstallmentPlans(encoded?: string[]): InstallmentPlanOption[] {
  if (!Array.isArray(encoded)) return [];
  const results: InstallmentPlanOption[] = [];
  for (const raw of encoded) {
    const parts = String(raw).split(':');
    if (parts.length !== 2) continue;
    const months = Number(parts[0]);
    const monthlyPayment = Number(parts[1]);
    if (Number.isInteger(months) && months >= 1 && months <= 60 && Number.isFinite(monthlyPayment) && monthlyPayment > 0) {
      results.push({ months, monthlyPayment: Math.round(monthlyPayment) });
    }
  }
  return results.sort((a, b) => a.months - b.months);
}

/**
 * Standard Thai Mobile Shop Installment Formula:
 * Financed = max(0, Price - DownPayment)
 * TotalInterest = round(Financed * (interestRatePercent / 100) * months)
 * TotalPayable = Financed + TotalInterest
 * MonthlyPayment = ceil(TotalPayable / months)
 */
export function calculateInstallmentQuote(
  phonePrice: number,
  downPayment: number,
  interestRatePercent: number,
  totalInstallments: number
): InstallmentQuote {
  const safePrice = Math.max(0, Math.round(Number(phonePrice) || 0));
  const safeDown = Math.min(safePrice, Math.max(0, Math.round(Number(downPayment) || 0)));
  const safeRate = Math.min(100, Math.max(0, Number(interestRatePercent) || 0));
  const safeMonths = Math.min(60, Math.max(1, Math.round(Number(totalInstallments) || 1)));

  const financedAmount = Math.max(0, safePrice - safeDown);
  const totalInterest = Math.round(financedAmount * (safeRate / 100) * safeMonths);
  const totalPayable = financedAmount + totalInterest;
  const monthlyPayment = totalPayable > 0 ? Math.ceil(totalPayable / safeMonths) : 1;

  return {
    phonePrice: safePrice,
    downPayment: safeDown,
    financedAmount,
    interestRatePercent: Number(safeRate.toFixed(2)),
    totalInstallments: safeMonths,
    totalInterest,
    totalPayable,
    monthlyPayment,
  };
}

export function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addMonthsToDateString(yyyyMmDd: string, monthsToAdd: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(yyyyMmDd);
  if (!match) return getTodayDateString();
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const day = Number(match[3]);

  const targetMonthTotal = year * 12 + monthIndex + monthsToAdd;
  const targetYear = Math.floor(targetMonthTotal / 12);
  const targetMonth = targetMonthTotal % 12;
  const lastDayOfTargetMonth = new Date(targetYear, targetMonth + 1, 0).getDate();
  const clampedDay = Math.min(day, lastDayOfTargetMonth);

  return `${targetYear}-${String(targetMonth + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

export function formatThaiDate(yyyyMmDd: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(yyyyMmDd);
  if (!match) return yyyyMmDd;
  const yearBe = Number(match[1]) + 543;
  const monthsTh = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  const monthLabel = monthsTh[Number(match[2]) - 1] || match[2];
  return `${Number(match[3])} ${monthLabel} ${yearBe}`;
}

export function computeContractDueStatus(
  contract: Pick<InstallmentContractRecord, 'status' | 'nextDueDate' | 'remainingBalance' | 'paidInstallments' | 'totalInstallments'>,
  todayStr: string = getTodayDateString()
): { dueStatus: InstallmentDueStatus; daysDiff: number } {
  if (
    contract.status === 'completed' ||
    contract.remainingBalance <= 0 ||
    contract.paidInstallments >= contract.totalInstallments
  ) {
    return { dueStatus: 'completed', daysDiff: 0 };
  }

  const todayMs = Date.parse(`${todayStr}T00:00:00Z`);
  const dueMs = Date.parse(`${contract.nextDueDate}T00:00:00Z`);
  if (!Number.isFinite(todayMs) || !Number.isFinite(dueMs)) {
    return { dueStatus: 'normal', daysDiff: 0 };
  }

  const daysDiff = Math.round((dueMs - todayMs) / (1000 * 60 * 60 * 24));
  if (daysDiff < 0) return { dueStatus: 'overdue', daysDiff };
  if (daysDiff === 0) return { dueStatus: 'due_today', daysDiff: 0 };
  if (daysDiff <= 5) return { dueStatus: 'due_soon', daysDiff };
  return { dueStatus: 'normal', daysDiff };
}

export function formatThb(amount: number): string {
  return new Intl.NumberFormat('th-TH', {
    style: 'currency',
    currency: 'THB',
    maximumFractionDigits: 0,
  }).format(Math.round(Number(amount) || 0));
}

export function getPhoneGallery(phone: { imageUrl?: string; imageUrls?: string[] }): string[] {
  const seen = new Set<string>();
  const list: string[] = [];
  if (Array.isArray(phone.imageUrls)) {
    for (const u of phone.imageUrls) {
      const clean = (u || '').trim();
      if (clean && !seen.has(clean)) {
        seen.add(clean);
        list.push(clean);
      }
    }
  }
  const cover = (phone.imageUrl || '').trim();
  if (cover && !seen.has(cover)) {
    list.unshift(cover);
  }
  return list.slice(0, 6);
}

/**
 * Compresses an uploaded or clipboard-pasted image File/Blob into a clean Base64 JPEG data URL
 * safely under 115KB so up to 6 gallery images persist comfortably within Firestore's 1MB document limit.
 */
export async function compressImageToBase64(
  fileOrBlob: Blob,
  maxDimension = 680,
  maxChars = 115_000
): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพได้'));
    reader.readAsDataURL(fileOrBlob);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('รูปแบบรูปภาพไม่ถูกต้อง'));
    image.src = dataUrl;
  });

  const scale = Math.min(1, maxDimension / Math.max(img.width || 1, img.height || 1));
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  let quality = 0.78;
  let output = canvas.toDataURL('image/jpeg', quality);
  while (output.length > maxChars && quality > 0.3) {
    quality -= 0.1;
    output = canvas.toDataURL('image/jpeg', quality);
  }

  return output;
}
