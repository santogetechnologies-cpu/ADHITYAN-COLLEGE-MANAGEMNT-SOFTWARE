import { Badge } from '@/components/ui/badge';
import { AlertCircle, CheckCircle2, FileSpreadsheet, Table2 } from 'lucide-react';

export interface ImportColumnSpec {
  name: string;
  format: string;
  required: boolean;
}

interface ImportSchemaGuideProps {
  title?: string;
  columns: ImportColumnSpec[];
  missingColumns?: string[];
}

/**
 * Displays mandatory vs optional Excel/CSV columns, expected formats,
 * and a header-only column-structure preview (zero dummy records).
 */
export function ImportSchemaGuide({
  title = 'Required Excel / CSV Column Structure',
  columns,
  missingColumns = [],
}: ImportSchemaGuideProps) {
  const mandatory = columns.filter((c) => c.required);
  const optional = columns.filter((c) => !c.required);

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-bold text-slate-900">
          <FileSpreadsheet className="w-4 h-4 text-indigo-600" />
          <span>{title}</span>
        </div>
        <span className="text-[11px] text-slate-500">
          Accepted formats: <code className="font-mono">.csv</code> (UTF-8)
        </span>
      </div>

      {missingColumns.length > 0 && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-800 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
          <div>
            <span className="font-semibold">Missing Mandatory Columns: </span>
            <span className="font-mono">{missingColumns.join(', ')}</span>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-2">
          <div className="font-semibold text-slate-800 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-rose-600" />
            Mandatory Fields ({mandatory.length})
          </div>
          <div className="flex flex-wrap gap-1.5">
            {mandatory.map((col) => (
              <Badge key={col.name} variant="outline" className="bg-rose-50/60 border-rose-200 text-slate-800 font-normal text-[11px]">
                <span className="font-semibold">{col.name}</span>
                <span className="text-slate-500 ml-1">({col.format})</span>
              </Badge>
            ))}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-2">
          <div className="font-semibold text-slate-800 flex items-center gap-1.5">
            <Table2 className="w-3.5 h-3.5 text-slate-500" />
            Optional Fields ({optional.length})
          </div>
          {optional.length === 0 ? (
            <p className="text-[11px] text-slate-400">No optional columns.</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {optional.map((col) => (
                <Badge key={col.name} variant="outline" className="bg-slate-50 border-slate-200 text-slate-700 font-normal text-[11px]">
                  <span className="font-medium">{col.name}</span>
                  <span className="text-slate-400 ml-1">({col.format})</span>
                </Badge>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Column-Structure Header Preview (no dummy records) */}
      <div className="space-y-1">
        <div className="text-[11px] font-semibold text-slate-600">Column-Structure Preview (Headers &amp; Formats Only)</div>
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full text-[11px]">
            <thead className="bg-slate-100 text-slate-800 border-b">
              <tr>
                {columns.map((c) => (
                  <th key={c.name} className="px-2.5 py-1.5 text-left font-semibold whitespace-nowrap border-r last:border-r-0">
                    {c.name}
                    {c.required && <span className="text-rose-600 ml-0.5">*</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr className="text-slate-400 italic">
                {columns.map((c) => (
                  <td key={c.name} className="px-2.5 py-1.5 whitespace-nowrap border-r last:border-r-0">
                    &lt;{c.format}&gt;
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
