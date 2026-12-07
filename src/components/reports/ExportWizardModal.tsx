import React, { useMemo } from 'react';
import {
  FileText,
  FileSpreadsheet,
  Check,
  CheckSquare,
  Square,
  SlidersHorizontal,
  Eye,
  ChevronRight,
  ChevronLeft,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Download,
  Share2,
  Printer,
  RotateCcw,
} from 'lucide-react';
import { Modal } from '../ui/SharedUI';
import {
  Group,
  Member,
  ReportType,
  YearConfig,
} from '../../types';
import { GeneratedExportFile } from '../../utils/exportReports';

export type ExportFormat = 'pdf' | 'excel';
export type PdfOrientation = 'portrait' | 'landscape';
export type ExportProcessState = 'idle' | 'loading' | 'success' | 'error';

export interface ExportFieldOption {
  id: string;
  label: string;
  category:
    | 'بيانات الأعضاء'
    | 'الاشتراكات والسداد'
    | 'البيانات المالية'
    | 'المجموعات'
    | 'القطات'
    | 'معونة الزواج';
  defaultSelected?: boolean;
}

export function getExportFieldsForReport(
  reportType: ReportType,
  isGroupLeader: boolean
): ExportFieldOption[] {
  if (reportType === 'comprehensive') {
    const list: ExportFieldOption[] = [
      { id: 'fin_kpis', label: 'الملخص الإحصائي العام', category: 'البيانات المالية', defaultSelected: true },
      { id: 'fin_revenue', label: 'إجمالي الإيرادات والاشتراكات', category: 'البيانات المالية', defaultSelected: true },
      { id: 'fin_overdue', label: 'المتأخرات والمستحقات المتبقية', category: 'الاشتراكات والسداد', defaultSelected: true },
      { id: 'subs_monthly_overview', label: 'ملخص الالتزام بالأشهر الاثني عشر', category: 'الاشتراكات والسداد', defaultSelected: false },
      { id: 'members_roster', label: 'كشف بيانات الأعضاء المشمولين', category: 'بيانات الأعضاء', defaultSelected: false },
      { id: 'groups_summary', label: 'ملخص المجموعات ورؤسائها', category: 'المجموعات', defaultSelected: false },
    ];
    if (!isGroupLeader) {
      list.splice(
        3,
        0,
        { id: 'fin_expenses', label: 'إجمالي المصروفات وصافي الرصيد', category: 'البيانات المالية', defaultSelected: true },
        { id: 'fin_expense_details', label: 'تفاصيل عمليات الصرف المسجلة', category: 'البيانات المالية', defaultSelected: true },
        { id: 'fin_cash_summary', label: 'ملخص حركة الصندوق', category: 'البيانات المالية', defaultSelected: true },
        { id: 'qittat_summary', label: 'ملخص متحصلات القطات', category: 'القطات', defaultSelected: true },
        { id: 'marriage_summary', label: 'ملخص معونة الزواج المصروفة', category: 'معونة الزواج', defaultSelected: true }
      );
    }
    return list;
  }

  if (reportType === 'members' || reportType === 'annual-subs' || reportType === 'overdue') {
    return [
      { id: 'mem_name', label: 'أسماء الأعضاء', category: 'بيانات الأعضاء', defaultSelected: true },
      { id: 'mem_national_id', label: 'أرقام الهوية', category: 'بيانات الأعضاء', defaultSelected: true },
      { id: 'mem_birth_date', label: 'تواريخ الميلاد', category: 'بيانات الأعضاء', defaultSelected: false },
      { id: 'mem_group', label: 'المجموعات', category: 'بيانات الأعضاء', defaultSelected: true },
      { id: 'mem_join_date', label: 'تاريخ الانضمام', category: 'بيانات الأعضاء', defaultSelected: false },
      { id: 'sub_year', label: 'السنة المالية', category: 'الاشتراكات والسداد', defaultSelected: true },
      { id: 'sub_founding', label: 'رسوم التأسيس', category: 'الاشتراكات والسداد', defaultSelected: reportType !== 'overdue' },
      { id: 'sub_monthly', label: 'الاشتراكات الشهرية (الإجمالي)', category: 'الاشتراكات والسداد', defaultSelected: reportType !== 'overdue' },
      { id: 'sub_months_12', label: 'تفصيل الأشهر الاثني عشر', category: 'الاشتراكات والسداد', defaultSelected: false },
      { id: 'sub_due', label: 'المبالغ المطلوبة', category: 'الاشتراكات والسداد', defaultSelected: true },
      { id: 'sub_paid', label: 'المبالغ المدفوعة', category: 'الاشتراكات والسداد', defaultSelected: true },
      { id: 'sub_remaining', label: 'المبالغ المتبقية', category: 'الاشتراكات والسداد', defaultSelected: true },
      { id: 'sub_status', label: 'حالة السداد / المتأخرات', category: 'الاشتراكات والسداد', defaultSelected: true },
    ];
  }

  if (reportType === 'member-statement') {
    const list: ExportFieldOption[] = [
      { id: 'stmt_member_info', label: 'بيانات العضو (الاسم، الهوية، الميلاد، الانضمام)', category: 'بيانات الأعضاء', defaultSelected: true },
      { id: 'stmt_group', label: 'المجموعة التابع لها', category: 'المجموعات', defaultSelected: true },
      { id: 'stmt_subs_annual', label: 'الاشتراكات السنوية ورسوم التأسيس', category: 'الاشتراكات والسداد', defaultSelected: true },
      { id: 'stmt_months_12', label: 'تفصيل الأشهر الاثني عشر', category: 'الاشتراكات والسداد', defaultSelected: true },
      { id: 'stmt_payments', label: 'تفاصيل الدفعات وسندات السداد', category: 'الاشتراكات والسداد', defaultSelected: true },
      { id: 'stmt_previous_years', label: 'السنوات السابقة والرصيد التراكمي', category: 'الاشتراكات والسداد', defaultSelected: true },
    ];
    if (!isGroupLeader) {
      list.push(
        { id: 'stmt_qittat', label: 'مشاركات القطات ونصيب العضو', category: 'القطات', defaultSelected: true },
        { id: 'stmt_marriage', label: 'سجلات معونة الزواج وحالات الصرف', category: 'معونة الزواج', defaultSelected: true }
      );
    }
    return list;
  }

  if (reportType === 'groups') {
    return [
      { id: 'grp_name', label: 'أسماء المجموعات', category: 'المجموعات', defaultSelected: true },
      { id: 'grp_leader', label: 'رؤساء المجموعات', category: 'المجموعات', defaultSelected: true },
      { id: 'grp_members_count', label: 'عدد الأعضاء في كل مجموعة', category: 'المجموعات', defaultSelected: true },
      { id: 'grp_members_list', label: 'قائمة الأعضاء التابعين لكل مجموعة', category: 'المجموعات', defaultSelected: false },
      { id: 'grp_due', label: 'المبالغ المطلوبة', category: 'الاشتراكات والسداد', defaultSelected: true },
      { id: 'grp_paid', label: 'المبالغ المدفوعة', category: 'الاشتراكات والسداد', defaultSelected: true },
      { id: 'grp_remaining', label: 'المبالغ المتبقية', category: 'الاشتراكات والسداد', defaultSelected: true },
      { id: 'grp_overdue_count', label: 'عدد المتأخرين', category: 'الاشتراكات والسداد', defaultSelected: true },
    ];
  }

  if (reportType === 'monthly-subs') {
    return [
      { id: 'mon_name', label: 'الأشهر الاثنا عشر', category: 'الاشتراكات والسداد', defaultSelected: true },
      { id: 'mon_fee', label: 'قيمة الاشتراك الشهري', category: 'الاشتراكات والسداد', defaultSelected: true },
      { id: 'mon_paid_cnt', label: 'عدد المسددين', category: 'الاشتراكات والسداد', defaultSelected: true },
      { id: 'mon_unpaid_cnt', label: 'المتأخرون والسداد الجزئي', category: 'الاشتراكات والسداد', defaultSelected: true },
      { id: 'mon_rate', label: 'نسبة الالتزام الشهرية', category: 'الاشتراكات والسداد', defaultSelected: true },
      { id: 'mon_members_breakdown', label: 'كشف تفصيل الأشهر الاثني عشر للأعضاء', category: 'بيانات الأعضاء', defaultSelected: false },
    ];
  }

  if (reportType === 'payments') {
    return [
      { id: 'pay_member', label: 'أسماء الأعضاء', category: 'بيانات الأعضاء', defaultSelected: true },
      { id: 'pay_national_id', label: 'أرقام الهوية', category: 'بيانات الأعضاء', defaultSelected: false },
      { id: 'pay_group', label: 'المجموعات', category: 'المجموعات', defaultSelected: true },
      { id: 'pay_year', label: 'السنة المالية', category: 'الاشتراكات والسداد', defaultSelected: true },
      { id: 'pay_due', label: 'المبالغ المطلوبة', category: 'الاشتراكات والسداد', defaultSelected: true },
      { id: 'pay_amount', label: 'المبالغ المدفوعة', category: 'الاشتراكات والسداد', defaultSelected: true },
      { id: 'pay_remaining', label: 'المبالغ المتبقية', category: 'الاشتراكات والسداد', defaultSelected: true },
      { id: 'pay_details', label: 'تفاصيل الدفعات (البيان، الطريقة، التاريخ، الحالة)', category: 'الاشتراكات والسداد', defaultSelected: true },
    ];
  }

  if (reportType === 'expenses') {
    return [
      { id: 'exp_op', label: 'رقم العملية', category: 'البيانات المالية', defaultSelected: true },
      { id: 'exp_title_cat', label: 'عنوان المصروف والتصنيف', category: 'البيانات المالية', defaultSelected: true },
      { id: 'exp_year', label: 'السنة المالية', category: 'البيانات المالية', defaultSelected: true },
      { id: 'exp_amount', label: 'المبلغ المصروف', category: 'البيانات المالية', defaultSelected: true },
      { id: 'exp_balances', label: 'ملخص حركة الصندوق (الرصيد قبل/بعد)', category: 'البيانات المالية', defaultSelected: true },
      { id: 'exp_date_notes', label: 'تاريخ الصرف والملاحظات', category: 'البيانات المالية', defaultSelected: true },
    ];
  }

  if (reportType === 'qittat') {
    return [
      { id: 'qit_name', label: 'اسم القطة والسبب', category: 'القطات', defaultSelected: true },
      { id: 'qit_date', label: 'تاريخ الإنشاء', category: 'القطات', defaultSelected: true },
      { id: 'qit_total', label: 'المبلغ الإجمالي', category: 'القطات', defaultSelected: true },
      { id: 'qit_paid_rem', label: 'المبالغ المدفوعة والمتبقية والحالة', category: 'القطات', defaultSelected: true },
      { id: 'qit_participants', label: 'أسماء المشاركين ونصيب كل مشارك وتفاصيل السداد', category: 'القطات', defaultSelected: true },
    ];
  }

  // marriage-aid
  return [
    { id: 'ma_beneficiary', label: 'أسماء المستفيدين', category: 'معونة الزواج', defaultSelected: true },
    { id: 'ma_national_id', label: 'أرقام الهوية', category: 'بيانات الأعضاء', defaultSelected: true },
    { id: 'ma_amount', label: 'المبالغ', category: 'معونة الزواج', defaultSelected: true },
    { id: 'ma_dates', label: 'تواريخ الاستحقاق والصرف', category: 'معونة الزواج', defaultSelected: true },
    { id: 'ma_status', label: 'حالات الصرف والملاحظات', category: 'معونة الزواج', defaultSelected: true },
  ];
}

export function getDefaultFieldIds(
  reportType: ReportType,
  isGroupLeader: boolean
): string[] {
  return getExportFieldsForReport(reportType, isGroupLeader)
    .filter((f) => f.defaultSelected !== false)
    .map((f) => f.id);
}

interface ExportWizardModalProps {
  isOpen: boolean;
  onClose: () => void;
  step: 1 | 2 | 3 | 4;
  onStepChange: (step: 1 | 2 | 3 | 4) => void;
  format: ExportFormat;
  onFormatChange: (format: ExportFormat) => void;
  pdfOrientation: PdfOrientation;
  onPdfOrientationChange: (orientation: PdfOrientation) => void;
  selectedFieldIds: string[];
  onSelectedFieldIdsChange: (ids: string[]) => void;
  reportOptions: { id: ReportType; label: string }[];
  reportType: ReportType;
  onReportTypeChange: (type: ReportType) => void;
  selectedYear: number | 'all';
  onYearChange: (year: number | 'all') => void;
  yearConfigs: YearConfig[];
  effectiveGroupId: string;
  onGroupChange: (groupId: string) => void;
  groups: Group[];
  isGroupLeader: boolean;
  selectedMemberId: string;
  onMemberChange: (memberId: string) => void;
  members: Member[];
  statusFilter: string;
  onStatusFilterChange: (status: string) => void;
  fromDate: string;
  onFromDateChange: (val: string) => void;
  toDate: string;
  onToDateChange: (val: string) => void;
  scopedMembersCount: number;
  scopedRecordsCount: number;
  processState: ExportProcessState;
  errorMessage: string;
  generatedFile: GeneratedExportFile | null;
  onConfirmExport: () => void;
  onRedownload: () => void;
  onShareFile: () => Promise<string | null>;
  onPrintFallback: () => void;
  onResetState: () => void;
}

const STEP_LABELS: { num: 1 | 2 | 3 | 4; title: string }[] = [
  { num: 1, title: 'النوع' },
  { num: 2, title: 'المحتوى' },
  { num: 3, title: 'التصفية' },
  { num: 4, title: 'المعاينة' },
];

export function ExportWizardModal({
  isOpen,
  onClose,
  step,
  onStepChange,
  format,
  onFormatChange,
  pdfOrientation,
  onPdfOrientationChange,
  selectedFieldIds,
  onSelectedFieldIdsChange,
  reportOptions,
  reportType,
  onReportTypeChange,
  selectedYear,
  onYearChange,
  yearConfigs,
  effectiveGroupId,
  onGroupChange,
  groups,
  isGroupLeader,
  selectedMemberId,
  onMemberChange,
  members,
  statusFilter,
  onStatusFilterChange,
  fromDate,
  onFromDateChange,
  toDate,
  onToDateChange,
  scopedMembersCount,
  scopedRecordsCount,
  processState,
  errorMessage,
  generatedFile,
  onConfirmExport,
  onRedownload,
  onShareFile,
  onPrintFallback,
  onResetState,
}: ExportWizardModalProps) {
  const [shareNote, setShareNote] = React.useState('');

  const availableFields = useMemo(
    () => getExportFieldsForReport(reportType, isGroupLeader),
    [reportType, isGroupLeader]
  );

  const groupedFields = useMemo(() => {
    const map = new Map<ExportFieldOption['category'], ExportFieldOption[]>();
    availableFields.forEach((f) => {
      const existing = map.get(f.category) ?? [];
      existing.push(f);
      map.set(f.category, existing);
    });
    return Array.from(map.entries());
  }, [availableFields]);

  const activeFieldCount = useMemo(
    () => availableFields.filter((f) => selectedFieldIds.includes(f.id)).length,
    [availableFields, selectedFieldIds]
  );

  const activeReportLabel =
    reportOptions.find((r) => r.id === reportType)?.label ?? 'التقرير المالي';

  const selectedGroupName =
    effectiveGroupId === 'all'
      ? 'جميع المجموعات'
      : groups.find((g) => g.id === effectiveGroupId)?.name ?? 'مجموعة محددة';

  const selectedMemberName =
    selectedMemberId === 'all'
      ? 'جميع الأعضاء'
      : members.find((m) => m.id === selectedMemberId)?.name ?? 'عضو محدد';

  const toggleField = (id: string) => {
    if (selectedFieldIds.includes(id)) {
      onSelectedFieldIdsChange(selectedFieldIds.filter((item) => item !== id));
    } else {
      onSelectedFieldIdsChange([...selectedFieldIds, id]);
    }
  };

  const selectAllFields = () => {
    onSelectedFieldIdsChange(availableFields.map((f) => f.id));
  };

  const deselectAllFields = () => {
    onSelectedFieldIdsChange([]);
  };

  const handleCloseAttempt = () => {
    if (processState === 'loading') return;
    setShareNote('');
    onClose();
  };

  const formatSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} بايت`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} كيلوبايت`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} ميجابايت`;
  };

  const handleShareClick = async () => {
    setShareNote('');
    const note = await onShareFile();
    if (note) setShareNote(note);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleCloseAttempt}
      title="تصدير التقرير وإعداد المحتوى"
      subtitle="حدد صيغة الملف، البيانات المطلوب تضمينها، ونطاق التصفية قبل الإنشاء"
      size="lg"
    >
      {/* Loading State */}
      {processState === 'loading' && (
        <div className="py-10 px-4 text-center space-y-4">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-[#EAF3FC] text-[#2878C8] flex items-center justify-center">
            <Loader2 className="w-8 h-8 animate-spin" />
          </div>
          <div className="space-y-1.5">
            <h3 className="text-base sm:text-lg font-bold text-[#172B45]">
              جاري تجهيز الملف، يرجى الانتظار...
            </h3>
            <p className="text-xs sm:text-sm text-[#5A687A] max-w-sm mx-auto leading-relaxed">
              يتم تنسيق {format === 'pdf' ? 'وثيقة PDF' : 'جداول Excel'} حسب اختياراتك لـ «{activeReportLabel}».
            </p>
          </div>
        </div>
      )}

      {/* Success State */}
      {processState === 'success' && generatedFile && (
        <div className="py-6 px-2 space-y-5">
          <div className="p-4 sm:p-5 rounded-2xl bg-[#16A36A]/10 border border-[#16A36A]/25 text-center space-y-2.5">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-[#16A36A] text-white flex items-center justify-center">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <h3 className="text-base sm:text-lg font-bold text-[#127C51]">
              تم تجهيز الملف بنجاح
            </h3>
            <p className="text-xs sm:text-sm text-[#172B45] leading-relaxed">
              أصبح الملف جاهزاً وتم بدء تنزيله على جهازك.
            </p>
            <div className="pt-2 text-xs text-[#4A5568] space-y-1 tabular-nums">
              <div className="font-bold text-[#172B45] break-all">{generatedFile.filename}</div>
              <div>
                النوع: {format === 'pdf' ? 'PDF' : 'Excel (.xlsx)'} · الحجم: {formatSize(generatedFile.blob.size)}
              </div>
            </div>
          </div>

          {shareNote && (
            <div className="p-3 rounded-xl bg-[#EAF3FC] border border-[#2878C8]/25 text-xs text-[#123B70] font-medium text-center">
              {shareNote}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onRedownload}
              className="min-h-[44px] px-4 rounded-xl bg-[#2878C8] hover:bg-[#123B70] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>حفظ / تنزيل الملف</span>
            </button>

            <button
              type="button"
              onClick={handleShareClick}
              className="min-h-[44px] px-4 rounded-xl bg-white border border-slate-200 hover:border-[#2878C8] text-[#172B45] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Share2 className="w-4 h-4 text-[#2878C8] shrink-0" />
              <span>مشاركة الملف</span>
            </button>

            {format === 'pdf' && (
              <button
                type="button"
                onClick={onPrintFallback}
                className="min-h-[44px] px-4 rounded-xl bg-[#F8FAFC] border border-slate-200 hover:border-[#2878C8] text-[#172B45] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Printer className="w-4 h-4 text-[#123B70] shrink-0" />
                <span>فتح للطباعة</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setShareNote('');
                onResetState();
              }}
              className={`min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#172B45] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                format === 'pdf' ? '' : 'sm:col-span-2'
              }`}
            >
              <RotateCcw className="w-4 h-4 shrink-0" />
              <span>تصدير ملف آخر</span>
            </button>
          </div>
        </div>
      )}

      {/* Error State */}
      {processState === 'error' && (
        <div className="py-6 px-2 space-y-5">
          <div className="p-4 sm:p-5 rounded-2xl bg-[#DC5555]/10 border border-[#DC5555]/25 text-center space-y-2.5">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-[#DC5555] text-white flex items-center justify-center">
              <AlertCircle className="w-8 h-8" />
            </div>
            <h3 className="text-base sm:text-lg font-bold text-[#B83838]">
              تعذر إتمام التصدير
            </h3>
            <p className="text-xs sm:text-sm text-[#172B45] leading-relaxed">
              {errorMessage || 'حدث خطأ أثناء تجهيز الملف، ولم يتم إنشاء أي ملف.'}
            </p>
          </div>

          <div className="flex flex-col-reverse sm:flex-row gap-2.5 sm:justify-end">
            <button
              type="button"
              onClick={onResetState}
              className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-sm font-semibold text-[#172B45] cursor-pointer"
            >
              تعديل الخيارات
            </button>
            <button
              type="button"
              onClick={onConfirmExport}
              className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-[#2878C8] hover:bg-[#123B70] text-sm font-semibold text-white inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>إعادة المحاولة</span>
            </button>
          </div>
        </div>
      )}

      {/* Wizard Steps (1 to 4) */}
      {processState === 'idle' && (
        <div className="space-y-5">
          {/* Stepper Indicator */}
          <div className="grid grid-cols-4 gap-1.5 sm:gap-2" role="tablist" aria-label="خطوات التصدير">
            {STEP_LABELS.map((item) => {
              const isCurrent = step === item.num;
              const isDone = step > item.num;
              return (
                <button
                  key={item.num}
                  type="button"
                  role="tab"
                  aria-selected={isCurrent}
                  onClick={() => onStepChange(item.num)}
                  className={`min-h-[44px] px-1.5 py-2 rounded-xl border text-center transition-colors cursor-pointer flex flex-col items-center justify-center gap-0.5 ${
                    isCurrent
                      ? 'bg-[#123B70] text-white border-[#123B70]'
                      : isDone
                        ? 'bg-[#EAF3FC] text-[#123B70] border-[#2878C8]/30'
                        : 'bg-[#F8FAFC] text-[#5A687A] border-slate-200 hover:border-[#2878C8]/50'
                  }`}
                >
                  <span className="text-[10px] font-bold tabular-nums opacity-85">
                    {isDone ? '✓' : `0${item.num}`}
                  </span>
                  <span className="text-[11px] sm:text-xs font-bold truncate max-w-full">
                    {item.title}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Step 1: Export Format */}
          {step === 1 && (
            <div className="space-y-4">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-[#172B45]">
                  الخطوة 1: اختر صيغة التصدير المناسبة
                </h3>
                <p className="text-xs text-[#5A687A] mt-0.5">
                  اختر بين وثيقة PDF المنسقة للطباعة والمشاركة أو جداول Excel لتحليل البيانات.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => onFormatChange('pdf')}
                  className={`p-4 rounded-2xl border-2 text-right transition-all cursor-pointer flex items-start gap-3.5 ${
                    format === 'pdf'
                      ? 'border-[#123B70] bg-[#EAF3FC]/60'
                      : 'border-slate-200 bg-white hover:border-[#2878C8]/60'
                  }`}
                >
                  <div
                    className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                      format === 'pdf'
                        ? 'bg-[#123B70] text-white'
                        : 'bg-[#F1F5F9] text-[#123B70]'
                    }`}
                  >
                    <FileText className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-[#172B45]">تصدير PDF</span>
                      {format === 'pdf' && (
                        <span className="w-5 h-5 rounded-full bg-[#123B70] text-white inline-flex items-center justify-center shrink-0">
                          <Check className="w-3.5 h-3.5" />
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#5A687A] mt-1 leading-relaxed">
                      مستند رسمي بهوية صندوق الإشراف، رأس وتذييل، وترقيم صفحات مناسب للطباعة والمشاركة.
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onFormatChange('excel')}
                  className={`p-4 rounded-2xl border-2 text-right transition-all cursor-pointer flex items-start gap-3.5 ${
                    format === 'excel'
                      ? 'border-[#127C51] bg-[#16A36A]/8'
                      : 'border-slate-200 bg-white hover:border-[#16A36A]/60'
                  }`}
                >
                  <div
                    className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                      format === 'excel'
                        ? 'bg-[#127C51] text-white'
                        : 'bg-[#16A36A]/10 text-[#127C51]'
                    }`}
                  >
                    <FileSpreadsheet className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-[#172B45]">تصدير Excel</span>
                      {format === 'excel' && (
                        <span className="w-5 h-5 rounded-full bg-[#127C51] text-white inline-flex items-center justify-center shrink-0">
                          <Check className="w-3.5 h-3.5" />
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#5A687A] mt-1 leading-relaxed">
                      ملف جداول (.xlsx) بأعمدة منظمة، تنسيق أرقام ومبالغ، وإجماليات جاهزة للفرز والمراجعة.
                    </p>
                  </div>
                </button>
              </div>

              {format === 'pdf' && (
                <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-slate-200/80 space-y-2">
                  <div className="text-xs font-bold text-[#172B45]">اتجاه صفحة PDF</div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => onPdfOrientationChange('portrait')}
                      className={`min-h-[44px] px-3 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                        pdfOrientation === 'portrait'
                          ? 'bg-[#2878C8] text-white border-[#2878C8]'
                          : 'bg-white text-[#172B45] border-slate-200'
                      }`}
                    >
                      عمودي (Portrait)
                    </button>
                    <button
                      type="button"
                      onClick={() => onPdfOrientationChange('landscape')}
                      className={`min-h-[44px] px-3 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                        pdfOrientation === 'landscape'
                          ? 'bg-[#2878C8] text-white border-[#2878C8]'
                          : 'bg-white text-[#172B45] border-slate-200'
                      }`}
                    >
                      أفقي (Landscape) — للجداول العريضة
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Step 2: Content & Field Selection */}
          {step === 2 && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-[#172B45]">
                    الخطوة 2: اختر محتويات الملف ({activeReportLabel})
                  </h3>
                  <p className="text-xs text-[#5A687A] mt-0.5 tabular-nums">
                    المحدد: {activeFieldCount} من أصل {availableFields.length} عنصر متاح
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={selectAllFields}
                    className="flex-1 sm:flex-initial min-h-[44px] px-3 rounded-xl bg-[#EAF3FC] hover:bg-[#d8ebfc] text-[#123B70] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <CheckSquare className="w-4 h-4 text-[#2878C8]" />
                    <span>تحديد الكل</span>
                  </button>
                  <button
                    type="button"
                    onClick={deselectAllFields}
                    className="flex-1 sm:flex-initial min-h-[44px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#172B45] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Square className="w-4 h-4 text-[#5A687A]" />
                    <span>إلغاء الكل</span>
                  </button>
                </div>
              </div>

              {activeFieldCount === 0 && (
                <div className="p-3 rounded-xl bg-[#DC5555]/10 border border-[#DC5555]/25 text-xs font-semibold text-[#B83838] flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>يرجى اختيار حقل أو قسم واحد على الأقل لتضمينه في التقرير.</span>
                </div>
              )}

              <div className="space-y-3 max-h-[45dvh] overflow-y-auto pl-0.5">
                {groupedFields.map(([category, fields]) => (
                  <div
                    key={category}
                    className="p-3.5 rounded-xl bg-[#F8FAFC] border border-slate-200/80 space-y-2.5"
                  >
                    <div className="text-xs font-bold text-[#123B70]">{category}</div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {fields.map((field) => {
                        const checked = selectedFieldIds.includes(field.id);
                        return (
                          <button
                            key={field.id}
                            type="button"
                            onClick={() => toggleField(field.id)}
                            aria-pressed={checked}
                            className={`min-h-[44px] px-3 py-2 rounded-xl border text-right text-xs font-semibold flex items-center gap-2.5 transition-colors cursor-pointer ${
                              checked
                                ? 'bg-white border-[#2878C8] text-[#172B45]'
                                : 'bg-white/60 border-slate-200 text-[#5A687A] hover:border-slate-300'
                            }`}
                          >
                            <span
                              className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                                checked
                                  ? 'bg-[#2878C8] border-[#2878C8] text-white'
                                  : 'bg-white border-slate-300'
                              }`}
                            >
                              {checked && <Check className="w-3.5 h-3.5" />}
                            </span>
                            <span className="leading-snug">{field.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Step 3: Filter Scope */}
          {step === 3 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-[#2878C8] shrink-0" />
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-[#172B45]">
                    الخطوة 3: تحديد نطاق التقرير والتصفية
                  </h3>
                  <p className="text-xs text-[#5A687A] mt-0.5">
                    اضبط نوع التقرير والسنة والعضو والفترة الزمنية المشمولة في الملف.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-[#5A687A] mb-1">
                    نوع التقرير
                  </label>
                  <select
                    value={reportType}
                    onChange={(e) => onReportTypeChange(e.target.value as ReportType)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-[#F8FAFC] text-sm font-medium focus:bg-white focus:outline-none focus:border-[#2878C8]"
                  >
                    {reportOptions.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#5A687A] mb-1">
                    السنة المالية
                  </label>
                  <select
                    value={selectedYear}
                    onChange={(e) =>
                      onYearChange(e.target.value === 'all' ? 'all' : Number(e.target.value))
                    }
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-[#F8FAFC] text-sm font-medium focus:bg-white focus:outline-none focus:border-[#2878C8]"
                  >
                    <option value="all">جميع السنوات</option>
                    {yearConfigs.map((y) => (
                      <option key={y.year} value={y.year}>
                        {y.year}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#5A687A] mb-1">
                    المجموعة
                  </label>
                  <select
                    value={effectiveGroupId}
                    disabled={isGroupLeader}
                    onChange={(e) => onGroupChange(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-[#F8FAFC] text-sm font-medium disabled:opacity-70 focus:bg-white focus:outline-none focus:border-[#2878C8]"
                  >
                    {!isGroupLeader && <option value="all">جميع المجموعات</option>}
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#5A687A] mb-1">
                    العضو
                  </label>
                  <select
                    value={selectedMemberId}
                    onChange={(e) => onMemberChange(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-[#F8FAFC] text-sm font-medium focus:bg-white focus:outline-none focus:border-[#2878C8]"
                  >
                    <option value="all">جميع الأعضاء</option>
                    {members
                      .filter((m) => effectiveGroupId === 'all' || m.groupId === effectiveGroupId)
                      .map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#5A687A] mb-1">
                    الحالة
                  </label>
                  <select
                    value={statusFilter}
                    onChange={(e) => onStatusFilterChange(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-[#F8FAFC] text-sm font-medium focus:bg-white focus:outline-none focus:border-[#2878C8]"
                  >
                    <option value="all">جميع الحالات</option>
                    <option value="مسدد">مسدد / مكتمل</option>
                    <option value="مسدد جزئياً">مسدد جزئياً</option>
                    <option value="متأخر">متأخر</option>
                    {!isGroupLeader && <option value="تم الصرف">تم الصرف (معونة)</option>}
                    {!isGroupLeader && <option value="مستحقة">مستحقة (معونة)</option>}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#5A687A] mb-1">
                    من تاريخ
                  </label>
                  <input
                    type="date"
                    value={fromDate}
                    onChange={(e) => onFromDateChange(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-[#F8FAFC] text-sm tabular-nums focus:bg-white focus:outline-none focus:border-[#2878C8]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#5A687A] mb-1">
                    إلى تاريخ
                  </label>
                  <input
                    type="date"
                    value={toDate}
                    onChange={(e) => onToDateChange(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-[#F8FAFC] text-sm tabular-nums focus:bg-white focus:outline-none focus:border-[#2878C8]"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Step 4: Summary Preview */}
          {step === 4 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <Eye className="w-4 h-4 text-[#2878C8] shrink-0" />
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-[#172B45]">
                    الخطوة 4: معاينة ملخص التصدير قبل الإنشاء
                  </h3>
                  <p className="text-xs text-[#5A687A] mt-0.5">
                    راجع تفاصيل الملف التالية ويمكنك الرجوع لتعديل أي اختيار.
                  </p>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-[#F8FAFC] divide-y divide-slate-200/80 text-xs sm:text-sm">
                <div className="p-3.5 flex items-center justify-between gap-2">
                  <span className="text-[#5A687A]">نوع الملف</span>
                  <strong className="text-[#123B70]">
                    {format === 'pdf'
                      ? `PDF (${pdfOrientation === 'landscape' ? 'أفقي' : 'عمودي'})`
                      : 'Excel (.xlsx)'}
                  </strong>
                </div>
                <div className="p-3.5 flex items-center justify-between gap-2">
                  <span className="text-[#5A687A]">نوع التقرير</span>
                  <strong className="text-[#172B45] text-left">{activeReportLabel}</strong>
                </div>
                <div className="p-3.5 flex items-center justify-between gap-2">
                  <span className="text-[#5A687A]">السنة المالية</span>
                  <strong className="text-[#172B45] tabular-nums">
                    {selectedYear === 'all' ? 'جميع السنوات' : selectedYear}
                  </strong>
                </div>
                <div className="p-3.5 flex items-center justify-between gap-2">
                  <span className="text-[#5A687A]">الفترة الزمنية</span>
                  <strong className="text-[#172B45] tabular-nums">
                    {fromDate} إلى {toDate}
                  </strong>
                </div>
                <div className="p-3.5 flex items-center justify-between gap-2">
                  <span className="text-[#5A687A]">الفلاتر المحددة</span>
                  <strong className="text-[#172B45] text-left">
                    {selectedGroupName} · {selectedMemberName}
                    {statusFilter !== 'all' ? ` · ${statusFilter}` : ''}
                  </strong>
                </div>
                <div className="p-3.5 flex items-center justify-between gap-2">
                  <span className="text-[#5A687A]">نطاق البيانات المشمولة</span>
                  <strong className="text-[#127C51] tabular-nums">
                    {scopedMembersCount} عضو · {scopedRecordsCount} سجل/بند
                  </strong>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-2">
                <div className="text-xs font-bold text-[#123B70]">
                  الأقسام والحقول المختارة ({activeFieldCount}):
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {availableFields
                    .filter((f) => selectedFieldIds.includes(f.id))
                    .map((f) => (
                      <span
                        key={f.id}
                        className="px-2.5 py-1 rounded-lg bg-[#EAF3FC] text-[#123B70] text-[11px] font-semibold"
                      >
                        {f.label}
                      </span>
                    ))}
                </div>
              </div>
            </div>
          )}

          {/* Modal Navigation Footer */}
          <div className="pt-3 border-t border-slate-100 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5">
            {step > 1 ? (
              <button
                type="button"
                onClick={() => onStepChange((step - 1) as 1 | 2 | 3 | 4)}
                className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-sm font-semibold text-[#172B45] inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
                <span>رجوع للتعديل</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleCloseAttempt}
                className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-sm font-semibold text-[#172B45] cursor-pointer"
              >
                إلغاء
              </button>
            )}

            {step < 4 ? (
              <button
                type="button"
                disabled={step === 2 && activeFieldCount === 0}
                onClick={() => onStepChange((step + 1) as 1 | 2 | 3 | 4)}
                className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-[#2878C8] hover:bg-[#123B70] disabled:opacity-50 text-sm font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <span>التالي</span>
                <ChevronLeft className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                disabled={activeFieldCount === 0}
                onClick={onConfirmExport}
                className={`w-full sm:w-auto min-h-[44px] px-5 rounded-xl text-sm font-bold text-white inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 transition-colors ${
                  format === 'pdf'
                    ? 'bg-[#123B70] hover:bg-[#0e2e58]'
                    : 'bg-[#127C51] hover:bg-[#0f6441]'
                }`}
              >
                {format === 'pdf' ? (
                  <FileText className="w-4 h-4" />
                ) : (
                  <FileSpreadsheet className="w-4 h-4" />
                )}
                <span>تأكيد وبدء التصدير ({format === 'pdf' ? 'PDF' : 'Excel'})</span>
              </button>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
