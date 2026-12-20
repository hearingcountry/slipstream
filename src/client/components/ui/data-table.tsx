import { useState } from "react";
import {
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ArrowUpDown } from "@/components/ui/icons";
import { cn } from "@/lib/utils";

/**
 * Columns can opt out of small screens with `meta: { className: "hidden md:table-cell" }`
 * so a table keeps its few essential columns on a phone instead of scrolling sideways.
 */
function columnClassName(def: ColumnDef<any, unknown>): string | undefined {
  return (def.meta as { className?: string } | undefined)?.className;
}

interface DataTableProps<TData> {
  data: TData[];
  columns: ColumnDef<TData, unknown>[];
  initialSorting?: SortingState;
  className?: string;
  compact?: boolean;
  borderless?: boolean;
  maxHeight?: string;
  onRowClick?: (row: TData) => void;
  onRowHover?: (row: TData | null) => void;
  getRowClassName?: (row: TData) => string;
  emptyMessage?: string;
}

export function DataTable<TData>({
  data,
  columns,
  initialSorting = [],
  className,
  compact = false,
  borderless = false,
  maxHeight,
  onRowClick,
  onRowHover,
  getRowClassName,
  emptyMessage = "No records available.",
}: DataTableProps<TData>) {
  const [sorting, setSorting] = useState<SortingState>(initialSorting);

  const table = useReactTable({
    data,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  return (
    <div
      className={cn(
        "w-full overflow-auto overscroll-x-contain",
        !borderless && "rounded-lg border border-white/[0.07]",
        className,
      )}
      style={maxHeight ? { maxHeight } : undefined}
      onPointerLeave={
        onRowHover
          ? (e) => {
              if (e.pointerType !== "touch") onRowHover(null);
            }
          : undefined
      }
    >
      <table className="w-full border-collapse text-left text-xs">
        <thead className="sticky top-0 z-10 bg-surface-sunken text-[11px] font-semibold text-zinc-400 shadow-[0_1px_0_rgba(255,255,255,0.07)]">
          {table.getHeaderGroups().map((hg) => (
            <tr key={hg.id}>
              {hg.headers.map((header) => {
                const canSort = !header.isPlaceholder && header.column.getCanSort();
                const sorted = header.column.getIsSorted();
                return (
                  <th
                    key={header.id}
                    aria-sort={
                      canSort
                        ? sorted === "asc"
                          ? "ascending"
                          : sorted === "desc"
                            ? "descending"
                            : "none"
                        : undefined
                    }
                    className={cn(
                      "whitespace-nowrap select-none bg-surface-sunken",
                      compact ? "px-2 py-2 sm:px-2.5" : "px-2.5 py-2.5 sm:px-3.5",
                      columnClassName(header.column.columnDef),
                    )}
                  >
                    {header.isPlaceholder ? null : canSort ? (
                      <button
                        type="button"
                        onClick={header.column.getToggleSortingHandler()}
                        className="-mx-1 inline-flex min-h-6 cursor-pointer items-center gap-1 rounded-sm px-1 py-0.5 font-semibold text-inherit transition-colors hover:text-zinc-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-[#0b0d13]"
                      >
                        {flexRender(header.column.columnDef.header, header.getContext())}
                        {sorted === "asc" ? (
                          <ArrowUp className="h-3 w-3 shrink-0 text-red-400" aria-hidden="true" />
                        ) : sorted === "desc" ? (
                          <ArrowDown className="h-3 w-3 shrink-0 text-red-400" aria-hidden="true" />
                        ) : (
                          <ArrowUpDown className="h-3 w-3 shrink-0 opacity-35" aria-hidden="true" />
                        )}
                      </button>
                    ) : (
                      <div className="inline-flex items-center gap-1">
                        {flexRender(header.column.columnDef.header, header.getContext())}
                      </div>
                    )}
                  </th>
                );
              })}
            </tr>
          ))}
        </thead>
        <tbody className="divide-y divide-white/[0.05] bg-surface-raised">
          {table.getRowModel().rows.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="px-4 py-8 text-center text-zinc-500">
                {emptyMessage}
              </td>
            </tr>
          ) : (
            table.getRowModel().rows.map((row) => (
              <tr
                key={row.id}
                tabIndex={onRowClick ? 0 : undefined}
                onClick={onRowClick ? () => onRowClick(row.original) : undefined}
                onKeyDown={
                  onRowClick
                    ? (e) => {
                        if (e.defaultPrevented) return;
                        if (e.key !== "Enter" && e.key !== " ") return;
                        const target = e.target instanceof Element ? e.target : null;
                        if (
                          target?.closest(
                            "a, button, input, select, textarea, [role='button'], [role='link']",
                          )
                        ) {
                          return;
                        }
                        e.preventDefault();
                        onRowClick(row.original);
                      }
                    : undefined
                }
                onPointerEnter={
                  onRowHover
                    ? (e) => {
                        if (e.pointerType !== "touch") onRowHover(row.original);
                      }
                    : undefined
                }
                className={cn(
                  "transition-colors hover:bg-white/[0.04]",
                  onRowClick &&
                    "cursor-pointer active:bg-white/[0.07] focus-visible:bg-white/[0.06] focus-visible:outline-1 focus-visible:-outline-offset-1 focus-visible:outline-red-500/70",
                  getRowClassName?.(row.original),
                )}
              >
                {row.getVisibleCells().map((cell) => (
                  <td
                    key={cell.id}
                    className={cn(
                      "whitespace-nowrap text-zinc-200",
                      compact ? "px-2 py-2 sm:px-2.5 sm:py-1.5" : "px-2.5 py-2.5 sm:px-3.5",
                      columnClassName(cell.column.columnDef),
                    )}
                  >
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
