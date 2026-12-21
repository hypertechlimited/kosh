import type { ReactNode } from 'react';
import { EmptyState } from './EmptyState';

export interface DataTableColumn<T> {
  key: string;
  header: ReactNode;
  align?: 'left' | 'right';
  numeric?: boolean;
  muted?: boolean;
  primary?: boolean;
  hideOnMobile?: boolean;
  cell: (row: T) => ReactNode;
  footer?: ReactNode;
  footerColSpan?: number;
}

export interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  rows: T[];
  rowKey: (row: T, index: number) => string;
  onRowClick?: (row: T) => void;
  caption?: string;
  emptyTitle?: ReactNode;
  emptyDescription?: ReactNode;
  showFooter?: boolean;
  size?: 'sm' | 'xs';
}

const CELL_PADDING = {
  sm: 'py-2.5 px-4',
  xs: 'py-2 px-3',
};

const HEAD_CLASSES = {
  sm: 'py-2.5 px-4 border-b border-slate-200 bg-slate-50/70',
  xs: 'py-2 px-3 border-b border-slate-200 bg-slate-50',
};

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  onRowClick,
  caption,
  emptyTitle,
  emptyDescription,
  showFooter = false,
  size = 'sm',
}: DataTableProps<T>) {
  if (rows.length === 0) {
    if (emptyTitle) {
      return <EmptyState title={emptyTitle} description={emptyDescription} />;
    }
    return (
      <p className="text-xs text-slate-500 py-8 text-center">
        {caption ?? 'No records in the selected scope.'}
      </p>
    );
  }

  const mobileColumns = columns.filter((c) => !c.hideOnMobile);
  const primaryColumn = mobileColumns.find((c) => c.primary) ?? mobileColumns[0];
  const cardColumns = mobileColumns.filter((c) => c !== primaryColumn);
  const pad = CELL_PADDING[size];

  const cellClasses = (column: DataTableColumn<T>): string => {
    const alignment = column.align === 'right' ? 'text-right' : 'text-left';
    const numeric = column.numeric ? 'font-mono tabular-nums' : '';
    const muted = column.muted ? 'text-slate-500' : 'text-slate-700';
    return `${pad} ${alignment} ${numeric} ${muted}`;
  };

  const renderFooterCells = () =>
    columns.map((column, index) => {
      if (column.footer === undefined) return null;
      return (
        <td
          key={column.key}
          colSpan={column.footerColSpan ?? 1}
          className={`${pad} ${
            column.align === 'right' ? 'text-right font-mono tabular-nums' : ''
          } ${index === 0 ? 'text-left' : ''}`}
        >
          {column.footer}
        </td>
      );
    });

  const footerCellCount = columns.filter((c) => c.footer !== undefined).length;
  const hasFooter = showFooter && footerCellCount > 0;

  return (
    <>
      {/* Desktop: ledger table */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          {caption ? <caption className="sr-only">{caption}</caption> : null}
          <thead>
            <tr className={`${HEAD_CLASSES[size]} font-medium text-slate-500`}>
              {columns.map((column) => (
                <th
                  key={column.key}
                  scope="col"
                  className={`${HEAD_CLASSES[size]} ${column.align === 'right' ? 'text-right' : 'text-left'}`}
                >
                  {column.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-xs">
            {rows.map((row, index) => (
              <tr
                key={rowKey(row, index)}
                tabIndex={onRowClick ? 0 : undefined}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                onKeyDown={
                  onRowClick
                    ? (e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onRowClick(row);
                        }
                      }
                    : undefined
                }
                className={
                  onRowClick
                    ? 'cursor-pointer transition-colors duration-150 hover:bg-slate-50 focus-visible:bg-teal-50/50 focus-visible:outline-none'
                    : 'transition-colors duration-150 hover:bg-slate-50/60'
                }
              >
                {columns.map((column) => (
                  <td key={column.key} className={cellClasses(column)}>
                    {column.cell(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          {hasFooter ? (
            <tfoot>
              <tr className="border-t-2 border-slate-300 bg-slate-50 text-xs font-semibold text-slate-900">
                {renderFooterCells()}
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>

      {/* Mobile: stacked ledger cards */}
      <div className="md:hidden space-y-2">
        {caption ? <p className="sr-only">{caption}</p> : null}
        {rows.map((row, index) => (
          <div
            key={rowKey(row, index)}
            role={onRowClick ? 'button' : undefined}
            tabIndex={onRowClick ? 0 : undefined}
            onClick={onRowClick ? () => onRowClick(row) : undefined}
            onKeyDown={
              onRowClick
                ? (e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onRowClick(row);
                    }
                  }
                : undefined
            }
            className={`rounded-lg border border-slate-200 bg-white p-3 ${
              onRowClick ? 'cursor-pointer active:bg-slate-50' : ''
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="text-sm font-medium text-slate-900 min-w-0">
                {primaryColumn.cell(row)}
              </div>
            </div>
            <dl className="mt-2 space-y-1.5">
              {cardColumns.map((column) => (
                <div key={column.key} className="flex items-baseline justify-between gap-3 text-xs">
                  <dt className="text-slate-500">{column.header}</dt>
                  <dd
                    className={`${
                      column.align === 'right' || column.numeric
                        ? 'text-right font-mono tabular-nums'
                        : 'text-right text-slate-700'
                    } ${column.muted ? 'text-slate-500' : 'text-slate-900'}`}
                  >
                    {column.cell(row)}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
        {hasFooter ? (
          <div className="rounded-lg border-2 border-slate-300 bg-slate-50 p-3 text-xs font-semibold text-slate-900">
            {columns
              .filter((c) => c.footer !== undefined && !c.hideOnMobile)
              .map((c) => (
                <div key={c.key} className="flex items-baseline justify-between gap-3">
                  <span>{c.header}</span>
                  <span className={`tabular-nums ${c.align === 'right' || c.numeric ? 'font-mono' : ''}`}>
                    {c.footer}
                  </span>
                </div>
              ))}
          </div>
        ) : null}
      </div>
    </>
  );
}
