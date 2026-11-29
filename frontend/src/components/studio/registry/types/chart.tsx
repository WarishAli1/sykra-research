import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from "recharts";
import type { ChartKind, ChartPoint } from "../../core/shapes";

const slice = (index: number) => `hsl(${(index * 57 + 165) % 360} 42% 46%)`;

export function ChartBody({ title, kind, data }: { title: string; kind: ChartKind; data: ChartPoint[] }) {
  const points = data.map((point, index) => ({ ...point, x: point.x ?? index + 1 }));
  return (
    <div className="flex h-full w-full flex-col rounded-xl border border-line bg-paper p-2">
      <p className="h-4 truncate text-center text-xs font-semibold text-ink">{title}</p>
      <div className="min-h-0 flex-1">
        {points.length === 0 ? (
          <p className="flex h-full items-center justify-center text-xs text-ink-soft">Add data in the Format panel</p>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            {kind === "pie" ? (
              <PieChart>
                <Pie data={points} dataKey="value" nameKey="name" outerRadius="70%" isAnimationActive={false}>
                  {points.map((point, index) => <Cell key={`${point.name}-${index}`} fill={slice(index)} />)}
                </Pie>
                <Legend />
                <Tooltip />
              </PieChart>
            ) : kind === "line" ? (
              <LineChart data={points}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="name" />
                <YAxis />
                <Tooltip />
                <Line type="monotone" dataKey="value" stroke="var(--accent)" isAnimationActive={false} />
              </LineChart>
            ) : kind === "scatter" ? (
              <ScatterChart>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis type="number" dataKey="x" name="x" />
                <YAxis type="number" dataKey="value" name="value" />
                <Tooltip />
                <Scatter data={points} fill="var(--accent)" isAnimationActive={false} />
              </ScatterChart>
            ) : (
              <BarChart data={points}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="name" />
                <YAxis />
                <Tooltip />
                <Bar dataKey="value" fill="var(--accent)" isAnimationActive={false} />
              </BarChart>
            )}
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}