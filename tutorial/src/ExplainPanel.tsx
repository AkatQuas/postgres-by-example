import { useEffect, useMemo, useState } from "react";
import {
  computeExplainMetrics,
  getPlanDiagnostics,
  parseExplainFor,
  type ExplainPlan,
} from "@tabularis/explain";
import {
  ExplainGraph,
  ExplainNodeDetails,
  ExplainSummaryBar,
  ExplainTableView,
  type ExplainViewMode,
} from "@tabularis/explain/react";
import "@xyflow/react/dist/style.css";

export function ExplainPanel({ raw }: { raw: string }) {
  const [plan, setPlan] = useState<ExplainPlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ExplainViewMode>("graph");
  const [selected, setSelected] = useState<string | null>(null);
  const [showRaw, setShowRaw] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setPlan(null);
    setError(null);
    parseExplainFor(raw, "postgres")
      .then((parsed) => {
        if (!cancelled) {
          setPlan(parsed);
          setSelected(parsed.root.id);
        }
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, [raw]);

  const metrics = useMemo(() => (plan ? computeExplainMetrics(plan) : null), [plan]);
  const diagnostics = useMemo(
    () => (plan && metrics ? getPlanDiagnostics(plan, metrics) : new Map()),
    [plan, metrics],
  );
  const selectedNode = useMemo(() => {
    if (!plan || !selected) return null;
    const walk = (node: ExplainPlan["root"]): ExplainPlan["root"] | null => {
      if (node.id === selected) return node;
      for (const child of node.children) {
        const found = walk(child);
        if (found) return found;
      }
      return null;
    };
    return walk(plan.root);
  }, [plan, selected]);

  if (error) {
    return (
      <div className="space-y-2">
        <p className="text-sm text-danger">Could not parse EXPLAIN output: {error}</p>
        <pre className="overflow-auto rounded border border-border bg-card p-2 text-xs">{raw}</pre>
      </div>
    );
  }

  if (!plan || !metrics) {
    return <p className="text-sm text-muted">Parsing query plan…</p>;
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <ExplainSummaryBar
          plan={plan}
          viewMode={showRaw ? "raw" : viewMode}
          onViewModeChange={(mode) => {
            if (mode === "raw") setShowRaw(true);
            else {
              setShowRaw(false);
              setViewMode(mode);
            }
          }}
          aiEnabled={false}
        />
        <button
          className="rounded border border-border px-2 py-1 text-xs"
          onClick={() => setShowRaw((value) => !value)}
        >
          {showRaw ? "Show graph" : "Raw QUERY PLAN"}
        </button>
      </div>
      {showRaw ? (
        <pre className="max-h-80 overflow-auto rounded border border-border bg-card p-2 text-xs">{raw}</pre>
      ) : (
        <div className="grid min-h-[280px] grid-cols-[1fr_240px] gap-2">
          <div className="min-h-[280px] overflow-hidden rounded border border-border bg-card">
            {viewMode === "table" ? (
              <ExplainTableView
                plan={plan}
                metrics={metrics}
                diagnostics={diagnostics}
                selectedId={selected}
                onSelect={setSelected}
              />
            ) : (
              <ExplainGraph
                plan={plan}
                metrics={metrics}
                diagnostics={diagnostics}
                selectedNodeId={selected}
                onSelectNode={setSelected}
              />
            )}
          </div>
          <ExplainNodeDetails
            node={selectedNode}
            hasAnalyzeData={plan.has_analyze_data}
            metrics={selected ? metrics.byId.get(selected) ?? null : null}
            diagnostics={selected ? diagnostics.get(selected) ?? [] : []}
          />
        </div>
      )}
    </div>
  );
}
