
import { useEffect, useRef, useState } from "react";

import {
  Database,
  Download,
  Upload,
  Search,
  CheckCircle2,
  AlertCircle,
  LoaderCircle,
  CalendarDays,
  Clock,
  Copy,
} from "lucide-react";

import { initializeEngines } from "./services/engines";

import {
  loadAllBnmDatasetsFromUrl,
  loadAllBnmDatasetsFromFiles,
  getExactRate,
} from "./services/ratesData";

import AnalyticsSection from "./components/AnalyticsSection";

const CURRENCY_NAMES = {
  USD: "US Dollar",
  EUR: "Euro",
  JPY: "Japanese Yen",
  GBP: "British Pound",
  SGD: "Singapore Dollar",
  AUD: "Australian Dollar",
  CAD: "Canadian Dollar",
  CNY: "Chinese Yuan",
  CHF: "Swiss Franc",
  THB: "Thai Baht",
  IDR: "Indonesian Rupiah",
  VND: "Vietnamese Dong",
  KHR: "Cambodian Riel",
  MMK: "Myanmar Kyat",
  PHP: "Philippine Peso",
  BND: "Brunei Dollar",
  KRW: "South Korean Won",
  HKD: "Hong Kong Dollar",
  TWD: "New Taiwan Dollar",
  INR: "Indian Rupee",
  PKR: "Pakistani Rupee",
  NPR: "Nepalese Rupee",
  SAR: "Saudi Riyal",
  AED: "UAE Dirham",
  EGP: "Egyptian Pound",
  NZD: "New Zealand Dollar",
  XDR: "Special Drawing Rights",
};

function App() {
  const fileInputRef = useRef(null);

  const [db, setDb] = useState(null);
  const [engineStatus, setEngineStatus] = useState("loading");
  const [engineError, setEngineError] = useState("");

  const [dataStatus, setDataStatus] = useState("idle");
  const [dataError, setDataError] = useState("");
  const [dataSource, setDataSource] = useState("");

  const [datasetInfo, setDatasetInfo] = useState(null);

  // Exact lookup filters.
  const [observationTime, setObservationTime] = useState("0900");
  const [date, setDate] = useState("");
  const [rateType, setRateType] = useState("middle");
  const [currency, setCurrency] = useState("USD");

  const [lookup, setLookup] = useState(null);
  const [lookupStatus, setLookupStatus] = useState("idle");
  const [lookupError, setLookupError] = useState("");

  const datasetReady = dataStatus === "ready";
  const engineReady = engineStatus === "ready";

  const selectedDataset = datasetInfo?.datasets.find(
    (item) => item.time === observationTime
  );

  // Initialize browser engines.
  useEffect(() => {
    let active = true;

    initializeEngines()
      .then(({ db }) => {
        if (active) {
          setDb(db);
          setEngineStatus("ready");
        }
      })
      .catch((error) => {
        console.error(error);

        if (active) {
          setEngineError(error.message);
          setEngineStatus("error");
        }
      });

    return () => {
      active = false;
    };
  }, []);

  // Adjust lookup filters when observation time changes.
  useEffect(() => {
    if (!selectedDataset) return;

    setDate((current) => {
      if (
        current &&
        current >= selectedDataset.earliestDate &&
        current <= selectedDataset.latestDate
      ) {
        return current;
      }

      return selectedDataset.latestDate;
    });

    setRateType((current) =>
      selectedDataset.rateTypes.includes(current)
        ? current
        : selectedDataset.rateTypes.includes("middle")
          ? "middle"
          : selectedDataset.rateTypes[0]
    );

    setCurrency((current) =>
      selectedDataset.currencies.includes(current)
        ? current
        : selectedDataset.currencies.includes("USD")
          ? "USD"
          : selectedDataset.currencies[0]
    );
  }, [selectedDataset]);

  function applyDataset(info, source) {
    const initialDataset =
      info.datasets.find((item) => item.time === "0900") ||
      info.datasets[0];

    setDatasetInfo(info);
    setDataSource(source);
    setDataStatus("ready");
    setDataError("");

    setObservationTime(initialDataset.time);
    setDate(initialDataset.latestDate);

    setRateType(
      initialDataset.rateTypes.includes("middle")
        ? "middle"
        : initialDataset.rateTypes[0]
    );

    setCurrency(
      initialDataset.currencies.includes("USD")
        ? "USD"
        : initialDataset.currencies[0]
    );
  }

  // Fetch all four official BNM files.
  async function handleBnmDownload() {
    if (!db) return;

    setDataStatus("loading");
    setDataError("");
    setDatasetInfo(null);
    setLookup(null);

    try {
      const info = await loadAllBnmDatasetsFromUrl(db);

      applyDataset(
        info,
        "Four official BNM Parquet datasets"
      );
    } catch (error) {
      console.error(error);

      setDataError(error.message);
      setDataStatus("error");
    }
  }

  // Upload all four Parquet files together.
  async function handleFileUpload(event) {
    const files = Array.from(event.target.files || []);

    event.target.value = "";

    if (!files.length || !db) return;

    setDataStatus("loading");
    setDataError("");
    setDatasetInfo(null);
    setLookup(null);

    try {
      const info = await loadAllBnmDatasetsFromFiles(
        db,
        files
      );

      applyDataset(
        info,
        "Four locally uploaded Parquet files"
      );
    } catch (error) {
      console.error(error);

      setDataError(error.message);
      setDataStatus("error");
    }
  }

  // Exact historical rate lookup.
  useEffect(() => {
    if (
      !db ||
      !datasetReady ||
      !selectedDataset ||
      !date ||
      !currency ||
      !rateType
    ) {
      return;
    }

    let active = true;

    setLookupStatus("loading");
    setLookupError("");
    setLookup(null);

    getExactRate(db, {
      date,
      observationTime,
      rateType,
      currency,
      currencies: selectedDataset.currencies,
    })
      .then((result) => {
        if (active) {
          setLookup(result);
          setLookupStatus("ready");
        }
      })
      .catch((error) => {
        console.error(error);

        if (active) {
          setLookupError(error.message);
          setLookupStatus("error");
        }
      });

    return () => {
      active = false;
    };
  }, [
    db,
    datasetReady,
    selectedDataset,
    date,
    observationTime,
    rateType,
    currency,
  ]);

  async function copyRate() {
    if (lookup?.found && lookup.rateText !== null) {
      try {
        await navigator.clipboard.writeText(lookup.rateText);
      } catch (error) {
        console.error("Unable to copy value:", error);
        setLookupError("Unable to copy. Please select the value manually.");
      }
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800">

      {/* Header */}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-6 py-5">

          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-600 text-white">
              <Database size={23} />
            </div>

            <div>
              <h1 className="text-xl font-bold tracking-tight">
                MYR Exchange Rate Explorer
              </h1>

              <p className="text-sm text-slate-500">
                Bank Negara Malaysia · Historical Exchange Rates
              </p>
            </div>
          </div>

          <div className="hidden items-center gap-2 rounded-full bg-green-50 px-3 py-2 text-sm font-medium text-green-700 sm:flex">
            <span className="h-2 w-2 rounded-full bg-green-500" />
            Client-side processing
          </div>

        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-8 px-6 py-8">

        {/* Engine status */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">

          <div className="mb-4 flex items-center gap-2">
            <Database size={19} className="text-blue-600" />

            <h2 className="font-semibold">
              Processing Engine
            </h2>
          </div>

          <div className="flex flex-wrap gap-3">
            <StatusItem label="DuckDB-WASM" status={engineStatus} />
            <StatusItem label="Perspective" status={engineStatus} />
          </div>

          {engineStatus === "error" && (
            <ErrorMessage message={engineError} />
          )}

        </section>

        {/* Dataset management */}
        <section className="space-y-5 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">

          <div>
            <h2 className="text-lg font-semibold">
              Dataset Management
            </h2>

            <p className="mt-1 text-sm text-slate-500">
              Download and combine all four BNM observation-time datasets.
            </p>
          </div>

          <div className="flex flex-wrap gap-3">

            <button
              onClick={handleBnmDownload}
              disabled={!engineReady || dataStatus === "loading"}
              className="flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {dataStatus === "loading" ? (
                <LoaderCircle size={18} className="animate-spin" />
              ) : (
                <Download size={18} />
              )}

              Download all four datasets
            </button>

            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={!engineReady || dataStatus === "loading"}
              className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Upload size={18} />
              Upload four Parquet files
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept=".parquet"
              multiple
              className="hidden"
              onChange={handleFileUpload}
            />

          </div>

          <p className="text-xs text-slate-500">
            For manual uploads, select exactly four files whose
            filenames contain 0900, 1130, 1200 and 1700 respectively.
          </p>

          {dataStatus === "loading" && (
            <div className="flex items-center gap-3 rounded-lg bg-blue-50 p-4 text-sm text-blue-700">
              <LoaderCircle size={19} className="animate-spin" />
              Downloading and combining four Parquet datasets...
            </div>
          )}

          {dataStatus === "error" && (
            <ErrorMessage message={dataError} />
          )}

          {datasetReady && datasetInfo && (
            <div className="space-y-4">

              <div className="flex items-center gap-2 text-sm font-medium text-green-700">
                <CheckCircle2 size={19} />
                All four datasets loaded successfully
              </div>

              <p className="text-xs text-slate-500">
                Source: {dataSource}
              </p>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">

                <InfoCard
                  label="Combined records"
                  value={datasetInfo.rowCount.toLocaleString()}
                />

                <InfoCard
                  label="Currencies detected"
                  value={datasetInfo.currencyCount}
                />

                <InfoCard
                  label="Earliest date"
                  value={datasetInfo.earliestDate}
                />

                <InfoCard
                  label="Latest date"
                  value={datasetInfo.latestDate}
                />

              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[650px] text-left text-sm">

                  <thead className="border-b border-slate-200 text-xs text-slate-500">
                    <tr>
                      <th className="py-3">Observation</th>
                      <th className="py-3 text-right">Records</th>
                      <th className="py-3 text-right">Currencies</th>
                      <th className="py-3 text-right">Rate types</th>
                      <th className="py-3 text-right">Date coverage</th>
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-slate-100">

                    {datasetInfo.datasets.map((item) => (
                      <tr key={item.time}>

                        <td className="py-3 font-semibold">
                          {item.label}
                        </td>

                        <td className="py-3 text-right tabular-nums">
                          {item.rowCount.toLocaleString()}
                        </td>

                        <td className="py-3 text-right">
                          {item.currencyCount}
                        </td>

                        <td className="py-3 text-right">
                          {item.rateTypes.join(", ")}
                        </td>

                        <td className="py-3 text-right text-xs text-slate-500">
                          {item.earliestDate} – {item.latestDate}
                        </td>

                      </tr>
                    ))}

                  </tbody>

                </table>
              </div>

            </div>
          )}

        </section>

        {/* Exact rate lookup */}
        <section className="space-y-6 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">

          <div>
            <div className="mb-2 flex items-center gap-2 text-blue-600">
              <Search size={20} />

              <span className="text-sm font-semibold uppercase tracking-wide">
                Historical Query
              </span>
            </div>

            <h2 className="text-xl font-bold">
              Exact Exchange Rate Lookup
            </h2>

            <p className="mt-1 text-sm text-slate-500">
              Retrieve an exact rate for a particular observation time.
            </p>
          </div>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">

            {/* Observation time */}
            <div className="space-y-2">
              <label className="flex items-center gap-2 text-sm font-semibold">
                <Clock size={16} />
                Observation Time
              </label>

              <select
                value={observationTime}
                onChange={(event) => setObservationTime(event.target.value)}
                disabled={!datasetReady}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-sm disabled:bg-slate-100"
              >
                {datasetInfo?.datasets.map((item) => (
                  <option key={item.time} value={item.time}>
                    {item.label} · {item.description}
                  </option>
                ))}
              </select>
            </div>

            {/* Date */}
            <div className="space-y-2">
              <label className="flex items-center gap-2 text-sm font-semibold">
                <CalendarDays size={16} />
                Observation Date
              </label>

              <input
                type="date"
                value={date}
                min={selectedDataset?.earliestDate}
                max={selectedDataset?.latestDate}
                disabled={!datasetReady}
                onChange={(event) => setDate(event.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-3 text-sm disabled:bg-slate-100"
              />
            </div>

            {/* Rate type */}
            <div className="space-y-2">
              <label className="text-sm font-semibold">
                Rate Type
              </label>

              <select
                value={rateType}
                onChange={(event) => setRateType(event.target.value)}
                disabled={!datasetReady}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-sm disabled:bg-slate-100"
              >
                {selectedDataset?.rateTypes.map((type) => (
                  <option key={type} value={type}>
                    {type.charAt(0).toUpperCase() + type.slice(1)}
                  </option>
                ))}
              </select>
            </div>

            {/* Currency */}
            <div className="space-y-2">
              <label className="text-sm font-semibold">
                Currency
              </label>

              <select
                value={currency}
                onChange={(event) => setCurrency(event.target.value)}
                disabled={!datasetReady}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-sm disabled:bg-slate-100"
              >
                {selectedDataset?.currencies.map((code) => (
                  <option key={code} value={code}>
                    {code} · {CURRENCY_NAMES[code] || code}
                  </option>
                ))}
              </select>
            </div>

          </div>

          {selectedDataset?.time === "1130" && (
            <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
              The 11:30 dataset provides buying and selling rates only.
              There is no middle rate for this observation time.
            </div>
          )}

          {/* Lookup result */}
          <div className="rounded-xl bg-slate-900 p-6 text-white">

            <div className="mb-4 flex items-center justify-between gap-3">
              <span className="text-sm font-medium text-slate-300">
                Retrieved Exchange Rate
              </span>

              <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-medium">
                {rateType.toUpperCase()} · {selectedDataset?.label || observationTime}
              </span>
            </div>

            {!datasetReady && (
              <div className="py-6 text-center text-sm text-slate-400">
                Load all four BNM datasets to start querying.
              </div>
            )}

            {datasetReady && lookupStatus === "loading" && (
              <div className="flex items-center gap-3 py-6 text-sm text-slate-300">
                <LoaderCircle size={19} className="animate-spin" />
                Retrieving exact rate...
              </div>
            )}

            {datasetReady && lookupStatus === "ready" &&
              lookup?.found && lookup.rateText !== null && (
                <>
                  <div className="break-all text-4xl font-bold tracking-tight tabular-nums sm:text-5xl">
                    {lookup.rateText}
                  </div>

                  <div className="mt-3 text-sm text-slate-400">
                    MYR per 1 {currency}
                  </div>

                  <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2 border-t border-white/10 pt-4 text-xs text-slate-400">
                    <span>Date: {lookup.date}</span>
                    <span>Time: {lookup.observationTime}</span>
                    <span>Currency: {lookup.currency}</span>
                    <span>Type: {lookup.rateType}</span>
                  </div>

                  <button
                    onClick={copyRate}
                    className="mt-4 flex items-center gap-2 rounded-lg bg-white/10 px-4 py-2 text-xs font-medium transition hover:bg-white/20"
                  >
                    <Copy size={14} />
                    Copy exact value
                  </button>
                </>
              )}

            {datasetReady && lookupStatus === "ready" &&
              lookup && !lookup.found && (
                <div className="py-5 text-center">
                  <p className="font-semibold text-amber-300">
                    No observation available
                  </p>

                  <p className="mt-2 text-sm text-slate-400">
                    No {rateType} rate for {currency} at {observationTime}
                    on {date}. No substitute date will be used.
                  </p>
                </div>
              )}

            {lookupStatus === "error" && (
              <p className="py-5 text-sm text-red-300">
                {lookupError}
              </p>
            )}

          </div>

        </section>

        {/* Multi-time analytics */}
        {datasetReady && db && (
          <AnalyticsSection
            key={dataSource}
            db={db}
            datasetInfo={datasetInfo}
          />
        )}

        <footer className="border-t border-slate-200 py-6 text-center text-xs text-slate-500">
          MYR Exchange Rate Explorer · DuckDB-WASM · Perspective · ECharts
          <br />
          Source: Bank Negara Malaysia
        </footer>

      </main>
    </div>
  );
}

function StatusItem({ label, status }) {
  return (
    <div className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm">

      {status === "ready" ? (
        <CheckCircle2 size={17} className="text-green-600" />
      ) : status === "error" ? (
        <AlertCircle size={17} className="text-red-600" />
      ) : (
        <LoaderCircle size={17} className="animate-spin text-blue-600" />
      )}

      <span>{label}</span>

      <span className="text-xs text-slate-500">
        {status === "ready"
          ? "Ready"
          : status === "error"
            ? "Error"
            : "Initializing"}
      </span>

    </div>
  );
}

function InfoCard({ label, value }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
      <p className="text-xs font-medium text-slate-500">
        {label}
      </p>

      <p className="mt-2 break-words text-xl font-bold text-slate-900">
        {value}
      </p>
    </div>
  );
}

function ErrorMessage({ message }) {
  return (
    <div className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
      <AlertCircle size={19} className="mt-0.5 shrink-0" />
      <p className="break-words">{message}</p>
    </div>
  );
}

export default App;
