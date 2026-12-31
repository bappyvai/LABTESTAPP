import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  FileCheck2,
  Info,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import { EvaluationStatus, RequestStatus, RequestTestStatus } from '../types/lab';

export function EvaluationBadge({ status }: { status?: EvaluationStatus }) {
  if (!status || status === 'Not Evaluated') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 whitespace-nowrap">
        <Clock className="w-3.5 h-3.5 text-slate-400" />
        Not Evaluated
      </span>
    );
  }
  if (status === 'Pass') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
        Pass
      </span>
    );
  }
  if (status === 'Fail') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 whitespace-nowrap">
        <XCircle className="w-3.5 h-3.5 text-red-600" />
        Fail
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 whitespace-nowrap">
      <Info className="w-3.5 h-3.5 text-sky-600" />
      Data
    </span>
  );
}

export function WorkflowStatusText({
  status,
}: {
  status: RequestStatus | RequestTestStatus;
}) {
  switch (status) {
    case 'Approved':
    case 'Report Issued':
    case 'Closed':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 whitespace-nowrap">
          <FileCheck2 className="w-3.5 h-3.5 text-emerald-600" />
          {status}
        </span>
      );
    case 'Rejected':
    case 'Cancelled':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 whitespace-nowrap">
          <XCircle className="w-3.5 h-3.5 text-red-600" />
          {status}
        </span>
      );
    case 'Returned for Correction':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 whitespace-nowrap">
          <RotateCcw className="w-3.5 h-3.5 text-amber-600" />
          {status}
        </span>
      );
    case 'Results Entered':
    case 'Under Review':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-800 whitespace-nowrap">
          <AlertCircle className="w-3.5 h-3.5 text-sky-700" />
          {status}
        </span>
      );
    case 'In Progress':
    case 'Acknowledged':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 text-amber-600" />
          {status}
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 text-slate-400" />
          {status}
        </span>
      );
  }
}
