import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas-pro';

export interface ExcelSummaryRow {
  label: string;
  value: string | number;
}

export interface ReportExcelSheet {
  sheetName: string;
  title: string;
  metaLines?: string[];
  summaryRows?: ExcelSummaryRow[];
  headers: string[];
  rows: (string | number)[][];
  totalsRow?: (string | number)[];
}

export interface GeneratedExportFile {
  blob: Blob;
  filename: string;
  mimeType: string;
}

function buildWorksheetFromSheetSpec(spec: ReportExcelSheet): XLSX.WorkSheet {
  const aoa: (string | number)[][] = [
    [spec.title],
    ...(spec.metaLines ?? []).map((line) => [line]),
  ];

  if (spec.metaLines && spec.metaLines.length > 0) {
    aoa.push([]);
  }

  if (spec.summaryRows && spec.summaryRows.length > 0) {
    aoa.push(['ملخص المؤشرات', 'القيمة']);
    spec.summaryRows.forEach((s) => aoa.push([s.label, s.value]));
    aoa.push([]);
  }

  aoa.push(spec.headers);
  spec.rows.forEach((r) => aoa.push(r));

  if (spec.totalsRow && spec.totalsRow.length > 0) {
    aoa.push(spec.totalsRow);
  }

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!views'] = [{ rightToLeft: true }];

  const allTableRows = [
    spec.headers,
    ...spec.rows,
    ...(spec.totalsRow ? [spec.totalsRow] : []),
  ];
  const colCount = Math.max(2, ...allTableRows.map((r) => r.length));

  ws['!cols'] = Array.from({ length: colCount }, (_, colIdx) => {
    const maxLen = allTableRows.reduce(
      (max, row) => Math.max(max, String(row[colIdx] ?? '').length),
      0
    );
    const summaryLen =
      colIdx < 2 && spec.summaryRows
        ? spec.summaryRows.reduce(
            (max, s) => Math.max(max, String(colIdx === 0 ? s.label : s.value).length),
            0
          )
        : 0;
    const width = Math.min(50, Math.max(14, Math.max(maxLen, summaryLen) + 6));
    return { wch: width };
  });

  return ws;
}

export function buildReportWorkbook(options: {
  sheetName: string;
  title: string;
  metaLines: string[];
  summaryRows: ExcelSummaryRow[];
  headers: string[];
  rows: (string | number)[][];
  totalsRow?: (string | number)[];
  extraSheets?: ReportExcelSheet[];
}): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  wb.Workbook = { Views: [{ RTL: true }] };

  const usedNames = new Set<string>();
  const registerSheet = (spec: ReportExcelSheet) => {
    const baseName =
      spec.sheetName.replace(/[\\/?*[\]:]/g, '').trim().slice(0, 28) || 'التقرير';
    let candidate = baseName;
    let counter = 2;
    while (usedNames.has(candidate)) {
      candidate = `${baseName.slice(0, 25)} (${counter})`;
      counter++;
    }
    usedNames.add(candidate);
    const ws = buildWorksheetFromSheetSpec(spec);
    XLSX.utils.book_append_sheet(wb, ws, candidate);
  };

  registerSheet({
    sheetName: options.sheetName,
    title: options.title,
    metaLines: options.metaLines,
    summaryRows: options.summaryRows,
    headers: options.headers,
    rows: options.rows,
    totalsRow: options.totalsRow,
  });

  if (options.extraSheets) {
    options.extraSheets.forEach(registerSheet);
  }

  return wb;
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function downloadReportExcel(options: {
  filename: string;
  sheetName: string;
  title: string;
  metaLines: string[];
  summaryRows: ExcelSummaryRow[];
  headers: string[];
  rows: (string | number)[][];
  totalsRow?: (string | number)[];
  extraSheets?: ReportExcelSheet[];
}): GeneratedExportFile {
  const wb = buildReportWorkbook(options);
  const arrayBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const mimeType =
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const blob = new Blob([arrayBuffer], { type: mimeType });
  const finalFilename = options.filename.endsWith('.xlsx')
    ? options.filename
    : `${options.filename}.xlsx`;

  triggerBlobDownload(blob, finalFilename);

  return {
    blob,
    filename: finalFilename,
    mimeType,
  };
}

/** Renders crisp RTL Arabic header/footer text as PNG using browser Canvas font shaping */
function renderArabicBannerCanvas(
  widthPx: number,
  heightPx: number,
  draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void
): string {
  const canvas = document.createElement('canvas');
  canvas.width = widthPx;
  canvas.height = heightPx;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  draw(ctx, widthPx, heightPx);
  return canvas.toDataURL('image/png');
}

// Enhanced PDF export with crisp RTL Arabic header/footer canvas rendering and multi-page slicing
export async function downloadReportPdfFromElement(
  element: HTMLElement,
  filename: string,
  options?: {
    title?: string;
    subtitle?: string;
    dateLabel?: string;
    pageSize?: 'a4' | 'a3' | 'letter';
    orientation?: 'portrait' | 'landscape';
    margins?: { top: number; bottom: number; left: number; right: number };
  }
): Promise<GeneratedExportFile> {
  const title = options?.title || 'صندوق الإشراف – ذوي محسن';
  const subtitle = options?.subtitle || '';
  const dateLabel = options?.dateLabel || new Date().toLocaleDateString('ar-SA');
  const pageSize = options?.pageSize || 'a4';
  const orientation = options?.orientation || 'portrait';
  const margins = options?.margins || { top: 20, bottom: 16, left: 12, right: 12 };

  const originalDir = element.dir;
  const originalStyle = element.style.cssText;
  element.dir = 'rtl';
  element.style.cssText = `${originalStyle}; direction: rtl;`;

  try {
    const captureWidth = Math.max(element.scrollWidth, 920);
    const canvas = await html2canvas(element, {
      scale: 2,
      useCORS: true,
      backgroundColor: '#ffffff',
      logging: false,
      width: captureWidth,
      windowWidth: captureWidth,
    });

    if (canvas.width === 0 || canvas.height === 0) {
      throw new Error('تعذر التقاط محتوى التقرير للطباعة');
    }

    const pdf = new jsPDF({
      orientation,
      unit: 'mm',
      format: pageSize,
    });

    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const contentWidth = pageWidth - margins.left - margins.right;
    const availableHeightMm = pageHeight - margins.top - margins.bottom;

    // Slice source canvas into exact page-sized chunks to avoid bleeding across header/footer margins
    const pxPerMm = canvas.width / contentWidth;
    const sliceHeightPx = Math.max(1, Math.floor(availableHeightMm * pxPerMm));
    const totalPages = Math.max(1, Math.ceil(canvas.height / sliceHeightPx));

    const headerHeightMm = 14;
    const footerHeightMm = 10;

    const addArabicHeaderFooter = (pageNum: number, pagesTotal: number) => {
      const headerImg = renderArabicBannerCanvas(1400, 96, (ctx, w, h) => {
        ctx.fillStyle = '#EAF3FC';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#123B70';
        ctx.fillRect(0, h - 4, w, 4);

        ctx.direction = 'rtl';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#123B70';
        ctx.font = '700 28px "Cairo", "IBM Plex Sans Arabic", sans-serif';
        ctx.fillText(title, w - 36, subtitle ? h * 0.38 : h * 0.5);

        if (subtitle) {
          ctx.fillStyle = '#2878C8';
          ctx.font = '600 21px "IBM Plex Sans Arabic", "Cairo", sans-serif';
          ctx.fillText(subtitle, w - 36, h * 0.72);
        }

        ctx.textAlign = 'left';
        ctx.fillStyle = '#4A5568';
        ctx.font = '500 21px "IBM Plex Sans Arabic", "Cairo", sans-serif';
        ctx.fillText(dateLabel, 36, h * 0.52);
      });

      if (headerImg) {
        pdf.addImage(headerImg, 'PNG', 0, 0, pageWidth, headerHeightMm, undefined, 'FAST');
      }

      const footerImg = renderArabicBannerCanvas(1400, 64, (ctx, w, h) => {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#CBD5E1';
        ctx.fillRect(36, 4, w - 72, 2);

        ctx.direction = 'rtl';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#4A5568';
        ctx.font = '600 20px "IBM Plex Sans Arabic", "Cairo", sans-serif';

        ctx.textAlign = 'right';
        ctx.fillText('صندوق الإشراف – ذوي محسن', w - 36, h * 0.58);

        ctx.textAlign = 'left';
        ctx.fillText(`صفحة ${pageNum} من ${pagesTotal}`, 36, h * 0.58);
      });

      if (footerImg) {
        pdf.addImage(
          footerImg,
          'PNG',
          0,
          pageHeight - footerHeightMm - 1,
          pageWidth,
          footerHeightMm,
          undefined,
          'FAST'
        );
      }
    };

    for (let pageIdx = 0; pageIdx < totalPages; pageIdx++) {
      if (pageIdx > 0) {
        pdf.addPage();
      }
      const sourceY = pageIdx * sliceHeightPx;
      const actualSliceHeightPx = Math.min(sliceHeightPx, canvas.height - sourceY);

      const pageCanvas = document.createElement('canvas');
      pageCanvas.width = canvas.width;
      pageCanvas.height = actualSliceHeightPx;
      const pageCtx = pageCanvas.getContext('2d');
      if (pageCtx) {
        pageCtx.fillStyle = '#FFFFFF';
        pageCtx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
        pageCtx.drawImage(
          canvas,
          0,
          sourceY,
          canvas.width,
          actualSliceHeightPx,
          0,
          0,
          canvas.width,
          actualSliceHeightPx
        );
      }

      const sliceMmHeight = actualSliceHeightPx / pxPerMm;
      const sliceDataUrl = pageCanvas.toDataURL('image/png', 0.95);
      pdf.addImage(
        sliceDataUrl,
        'PNG',
        margins.left,
        margins.top,
        contentWidth,
        sliceMmHeight,
        undefined,
        'FAST'
      );

      addArabicHeaderFooter(pageIdx + 1, totalPages);
    }

    const finalFilename = filename.endsWith('.pdf') ? filename : `${filename}.pdf`;
    const blob = pdf.output('blob');
    triggerBlobDownload(blob, finalFilename);

    return {
      blob,
      filename: finalFilename,
      mimeType: 'application/pdf',
    };
  } finally {
    element.dir = originalDir || 'rtl';
    element.style.cssText = originalStyle;
  }
}