import React, { useState, useEffect, useMemo } from 'react';
import { 
  FileText, Download, Printer, Search, Filter, 
  Loader2, Table, GraduationCap, Users, Layers, 
  Calendar, Briefcase, FileSpreadsheet
} from 'lucide-react';
import { fetchCollegeAdminApi } from './adminApi';

export default function ReportsTab({ college }) {
  const [reportType, setReportType] = useState('students'); // 'students', 'faculty', 'departments', 'batches', 'placements'
  const [data, setData] = useState({
    students: [],
    faculty: [],
    departments: [],
    batches: [],
    placements: []
  });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const loadSummaryReport = async () => {
    try {
      setLoading(true);
      const res = await fetchCollegeAdminApi('/reports/summary');
      setData(res || { students: [], faculty: [], departments: [], batches: [], placements: [] });
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSummaryReport();
  }, []);

  const activeDataset = useMemo(() => {
    const list = data[reportType] || [];
    if (!search.trim()) return list;
    return list.filter(item => {
      return Object.values(item).some(val => 
        val !== null && val !== undefined && String(val).toLowerCase().includes(search.toLowerCase())
      );
    });
  }, [data, reportType, search]);

  const headers = useMemo(() => {
    if (activeDataset.length === 0) return [];
    return Object.keys(activeDataset[0]);
  }, [activeDataset]);

  // Export to standard CSV
  const handleExportCSV = (isExcel = false) => {
    if (activeDataset.length === 0) {
      alert('No data to export');
      return;
    }
    const cols = Object.keys(activeDataset[0]);
    const csvRows = [cols.join(',')];

    for (const row of activeDataset) {
      const values = cols.map(c => {
        const val = row[c] === null || row[c] === undefined ? '' : String(row[c]);
        const escaped = val.replace(/"/g, '""');
        return `"${escaped}"`;
      });
      csvRows.push(values.join(','));
    }

    const csvString = (isExcel ? '\uFEFF' : '') + csvRows.join('\n');
    const blob = new Blob([csvString], { type: isExcel ? 'text/csv;charset=utf-8;' : 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${college?.code || 'COLLEGE'}_${reportType}_report_${new Date().toISOString().slice(0, 10)}.${isExcel ? 'csv' : 'csv'}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-xl font-black text-[#172033] dark:text-white flex items-center gap-2">
            <FileText className="w-6 h-6 text-[#5145E5] dark:text-indigo-400" /> Reports & Institutional Data Export
          </h2>
          <p className="text-xs text-[#536179] dark:text-slate-400 mt-0.5">
            Generate and export verified datasets for accreditation, regulatory audits, and board reviews
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => handleExportCSV(false)}
            className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10 border border-[#DCE2EF] dark:border-white/10 text-xs font-bold text-[#172033] dark:text-slate-200 flex items-center gap-1.5 transition-colors"
          >
            <Download className="w-3.5 h-3.5 text-[#5145E5] dark:text-indigo-400" />
            <span>Export CSV</span>
          </button>

          <button
            onClick={() => handleExportCSV(true)}
            className="px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-600/20 dark:hover:bg-emerald-600/30 border border-emerald-200 dark:border-emerald-500/30 text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5 transition-colors"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Export for Excel</span>
          </button>

          <button
            onClick={handlePrint}
            className="px-3.5 py-2 rounded-xl bg-[#5145E5] hover:bg-[#4338CA] text-xs font-bold text-white shadow-lg shadow-[#5145E5]/20 flex items-center gap-1.5 transition-all"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print / PDF</span>
          </button>
        </div>
      </div>

      {/* Report Selector Tabs */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        {[
          { id: 'students', label: 'Students Roster', count: data.students.length, icon: GraduationCap },
          { id: 'faculty', label: 'Faculty & Mentors', count: data.faculty.length, icon: Users },
          { id: 'departments', label: 'Departments', count: data.departments.length, icon: Layers },
          { id: 'batches', label: 'Batches & Cohorts', count: data.batches.length, icon: Calendar },
          { id: 'placements', label: 'Placements & Drives', count: data.placements.length, icon: Briefcase }
        ].map(r => {
          const Icon = r.icon;
          const isActive = reportType === r.id;
          return (
            <button
              key={r.id}
              onClick={() => { setReportType(r.id); setSearch(''); }}
              className={`p-3 rounded-2xl border text-left transition-all flex flex-col justify-between ${
                isActive
                  ? 'bg-[#5145E5] text-white border-transparent shadow-lg shadow-[#5145E5]/20'
                  : 'glass-card border-[#DCE2EF] dark:border-white/10 text-[#536179] hover:text-[#172033] hover:border-[#5145E5]/40 dark:text-slate-300 dark:hover:border-white/20'
              }`}
            >
              <div className="flex items-center justify-between">
                <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-[#5145E5] dark:text-indigo-400'}`} />
                <span className={`text-[10px] font-black px-1.5 py-0.5 rounded ${isActive ? 'bg-white/20 text-white' : 'bg-slate-100 text-[#536179] dark:bg-white/5 dark:text-slate-400'}`}>
                  {r.count}
                </span>
              </div>
              <p className="text-xs font-bold mt-2 truncate">{r.label}</p>
            </button>
          );
        })}
      </div>

      {/* Search and Table Preview */}
      <div className="glass-card rounded-3xl border border-[#DCE2EF] dark:border-white/10 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-3.5 h-3.5 text-[#718096] dark:text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder={`Search in ${reportType} records...`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white placeholder-[#718096] dark:placeholder-slate-500 outline-none focus:border-[#5145E5]"
            />
          </div>

          <p className="text-xs text-[#536179] dark:text-slate-400">
            Showing <strong className="text-[#172033] dark:text-white">{activeDataset.length}</strong> records
          </p>
        </div>

        {loading ? (
          <div className="flex flex-col items-center justify-center p-16 space-y-3">
            <Loader2 className="w-7 h-7 animate-spin text-[#5145E5] dark:text-indigo-400" />
            <p className="text-xs text-[#536179] dark:text-slate-400">Generating report dataset...</p>
          </div>
        ) : activeDataset.length === 0 ? (
          <div className="p-12 text-center text-xs text-[#536179] dark:text-slate-500">
            No records found for this report.
          </div>
        ) : (
          <div className="overflow-x-auto border border-[#DCE2EF] dark:border-white/5 rounded-2xl">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#DCE2EF] dark:border-white/10 bg-slate-50 dark:bg-white/5 text-[#536179] dark:text-slate-400 font-bold uppercase tracking-wider text-[10px]">
                  {headers.map(h => (
                    <th key={h} className="py-2.5 px-3 whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE2EF] dark:divide-white/5">
                {activeDataset.slice(0, 50).map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-white/[0.03]">
                    {headers.map(h => (
                      <td key={h} className="py-2.5 px-3 whitespace-nowrap text-[#172033] dark:text-slate-200 font-medium">
                        {row[h] !== null && row[h] !== undefined ? String(row[h]) : <span className="text-[#718096] dark:text-slate-600">—</span>}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
