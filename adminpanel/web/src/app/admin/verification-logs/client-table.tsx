'use client';

import { useState } from 'react';
import { VerificationLogsResponse, VerificationLog } from '@/types';
import { DataTable, DataTableColumn } from '@/components/tables/DataTable';
import { useTableQueryParams } from '@/lib/use-table-query';
import { updateSmsOtpCostAction } from './actions';
import {
  Search,
  MessageSquare,
  Mail,
  CheckCircle2,
  Clock,
  AlertCircle,
  Smartphone,
  TrendingUp,
  IndianRupee,
  Pencil,
  Check,
  X,
} from 'lucide-react';

function formatInr(amount: number): string {
  return `₹${amount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

interface Props {
  initialData: VerificationLogsResponse | null;
  search: string;
  selectedChannel?: string;
  selectedStatus?: string;
}

export function VerificationLogsClientTable({
  initialData,
  search,
  selectedChannel = '',
  selectedStatus = '',
}: Props) {
  const { router, updateParams, handlePageChange, handleLimitChange } = useTableQueryParams();

  const [searchInput, setSearchInput] = useState(search);
  const stats = initialData?.stats;

  const totalSms = stats?.totalSms ?? 0;
  const serverRate = stats?.smsOtpCostInr ?? 1;
  const [customRate, setCustomRate] = useState<number | null>(null);
  const activeRate = customRate ?? serverRate;
  const totalSmsCostInr =
    customRate !== null
      ? Math.round(totalSms * customRate * 100) / 100
      : (stats?.totalSmsCostInr ?? Math.round(totalSms * serverRate * 100) / 100);

  const [isEditingRate, setIsEditingRate] = useState(false);
  const [rateInput, setRateInput] = useState(String(serverRate));
  const [isSavingRate, setIsSavingRate] = useState(false);
  const [rateError, setRateError] = useState<string | null>(null);

  const handleSaveRate = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number.parseFloat(rateInput);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1000) {
      setRateError('Enter rate between ₹0 and ₹1000.');
      return;
    }

    setIsSavingRate(true);
    setRateError(null);
    const rounded = Math.round(parsed * 100) / 100;
    const res = await updateSmsOtpCostAction(rounded);
    setIsSavingRate(false);

    if (res?.error) {
      setRateError(res.error);
      return;
    }

    setCustomRate(res?.smsOtpCostInr ?? rounded);
    setIsEditingRate(false);
    router.refresh();
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    updateParams({ search: searchInput });
  };

  const handleChannelFilter = (channel: string) => {
    updateParams({ channel: channel || null });
  };

  const handleStatusFilter = (status: string) => {
    updateParams({ status: status || null });
  };

  const columns: DataTableColumn<VerificationLog>[] = [
    {
      header: 'Recipient & Candidate',
      cell: (log: VerificationLog) => {
        const candidateName = log.user 
          ? `${log.user.firstName || ''} ${log.user.lastName || ''}`.trim() || 'Candidate'
          : (log.metadata?.candidateName || 'Candidate');

        return (
          <div>
            <div className="font-semibold text-gray-900">{log.identifier}</div>
            <div className="text-xs text-gray-500 font-medium">{candidateName}</div>
          </div>
        );
      },
    },
    {
      header: 'Channel',
      cell: (log: VerificationLog) => {
        if (log.channel === 'SMS') {
          return (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
              <Smartphone className="w-3.5 h-3.5 text-emerald-600" />
              DLT SMS
            </span>
          );
        }
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">
            <Mail className="w-3.5 h-3.5 text-blue-600" />
            Email Code
          </span>
        );
      },
    },
    {
      header: 'Purpose',
      cell: (log: VerificationLog) => (
        <span className="text-xs font-semibold tracking-wide uppercase px-2 py-0.5 rounded bg-gray-100 text-gray-700">
          {log.purpose}
        </span>
      ),
    },
    {
      header: 'Status',
      cell: (log: VerificationLog) => {
        if (log.status === 'VERIFIED') {
          return (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-green-100 text-green-800">
              <CheckCircle2 className="w-3.5 h-3.5 text-green-600" />
              Verified
            </span>
          );
        }
        if (log.status === 'FAILED') {
          return (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-red-100 text-red-800">
              <AlertCircle className="w-3.5 h-3.5 text-red-600" />
              Failed
            </span>
          );
        }
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-100 text-amber-800">
            <Clock className="w-3.5 h-3.5 text-amber-600" />
            Pending
          </span>
        );
      },
    },
    {
      header: 'Attempts',
      cell: (log: VerificationLog) => (
        <span className="text-sm font-medium text-gray-700">{log.attempts}</span>
      ),
    },
    {
      header: 'Gateway Delivery',
      cell: (log: VerificationLog) => (
        <div className="max-w-[200px] text-xs">
          <div className="font-mono text-gray-800 truncate" title={log.gatewayMsgId || 'None'}>
            ID: {log.gatewayMsgId || 'N/A'}
          </div>
          <div className="text-gray-500 truncate" title={log.gatewayStatus || ''}>
            {log.gatewayStatus || 'Dispatched'}
          </div>
        </div>
      ),
    },
    {
      header: 'Sent / Verified At',
      cell: (log: VerificationLog) => (
        <div className="text-xs text-gray-600">
          <div>Sent: {new Date(log.createdAt).toLocaleDateString()} {new Date(log.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
          {log.verifiedAt && (
            <div className="text-green-700 font-medium">
              Done: {new Date(log.verifiedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </div>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      {/* 5 Metric Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
        {/* Total Codes */}
        <div className="bg-white rounded-xl p-5 border border-gray-200 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">Total Codes Dispatched</p>
            <p className="text-2xl font-bold text-gray-900 mt-1">{stats?.totalAll ?? 0}</p>
            <p className="text-xs text-gray-500 mt-1">SMS & Email verifications</p>
          </div>
          <div className="w-11 h-11 rounded-lg bg-indigo-50 flex items-center justify-center text-indigo-600 shrink-0">
            <MessageSquare className="w-5 h-5" />
          </div>
        </div>

        {/* DLT SMS Messages */}
        <div className="bg-white rounded-xl p-5 border border-gray-200 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">DLT SMS OTPs</p>
            <p className="text-2xl font-bold text-emerald-600 mt-1">{totalSms}</p>
            <p className="text-xs text-gray-500 mt-1">Via allsmssolution.in</p>
          </div>
          <div className="w-11 h-11 rounded-lg bg-emerald-50 flex items-center justify-center text-emerald-600 shrink-0">
            <Smartphone className="w-5 h-5" />
          </div>
        </div>

        {/* Dynamic SMS OTP Rupee Cost */}
        <div className="bg-white rounded-xl p-5 border border-amber-200 shadow-sm flex flex-col justify-between gap-2">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">SMS OTP Cost</p>
              <p className="text-2xl font-bold text-amber-600 mt-1" data-testid="total-sms-cost">
                {formatInr(totalSmsCostInr)}
              </p>
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-gray-600 mt-1">
                <span>
                  {totalSms} × {formatInr(activeRate)} / OTP
                </span>
                {!isEditingRate && (
                  <button
                    type="button"
                    aria-label="Edit SMS OTP rate"
                    onClick={() => {
                      setRateInput(String(activeRate));
                      setRateError(null);
                      setIsEditingRate(true);
                    }}
                    className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[11px] font-semibold text-amber-700 bg-amber-50 hover:bg-amber-100"
                  >
                    <Pencil className="w-3 h-3" />
                    Rate
                  </button>
                )}
              </div>
            </div>
            <div className="w-11 h-11 rounded-lg bg-amber-50 flex items-center justify-center text-amber-600 shrink-0">
              <IndianRupee className="w-5 h-5" />
            </div>
          </div>

          {isEditingRate && (
            <form onSubmit={handleSaveRate} className="pt-2 border-t border-gray-100 space-y-1.5">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-semibold text-gray-600">₹</span>
                <input
                  aria-label="SMS OTP cost per OTP"
                  type="number"
                  step="0.01"
                  min={0}
                  max={1000}
                  value={rateInput}
                  onChange={(e) => setRateInput(e.target.value)}
                  className="w-20 rounded border border-gray-300 px-2 py-1 text-xs text-gray-900"
                />
                <span className="text-[11px] text-gray-500">/ OTP</span>
                <button
                  type="submit"
                  aria-label="Save SMS OTP rate"
                  disabled={isSavingRate}
                  className="inline-flex items-center justify-center rounded bg-amber-600 p-1 text-white hover:bg-amber-500 disabled:opacity-50"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="Cancel editing rate"
                  onClick={() => setIsEditingRate(false)}
                  className="inline-flex items-center justify-center rounded bg-gray-100 p-1 text-gray-600 hover:bg-gray-200"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              {rateError && <p className="text-[11px] text-red-600">{rateError}</p>}
            </form>
          )}
        </div>

        {/* Email Codes */}
        <div className="bg-white rounded-xl p-5 border border-gray-200 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">Email Verification Codes</p>
            <p className="text-2xl font-bold text-blue-600 mt-1">{stats?.totalEmail ?? 0}</p>
            <p className="text-xs text-gray-500 mt-1">Inbox verification tokens</p>
          </div>
          <div className="w-11 h-11 rounded-lg bg-blue-50 flex items-center justify-center text-blue-600 shrink-0">
            <Mail className="w-5 h-5" />
          </div>
        </div>

        {/* Verification Success Rate */}
        <div className="bg-white rounded-xl p-5 border border-gray-200 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">Success Rate</p>
            <p className="text-2xl font-bold text-gray-900 mt-1">{stats?.verificationRate ?? 0}%</p>
            <p className="text-xs text-emerald-600 font-medium mt-1">{stats?.totalVerified ?? 0} verified codes</p>
          </div>
          <div className="w-11 h-11 rounded-lg bg-green-50 flex items-center justify-center text-green-600 shrink-0">
            <TrendingUp className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        {/* Channel Filter Pills */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => handleChannelFilter('')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
              selectedChannel === ''
                ? 'bg-gray-900 text-white shadow-sm'
                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
            }`}
          >
            All Channels
          </button>
          <button
            onClick={() => handleChannelFilter('SMS')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 ${
              selectedChannel === 'SMS'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
            DLT SMS ({stats?.totalSms ?? 0})
          </button>
          <button
            onClick={() => handleChannelFilter('EMAIL')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 ${
              selectedChannel === 'EMAIL'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'bg-blue-50 text-blue-700 hover:bg-blue-100'
            }`}
          >
            <Mail className="w-3.5 h-3.5" />
            Email Codes ({stats?.totalEmail ?? 0})
          </button>
        </div>

        {/* Status Dropdown & Search Form */}
        <div className="flex items-center gap-3">
          <div className="relative">
            <select
              value={selectedStatus}
              onChange={(e) => handleStatusFilter(e.target.value)}
              aria-label="Filter verification logs by status"
              className="text-xs bg-gray-50 border border-gray-300 rounded-lg px-3 py-2 pr-8 font-medium text-gray-700 focus:outline-none focus:ring-1 focus:ring-blue-500"
            >
              <option value="">All Statuses</option>
              <option value="VERIFIED">Verified</option>
              <option value="PENDING">Pending</option>
              <option value="FAILED">Failed</option>
            </select>
          </div>

          <form onSubmit={handleSearch} className="flex gap-2 w-full md:w-64">
            <div className="relative flex-1">
              <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
                <Search className="h-4 w-4 text-gray-400" />
              </div>
              <input
                type="text"
                className="block w-full rounded-lg border border-gray-300 pl-9 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                placeholder="Search phone or email..."
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
              />
            </div>
            <button
              type="submit"
              className="rounded-lg bg-gray-900 px-3 py-2 text-xs font-semibold text-white shadow-sm hover:bg-gray-800 transition"
            >
              Search
            </button>
          </form>
        </div>
      </div>

      {/* Main Data Table */}
      <DataTable
        data={initialData?.data || []}
        columns={columns}
        pagination={initialData?.meta}
        onPageChange={handlePageChange}
        onLimitChange={handleLimitChange}
        rowKey={(row) => row.id}
        emptyMessage={search ? "No verification logs found matching your query." : "No verification logs recorded yet."}
      />
    </div>
  );
}
