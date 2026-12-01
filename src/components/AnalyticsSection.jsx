
import { useEffect, useMemo, useState } from "react";
import ReactECharts from "echarts-for-react";

import {
  Activity,
  TrendingUp,
  BarChart3,
  CalendarRange,
  LoaderCircle,
  AlertCircle,
  Clock,
  Download,
} from "lucide-react";

import {
  getHistoricalSeries,
  getCurrencyComparison,
  getCurrencyStatistics,
} from "../services/analytics";

const DEFAULT_COMPARISON = ["USD", "EUR", "JPY", "SGD"];

const NUMBER_FORMAT = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 8,
});

function formatValue(value) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "N/A";
  }

  return NUMBER_FORMAT.format(value);
}

function LoadingMessage() {
  return (
    <div className="flex items-center gap-2 py-10 text-sm text-slate-500">
      <LoaderCircle className="animate-spin" size={18} />
      Processing analytical queries...
    </div>
  );
}

function EmptyMessage() {
  return (
    <div className="flex min-h-[280px] items-center justify-center text-sm text-slate-400">
      No observations are available for this selection.
    </div>
  );
}

function formatObservationTime(value) {
  const time = String(value);
  return `${time.slice(0, 2)}:${time.slice(2, 4)}`;
}

function csvCell(value) {
  const text = value === null || value === undefined
    ? ""
    : String(value);

  return `"${text.replaceAll('"', '""')}"`;
}


function downloadObservationCsv(rows, {
  currency,
  rateType,
  dateFrom,
  dateTo,
  myrAmount,
  includeConversion,
}) {
  const headers = [
    "Date",
    "Observation Time",
  ];

  if (includeConversion) {
    headers.push(
      "MYR Amount (MYR)",
      `Converted Amount (${currency})`
    );
  }

  headers.push("Rate");

  const csvRows = [
    headers,

    ...rows.map((row) => {
      const values = [
        row.date,
        formatObservationTime(row.observationTime),
      ];

      if (includeConversion) {
        values.push(
          String(myrAmount),
          row.convertedAmount !== null
            ? row.convertedAmount.toFixed(6)
            : ""
        );
      }

      values.push(row.rateText ?? "");

      return values;
    }),
  ];

  const csvContent =
    "\uFEFF" +
    csvRows
      .map((row) => row.map(csvCell).join(","))
      .join("\r\n");

  const blob = new Blob(
    [csvContent],
    { type: "text/csv;charset=utf-8;" }
  );

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;

  link.download =
    `bnm-${currency}-${rateType}-${dateFrom}-to-${dateTo}` +
    `${includeConversion ? "-converted" : ""}.csv`;

  document.body.appendChild(link);
  link.click();
  link.remove();

  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}


export default function AnalyticsSection({ db, datasetInfo }) {
  const availableCurrencies = datasetInfo.currencies;
  const timeOptions = datasetInfo.datasets;

  const defaultCurrency = availableCurrencies.includes("USD")
    ? "USD"
    : availableCurrencies[0];

  const [dateFrom, setDateFrom] = useState("2026-01-01");
  const [dateTo, setDateTo] = useState(datasetInfo.latestDate);

  const [rateType, setRateType] = useState("middle");
  const [currency, setCurrency] = useState(defaultCurrency);

  const [selectedTimes, setSelectedTimes] = useState(
    timeOptions.map((item) => item.time)
  );

  const [comparisonCurrencies, setComparisonCurrencies] = useState(
    DEFAULT_COMPARISON.filter((code) =>
      availableCurrencies.includes(code)
    ).slice(0, 6)
  );

  const [comparisonMode, setComparisonMode] = useState("indexed");

  const [historicalData, setHistoricalData] = useState([]);
  const [comparisonData, setComparisonData] = useState([]);
  const [statistics, setStatistics] = useState([]);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [tablePage, setTablePage] = useState(0);
  const [pageSize, setPageSize] = useState(10);

  const [rateTarget, setRateTarget] = useState("");
  const [myrAmount, setMyrAmount] = useState("");

  const validDateRange =
    dateFrom &&
    dateTo &&
    dateFrom <= dateTo;

  const myrAmountValue =
    myrAmount.trim() === "" ? null : Number(myrAmount);

  const showConvertedAmount =
    myrAmountValue !== null &&
    Number.isFinite(myrAmountValue) &&
    myrAmountValue >= 0;

  const observationRows = useMemo(() => {
    const rows = [...historicalData];

    // Default chronological order.
    const chronologicalSort = (a, b) =>
      b.date.localeCompare(a.date) ||
      b.observationTime.localeCompare(a.observationTime);

    const hasTarget =
      rateTarget.trim() !== "" &&
      Number.isFinite(Number(rateTarget));

    // Sort by closest exchange rate if a target is entered.
    if (hasTarget) {
      const target = Number(rateTarget);

      rows.sort((a, b) => {
        if (a.rate === null) {
          return b.rate === null ? chronologicalSort(a, b) : 1;
        }

        if (b.rate === null) return -1;

        const differenceA = Math.abs(a.rate - target);
        const differenceB = Math.abs(b.rate - target);

        return differenceA !== differenceB
          ? differenceA - differenceB
          : chronologicalSort(a, b);
      });
    } else {
      rows.sort(chronologicalSort);
    }

    // Calculate MYR to foreign currency conversion for each row.
    return rows.map((row) => ({
      ...row,

      convertedAmount:
        showConvertedAmount &&
        Number.isFinite(row.rate) &&
        row.rate > 0
          ? myrAmountValue / row.rate
          : null,
    }));

  }, [
    historicalData,
    rateTarget,
    showConvertedAmount,
    myrAmountValue,
  ]);


  const pageCount = Math.max(
    1,
    Math.ceil(observationRows.length / pageSize)
  );

  const currentPage = Math.min(tablePage, pageCount - 1);

  const visibleRows = observationRows.slice(
    currentPage * pageSize,
    (currentPage + 1) * pageSize
  );

  // Reset selections when a different dataset is loaded.
  useEffect(() => {
    setDateFrom("2026-01-01");
    setDateTo(datasetInfo.latestDate);
    setSelectedTimes(timeOptions.map((item) => item.time));

    setCurrency(defaultCurrency);

    setComparisonCurrencies(
      DEFAULT_COMPARISON.filter((code) =>
        availableCurrencies.includes(code)
      ).slice(0, 6)
    );
  }, [datasetInfo]);

  // Ensure at least one observation time remains selected.
  function toggleTime(time) {
    setSelectedTimes((current) => {
      if (current.includes(time)) {
        if (current.length === 1) return current;

        return current.filter((item) => item !== time);
      }

      return [...current, time].sort();
    });
  }

  function toggleCurrency(code) {
    setComparisonCurrencies((current) => {
      if (current.includes(code)) {
        if (current.length === 1) return current;

        return current.filter((item) => item !== code);
      }

      if (current.length >= 6) return current;

      return [...current, code];
    });
  }

  // Run all analytical queries locally.
  useEffect(() => {
    if (
      !db ||
      !validDateRange ||
      selectedTimes.length === 0
    ) {
      setHistoricalData([]);
      setComparisonData([]);
      setStatistics([]);
      return;
    }

    let active = true;

    async function loadAnalytics() {
      setLoading(true);
      setError("");

      try {
        const [history, comparison, summary] = await Promise.all([
          getHistoricalSeries(db, {
            dateFrom,
            dateTo,
            rateType,
            currency,
            currencies: availableCurrencies,
            observationTimes: selectedTimes,
          }),

          getCurrencyComparison(db, {
            dateFrom,
            dateTo,
            rateType,
            currencies: comparisonCurrencies,
            availableCurrencies,
            observationTimes: selectedTimes,
          }),

          getCurrencyStatistics(db, {
            dateFrom,
            dateTo,
            rateType,
            currency,
            currencies: availableCurrencies,
            observationTimes: selectedTimes,
          }),
        ]);

        if (!active) return;

        setHistoricalData(history);
        setTablePage(0);
        setComparisonData(comparison);
        setStatistics(summary);
      } catch (err) {
        console.error("Analytics error:", err);

        if (active) {
          setError(err.message || "Analytics query failed.");
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    loadAnalytics();

    return () => {
      active = false;
    };
  }, [
    db,
    dateFrom,
    dateTo,
    rateType,
    currency,
    availableCurrencies,
    selectedTimes.join(","),
    comparisonCurrencies.join(","),
    validDateRange,
  ]);

  const historicalOption = useMemo(() => ({
    animation: false,

    tooltip: {
      trigger: "axis",
      valueFormatter: (value) => formatValue(value),
    },

    legend: {
      top: 5,
      type: "scroll",
    },

    grid: {
      top: 55,
      right: 30,
      bottom: 90,
      left: 80,
    },

    xAxis: {
      type: "time",
      boundaryGap: false,
    },

    yAxis: {
      type: "value",
      scale: true,
      name: `MYR per 1 ${currency}`,
      nameLocation: "middle",
      nameGap: 60,
    },

    dataZoom: [
      { type: "inside" },
      { type: "slider", height: 22, bottom: 12 },
    ],

    series: selectedTimes.map((time) => {
      const metadata = timeOptions.find(
        (item) => item.time === time
      );

      return {
        name: metadata?.label || time,
        type: "line",
        showSymbol: false,
        connectNulls: false,

        data: historicalData
          .filter((item) => item.observationTime === time)
          .map((item) => [
            item.date,
            item.rate,
          ]),
      };
    }),
  }), [
    historicalData,
    selectedTimes,
    currency,
    timeOptions,
  ]);

  const comparisonOption = useMemo(() => {
    const series = selectedTimes.flatMap((time) => {
      const metadata = timeOptions.find(
        (item) => item.time === time
      );

      const timeRows = comparisonData.filter(
        (row) => row.observationTime === time
      );

      return comparisonCurrencies.map((code) => {
        const validRows = timeRows.filter(
          (row) =>
            typeof row[code] === "number" &&
            Number.isFinite(row[code])
        );

        const baseValue = validRows[0]?.[code] ?? null;

        return {
          name: `${code} · ${metadata?.label || time}`,
          type: "line",
          showSymbol: false,
          connectNulls: false,

          data: timeRows.map((row) => {
            const value = row[code];

            let result = value ?? null;

            if (
              comparisonMode === "indexed" &&
              baseValue !== null &&
              value !== null &&
              Number.isFinite(value)
            ) {
              result = (value / baseValue) * 100;
            }

            return [row.date, result];
          }),
        };
      });
    });

    return {
      animation: false,

      tooltip: {
        trigger: "axis",
        valueFormatter: (value) => formatValue(value),
      },

      legend: {
        top: 5,
        type: "scroll",
      },

      grid: {
        top: 75,
        right: 30,
        bottom: 85,
        left: 85,
      },

      xAxis: {
        type: "time",
        boundaryGap: false,
      },

      yAxis: {
        type: "value",
        scale: true,
        name: comparisonMode === "indexed"
          ? "Index (base = 100)"
          : "Actual rate",
        nameLocation: "middle",
        nameGap: 60,
      },

      dataZoom: [
        { type: "inside" },
        { type: "slider", height: 22, bottom: 12 },
      ],

      series,
    };
  }, [
    comparisonData,
    comparisonCurrencies,
    selectedTimes,
    comparisonMode,
    timeOptions,
  ]);

  const statisticsByTime = new Map(
    statistics.map((item) => [
      item.observationTime,
      item,
    ])
  );

  return (
    <section className="space-y-6">

      {/* Heading */}
      <div>
        <div className="mb-2 flex items-center gap-2 text-blue-600">
          <BarChart3 size={20} />

          <span className="text-sm font-semibold uppercase tracking-wide">
            Historical Analytics
          </span>
        </div>

        <h2 className="text-2xl font-bold text-slate-900">
          Exchange Rate Analysis
        </h2>

        <p className="mt-1 text-sm text-slate-500">
          Analyze exchange rates across different observation times.
        </p>
      </div>

      {/* Observation time selection */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">

        <div className="mb-4 flex items-center gap-2">
          <Clock size={19} className="text-blue-600" />

          <h3 className="font-semibold">
            Observation Times to Include
          </h3>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">

          {timeOptions.map((item) => {
            const selected = selectedTimes.includes(item.time);

            const supportsRateType = item.rateTypes.includes(rateType);

            return (
              <label
                key={item.time}
                className={`flex cursor-pointer items-start gap-3 rounded-lg border p-4 transition ${
                  selected
                    ? "border-blue-500 bg-blue-50"
                    : "border-slate-200 bg-white hover:bg-slate-50"
                }`}
              >
                <input
                  type="checkbox"
                  checked={selected}
                  onChange={() => toggleTime(item.time)}
                  className="mt-1 h-4 w-4 accent-blue-600"
                />

                <span className="min-w-0">
                  <span className="block font-semibold text-slate-900">
                    {item.label}
                  </span>

                  <span className="mt-1 block text-xs text-slate-500">
                    {item.description}
                  </span>

                  <span className="mt-2 block text-xs text-slate-500">
                    {item.currencies.length} currencies
                  </span>

                  {!supportsRateType && (
                    <span className="mt-2 block text-xs font-medium text-amber-700">
                      No {rateType} rate published
                    </span>
                  )}
                </span>
              </label>
            );
          })}

        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <button
            onClick={() =>
              setSelectedTimes(timeOptions.map((item) => item.time))
            }
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium hover:bg-slate-50"
          >
            Select all
          </button>

          <button
            onClick={() => {
              setSelectedTimes(["0900"]);
            }}
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium hover:bg-slate-50"
          >
            09:00 only
          </button>

          <button
            onClick={() => {
              setSelectedTimes(["1200"]);
            }}
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium hover:bg-slate-50"
          >
            12:00 only
          </button>
        </div>

        <p className="mt-3 text-xs text-slate-500">
          Statistical results are calculated independently for each
          selected time. The 11:30 dataset does not provide middle rates.
        </p>

      </div>

      {/* Other filters */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">

        <div className="mb-4 flex items-center gap-2">
          <CalendarRange size={19} className="text-blue-600" />

          <h3 className="font-semibold">Analysis Filters</h3>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">

          <div className="space-y-2">
            <label className="text-sm font-medium">Start Date</label>

            <input
              type="date"
              min={datasetInfo.earliestDate}
              max={datasetInfo.latestDate}
              value={dateFrom}
              onChange={(event) => setDateFrom(event.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm"
            />
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium">End Date</label>

            <input
              type="date"
              min={datasetInfo.earliestDate}
              max={datasetInfo.latestDate}
              value={dateTo}
              onChange={(event) => setDateTo(event.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm"
            />
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium">Rate Type</label>

            <select
              value={rateType}
              onChange={(event) => setRateType(event.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm"
            >
              <option value="buying">Buying</option>
              <option value="middle">Middle</option>
              <option value="selling">Selling</option>
            </select>
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium">Main Currency</label>

            <select
              value={currency}
              onChange={(event) => setCurrency(event.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm"
            >
              {availableCurrencies.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
          </div>

        </div>

        {!validDateRange && (
          <p className="mt-3 text-sm text-red-600">
            Please select a valid date range.
          </p>
        )}

      </div>



    {/* Filtered Exchange-Rate Data */}
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">

      
    <div className="mb-4 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">

      {/* Card title */}
      <div>
        <h3 className="text-lg font-semibold text-slate-900">
          Filtered Exchange-Rate Data
        </h3>

        <p className="mt-1 text-sm text-slate-500">
          {currency} · {rateType} rate · Matching observation times
        </p>
      </div>

      {/* Search and record count */}
      <div className="flex flex-wrap items-end gap-3">

        <div className="space-y-1">
          <label className="block text-xs font-medium text-slate-500">
            Find Closest Rate
          </label>

          <div className="flex items-center gap-2">
            <input
              type="number"
              step="any"
              inputMode="decimal"
              placeholder="e.g. 4.030001"
              value={rateTarget}
              onChange={(event) => {
                setRateTarget(event.target.value);
                setTablePage(0);
              }}
              className="w-36 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            />

            {rateTarget !== "" && (
              <button
                onClick={() => {
                  setRateTarget("");
                  setTablePage(0);
                }}
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {/* MYR Amount Conversion */}
        <div className="space-y-1">
          <label className="block text-xs font-medium text-slate-500">
            MYR Amount to Convert
          </label>

          <input
            type="number"
            min="0"
            step="any"
            inputMode="decimal"
            placeholder="e.g. 1000"
            value={myrAmount}
            onChange={(event) => setMyrAmount(event.target.value)}
            className="w-36 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          />
        </div>

        <span className="rounded-full bg-blue-50 px-3 py-2 text-xs font-medium text-blue-700">
          {observationRows.length.toLocaleString()} records
        </span>

      </div>

    </div>


      {loading ? (
        <LoadingMessage />
      ) : observationRows.length === 0 ? (
        <EmptyMessage />
      ) : (
        <div className="overflow-x-auto">

          <table className="w-full min-w-[520px] text-sm text-left">

            <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">
                  Date
                </th>

                <th className="px-4 py-3 font-semibold">
                  Observation Time
                </th>

                {showConvertedAmount && (
                  <th className="px-4 py-3 text-right font-semibold whitespace-nowrap">
                    Converted ({currency})
                  </th>
                )}

                <th className="px-4 py-3 text-right font-semibold">
                  Rate
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100">

              {visibleRows.map((row, index) => (
                <tr
                  key={`${row.date}-${row.observationTime}-${index}`}
                  className="transition hover:bg-slate-50"
                >

                  <td className="whitespace-nowrap px-4 py-3 tabular-nums">
                    {row.date}
                  </td>

                  <td className="whitespace-nowrap px-4 py-3">
                    {formatObservationTime(row.observationTime)}
                  </td>

                  {showConvertedAmount && (
                    <td className="px-4 py-3 text-right font-medium tabular-nums whitespace-nowrap">
                      {row.convertedAmount !== null
                        ? new Intl.NumberFormat("en-US", {
                            maximumFractionDigits: 6,
                          }).format(row.convertedAmount)
                        : "—"}
                    </td>
                  )}

                  <td className="px-4 py-3 text-right font-medium tabular-nums">
                    {row.rateText ?? "—"}
                  </td>

                </tr>
              ))}

            </tbody>

          </table>

        </div>
      )}

      {/* Card footer */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">

       <div className="flex flex-wrap items-center gap-3">

          {/* Rows per page */}
          <label className="flex items-center gap-2 text-xs text-slate-500">
            Rows per page

            <select
              value={pageSize}
              onChange={(event) => {
                setPageSize(Number(event.target.value));
                setTablePage(0);
              }}
              className="rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs font-medium text-slate-700 outline-none focus:border-blue-500"
            >
              {[10, 20, 30, 50, 100, 150, 200].map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </label>

          {/* Previous */}
          <button
            onClick={() => setTablePage((page) => Math.max(0, page - 1))}
            disabled={currentPage === 0 || loading}
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Previous
          </button>

          {/* Page indicator */}
          <span className="text-xs text-slate-500">
            Page {currentPage + 1} of {pageCount}
          </span>

          {/* Next */}
          <button
            onClick={() =>
              setTablePage((page) => Math.min(pageCount - 1, page + 1))
            }
            disabled={currentPage >= pageCount - 1 || loading}
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Next
          </button>

        </div>

        <button
          onClick={() =>
            downloadObservationCsv(observationRows, {
              currency,
              rateType,
              dateFrom,
              dateTo,
            })
          }
          disabled={observationRows.length === 0 || loading}
          className="flex items-center gap-2 rounded-lg bg-green-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Download size={15} />
          Export CSV
        </button>

      </div>

      <p className="mt-3 text-xs text-slate-400">
        CSV export includes all matching observations across the selected
        date range and observation times.
      </p>

    </div>


      {/* Errors */}
      {error && (
        <div className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          <AlertCircle size={19} className="shrink-0" />
          {error}
        </div>
      )}

      {/* Statistical table */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">

        <div className="mb-4">
          <div className="flex items-center gap-2">
            <Activity size={19} className="text-blue-600" />

            <h3 className="text-lg font-semibold">
              Statistical Summary by Observation Time
            </h3>
          </div>

          <p className="mt-1 text-sm text-slate-500">
            {currency} · {rateType} rate · MYR per currency unit
          </p>
        </div>

        {loading ? (
          <LoadingMessage />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[850px] text-left text-sm">

              <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                <tr>
                  <th className="px-3 py-3">Observation Time</th>
                  <th className="px-3 py-3 text-right">Count</th>
                  <th className="px-3 py-3 text-right">Average</th>
                  <th className="px-3 py-3 text-right">Minimum</th>
                  <th className="px-3 py-3 text-right">Maximum</th>
                  <th className="px-3 py-3 text-right">Std. Deviation</th>
                  <th className="px-3 py-3 text-right">Annualized Volatility</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">

                {selectedTimes.map((time) => {
                  const metadata = timeOptions.find(
                    (item) => item.time === time
                  );

                  const stats = statisticsByTime.get(time);

                  const supportsRateType =
                    metadata?.rateTypes.includes(rateType);

                  return (
                    <tr key={time} className="hover:bg-slate-50">

                      <td className="whitespace-nowrap px-3 py-4 font-semibold">
                        {metadata?.label}
                      </td>

                      {!supportsRateType ? (
                        <td colSpan={6} className="px-3 py-4 text-right text-amber-700">
                          This observation time does not publish a {rateType} rate.
                        </td>
                      ) : !stats ? (
                        <td colSpan={6} className="px-3 py-4 text-right text-slate-400">
                          No observations available for this selection.
                        </td>
                      ) : (
                        <>
                          <td className="px-3 py-4 text-right tabular-nums">
                            {stats.observations.toLocaleString()}
                          </td>

                          <td className="px-3 py-4 text-right tabular-nums font-semibold">
                            {formatValue(stats.average)}
                          </td>

                          <td className="px-3 py-4 text-right tabular-nums">
                            {formatValue(stats.minimum)}
                          </td>

                          <td className="px-3 py-4 text-right tabular-nums">
                            {formatValue(stats.maximum)}
                          </td>

                          <td className="px-3 py-4 text-right tabular-nums">
                            {formatValue(stats.standardDeviation)}
                          </td>

                          <td className="px-3 py-4 text-right tabular-nums">
                            {stats.annualizedVolatility === null
                              ? "N/A"
                              : `${formatValue(stats.annualizedVolatility)}%`}
                          </td>
                        </>
                      )}

                    </tr>
                  );
                })}

              </tbody>
            </table>
          </div>
        )}

      </div>

      {/* Historical chart */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">

        <div className="mb-4">
          <h3 className="text-lg font-semibold">
            Historical Exchange Rate by Time
          </h3>

          <p className="text-sm text-slate-500">
            Separate lines represent the selected observation times.
          </p>
        </div>

        {loading ? (
          <LoadingMessage />
        ) : historicalData.every((row) => row.rate === null) ||
          historicalData.length === 0 ? (
          <EmptyMessage />
        ) : (
          <ReactECharts
            option={historicalOption}
            notMerge
            lazyUpdate
            style={{ height: "400px", width: "100%" }}
          />
        )}

      </div>

      {/* Currency comparison */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">

        <div className="mb-4">
          <h3 className="text-lg font-semibold">
            Multi-Currency Comparison
          </h3>

          <p className="mt-1 text-sm text-slate-500">
            Compare currencies and observation times together.
          </p>
        </div>

        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">

          <label className="text-sm font-medium">
            Select currencies (maximum 6)
          </label>

          <select
            value={comparisonMode}
            onChange={(event) => setComparisonMode(event.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="indexed">Indexed comparison (base = 100)</option>
            <option value="actual">Actual exchange rates</option>
          </select>

        </div>

        <div className="mb-5 flex flex-wrap gap-2">

          {availableCurrencies.map((code) => {
            const selected = comparisonCurrencies.includes(code);

            return (
              <button
                key={code}
                onClick={() => toggleCurrency(code)}
                disabled={!selected && comparisonCurrencies.length >= 6}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                  selected
                    ? "border-blue-600 bg-blue-600 text-white"
                    : "border-slate-300 bg-white text-slate-600"
                } disabled:cursor-not-allowed disabled:opacity-40`}
              >
                {code}
              </button>
            );
          })}

        </div>

        {loading ? (
          <LoadingMessage />
        ) : comparisonData.length === 0 ? (
          <EmptyMessage />
        ) : (
          <ReactECharts
            option={comparisonOption}
            notMerge
            lazyUpdate
            style={{ height: "450px", width: "100%" }}
          />
        )}

        <p className="mt-3 text-xs text-slate-500">
          Indexed comparison normalizes each currency and observation
          time independently to 100 at its first available observation
          within the selected date range. Actual values use the
          published MYR-per-currency-unit rates.
        </p>

      </div>

      {/* Methodology note */}
      <div className="rounded-lg bg-slate-100 p-4 text-xs leading-relaxed text-slate-600">
        <strong>Statistical methodology:</strong> Standard deviation
        measures dispersion in exchange-rate levels. Annualized
        volatility is calculated from daily percentage changes using
        the sample standard deviation multiplied by √252. Each
        observation time is calculated independently. Missing values
        are excluded, not replaced with zero.
      </div>

    </section>
  );
}
